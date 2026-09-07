import {
  type PendingCheck,
  type PronunciationOutcome,
  pronunciationOutcomeSchema,
} from "@triolingo/shared/pronunciation";
import * as z from "zod";

const replySchema = z.union([
  z.object({ outcome: pronunciationOutcomeSchema }),
  z.object({ error: z.string() }),
]);

function replyFrom(worker: Worker, check: PendingCheck): Promise<unknown> {
  return new Promise((resolve, reject) => {
    worker.addEventListener("message", ({ data }: MessageEvent<unknown>) => resolve(data));
    worker.addEventListener("error", ({ message }) =>
      reject(new Error(message || "The pronunciation check stopped with an error")),
    );
    worker.addEventListener("messageerror", () =>
      reject(new Error("The pronunciation check sent a reply that can't be read")),
    );
    worker.postMessage(check, []);
  });
}

export async function checkPronunciation(check: PendingCheck): Promise<PronunciationOutcome> {
  const worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
  try {
    const reply = replySchema.parse(await replyFrom(worker, check));
    if ("error" in reply) {
      throw new Error(reply.error);
    }
    return reply.outcome;
  } finally {
    worker.terminate();
  }
}
