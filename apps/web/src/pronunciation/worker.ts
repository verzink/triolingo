import type { LogProbs } from "@triolingo/pronunciation/align";
import { assess } from "@triolingo/pronunciation/assess";
import type { AudioRange } from "@triolingo/pronunciation/chunks";
import { vocabSize } from "@triolingo/pronunciation/vocab";
import {
  type PendingCheck,
  pendingCheckSchema,
  type PronunciationOutcome,
} from "@triolingo/shared/pronunciation";
import { wavSamples } from "@triolingo/shared/wav";
import wasmUrl from "onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url";
import * as ort from "onnxruntime-web/webgpu";
import { fetchOk } from "../api/client";
import { snippetUrl } from "../api/sessions";
import { logSoftmax, modelInput } from "./log-probs";

type Reply = { outcome: PronunciationOutcome } | { error: string };

const modelUrl = "/api/pronunciation/model";
const errorsOnly = 3;

async function hasShaderF16(): Promise<boolean> {
  const adapter = await navigator.gpu?.requestAdapter();
  return adapter?.features.has("shader-f16") ?? false;
}

function openModel(): Promise<ort.InferenceSession> {
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmPaths = { wasm: wasmUrl };
  ort.env.logLevel = "error";
  return ort.InferenceSession.create(modelUrl, {
    executionProviders: ["webgpu"],
    graphOptimizationLevel: "all",
    logSeverityLevel: errorsOnly,
  });
}

async function samplesOf(sessionId: string, range: AudioRange): Promise<Int16Array> {
  const response = await fetchOk(snippetUrl(sessionId, range));
  return wavSamples(await response.bytes());
}

function logProbsFrom(logits: ort.Tensor | undefined): LogProbs {
  const [, frames, classes] = logits?.dims ?? [];
  if (!(logits?.data instanceof Float32Array) || frames === undefined || classes !== vocabSize) {
    throw new Error(`The phone model's output isn't float32 logits over ${vocabSize} classes`);
  }
  return logSoftmax(logits.data, frames, classes);
}

async function runModel(model: ort.InferenceSession, samples: Int16Array): Promise<LogProbs> {
  const [inputName] = model.inputNames;
  const [outputName] = model.outputNames;
  if (inputName === undefined || outputName === undefined) {
    throw new Error("The phone model has no input or no output");
  }
  const input = modelInput(samples);
  const outputs = await model.run({
    [inputName]: new ort.Tensor("float32", input, [1, input.length]),
  });
  try {
    return logProbsFrom(outputs[outputName]);
  } finally {
    for (const output of Object.values(outputs)) {
      output.dispose();
    }
  }
}

async function outcomeOf(check: PendingCheck): Promise<PronunciationOutcome> {
  if (!(await hasShaderF16())) {
    return { status: "unavailable", reason: "webgpu" };
  }
  const model = await openModel();
  try {
    const result = await assess(check.turns, check.audioMs, async (range) =>
      runModel(model, await samplesOf(check.sessionId, range)),
    );
    return { status: "done", result };
  } finally {
    await model.release();
  }
}

async function replyTo(message: unknown): Promise<Reply> {
  try {
    return { outcome: await outcomeOf(pendingCheckSchema.parse(message)) };
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
}

addEventListener(
  "message",
  ({ data }: MessageEvent<unknown>) => {
    void replyTo(data).then((reply) => postMessage(reply));
  },
  { once: true },
);
