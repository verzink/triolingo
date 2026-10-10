import { assess } from "@triolingo/pronunciation/assess";
import type { AudioRange } from "@triolingo/pronunciation/chunks";
import {
  type PendingCheck,
  pendingCheckSchema,
  type PronunciationOutcome,
} from "@triolingo/shared/pronunciation";
import { wavSamples } from "@triolingo/shared/wav";
import { fetchOk } from "../api/client";
import { snippetUrl } from "../api/sessions";
import type { CheckReply } from "./check-reply";
import { openPhoneModel, runPhoneModel } from "./phone-model";

async function hasShaderF16(): Promise<boolean> {
  const adapter = await navigator.gpu?.requestAdapter();
  return adapter?.features.has("shader-f16") ?? false;
}

async function samplesOf(sessionId: string, range: AudioRange): Promise<Int16Array> {
  const response = await fetchOk(snippetUrl(sessionId, range));
  return wavSamples(await response.bytes());
}

async function outcomeOf(check: PendingCheck): Promise<PronunciationOutcome> {
  if (!(await hasShaderF16())) {
    return { status: "unavailable", reason: "webgpu" };
  }
  const model = await openPhoneModel();
  try {
    const result = await assess(check.turns, check.audioMs, async (range) =>
      runPhoneModel(model, await samplesOf(check.sessionId, range)),
    );
    return { status: "done", result };
  } finally {
    await model.release();
  }
}

async function replyTo(message: unknown): Promise<CheckReply> {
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
