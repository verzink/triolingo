import type { PendingCheck, PronunciationOutcome } from "@triolingo/shared/pronunciation";
import { checkReplySchema } from "./check-reply";

function replyFrom(worker: Worker, check: PendingCheck): Promise<unknown> {
  return new Promise((resolve, reject) => {
    worker.addEventListener("message", ({ data }: MessageEvent<unknown>) => resolve(data));
    worker.addEventListener("error", ({ message }) =>
      reject(new Error(message || "Pronunciation worker failed")),
    );
    worker.addEventListener("messageerror", () =>
      reject(new Error("Unreadable reply from the pronunciation worker")),
    );
    worker.postMessage(check, []);
  });
}

export async function checkPronunciation(check: PendingCheck): Promise<PronunciationOutcome> {
  const worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
  try {
    const reply = checkReplySchema.parse(await replyFrom(worker, check));
    if ("error" in reply) {
      throw new Error(reply.error);
    }
    return reply.outcome;
  } finally {
    worker.terminate();
  }
}
