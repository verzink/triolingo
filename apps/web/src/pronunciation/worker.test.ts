import { vocabSize } from "@triolingo/pronunciation/vocab";
import { type PendingCheck, pronunciationResultSchema } from "@triolingo/shared/pronunciation";
import { encodeWav, recordingSampleRate } from "@triolingo/shared/wav";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { serve } from "../api/test-fetch";

const onnx = vi.hoisted(() => {
  class Tensor {
    readonly type: string;
    readonly data: Float32Array;
    readonly dims: readonly number[];
    readonly dispose = vi.fn();

    constructor(type: string, data: Float32Array, dims: readonly number[]) {
      this.type = type;
      this.data = data;
      this.dims = dims;
    }
  }
  return { Tensor, create: vi.fn() };
});

vi.mock("onnxruntime-web/webgpu", () => ({
  env: { wasm: {} },
  InferenceSession: { create: onnx.create },
  Tensor: onnx.Tensor,
}));

type Tensor = InstanceType<typeof onnx.Tensor>;

const sessionId = "3c9e7a14-2b6d-4f80-9e1a-5d7c0b2f4e68";
const frames = 10;

function word(text: string, startMs: number, endMs: number, ...symbols: string[]) {
  const phones = symbols.map((symbol, index) => ({ symbol, stress: index === 1 ? 1 : 0 }) as const);
  return { text, display: text, startMs, endMs, confidence: 0.98, filler: false, phones };
}

const check: PendingCheck = {
  sessionId,
  audioMs: 2600,
  turns: [
    { words: [word("sun", 400, 800, "s", "ʌ", "n"), word("map", 1600, 2100, "m", "æ", "p")] },
  ],
};

afterEach(() => {
  vi.unstubAllGlobals();
  onnx.create.mockReset();
  Reflect.deleteProperty(navigator, "gpu");
});

function fakeGpu(...features: string[]) {
  const adapter = { features: new Set(features) };
  Object.defineProperty(navigator, "gpu", {
    configurable: true,
    value: { requestAdapter: () => Promise.resolve(adapter) },
  });
}

function fakeModel(classes: number) {
  const outputs: Tensor[] = [];
  const run = vi.fn<(feeds: Record<string, Tensor>) => Promise<Record<string, Tensor>>>(() => {
    const dims = [1, frames, classes];
    const logits = new onnx.Tensor("float32", new Float32Array(frames * classes), dims);
    outputs.push(logits);
    return Promise.resolve({ logits });
  });
  const release = vi.fn(() => Promise.resolve());
  onnx.create.mockResolvedValue({
    inputNames: ["input_values"],
    outputNames: ["logits"],
    run,
    release,
  });
  return { run, release, outputs };
}

async function silence(samples: number) {
  const wav = await encodeWav([new Int16Array(samples)], recordingSampleRate).bytes();
  return () => new Response(wav);
}

async function serveSnippets() {
  serve({
    [`/api/sessions/${sessionId}/audio?startMs=150&endMs=1050`]: await silence(14_400),
    [`/api/sessions/${sessionId}/audio?startMs=1350&endMs=2350`]: await silence(16_000),
  });
}

async function repliesTo(message: unknown) {
  const replies = vi.fn<(reply: unknown) => void>();
  vi.stubGlobal("postMessage", replies);
  vi.resetModules();
  await import("./worker");
  dispatchEvent(new MessageEvent("message", { data: message }));
  await vi.waitFor(() => expect(replies).toHaveBeenCalled());
  return replies.mock.calls.map(([reply]) => reply);
}

async function runCheck() {
  await serveSnippets();
  const model = fakeModel(vocabSize);
  return { model, replies: await repliesTo(check) };
}

describe("worker", () => {
  test.each([
    ["without WebGPU", () => {}],
    ["without shader-f16", () => fakeGpu("timestamp-query")],
  ])("replies unavailable %s", async (_, setUpGpu) => {
    setUpGpu();

    await expect(repliesTo(check)).resolves.toEqual([
      { outcome: { status: "unavailable", reason: "webgpu" } },
    ]);
    expect(onnx.create).not.toHaveBeenCalled();
  });

  describe("on a GPU with shader-f16", () => {
    beforeEach(() => {
      fakeGpu("shader-f16");
    });

    test("runs the model on each speech chunk and replies with the result", async () => {
      const { model, replies } = await runCheck();

      expect(onnx.create).toHaveBeenCalledExactlyOnceWith(
        "/api/pronunciation/model",
        expect.objectContaining({ executionProviders: ["webgpu"] }),
      );
      expect(model.run.mock.calls).toEqual([
        [{ input_values: expect.objectContaining({ type: "float32", dims: [1, 14_400] }) }],
        [{ input_values: expect.objectContaining({ type: "float32", dims: [1, 16_000] }) }],
      ]);
      expect(model.outputs.map(({ dispose }) => dispose.mock.calls.length)).toEqual([1, 1]);
      expect(model.release).toHaveBeenCalledOnce();
      expect(replies).toEqual([
        { outcome: { status: "done", result: expect.schemaMatching(pronunciationResultSchema) } },
      ]);
      expect(replies).toMatchObject([{ outcome: { result: { phonesChecked: 6 } } }]);
    });

    test("replies with the error when a snippet can't be fetched", async () => {
      serve({});
      const model = fakeModel(vocabSize);

      await expect(repliesTo(check)).resolves.toEqual([{ error: "Failed to fetch" }]);
      expect(model.release).toHaveBeenCalledOnce();
    });

    test("replies with an error when the logits have the wrong classes", async () => {
      await serveSnippets();
      const model = fakeModel(vocabSize - 1);

      await expect(repliesTo(check)).resolves.toEqual([
        { error: `Phone model output isn't float32 logits over ${vocabSize} classes` },
      ]);
      expect(model.release).toHaveBeenCalledOnce();
    });
  });
});
