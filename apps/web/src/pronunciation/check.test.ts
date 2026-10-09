import type { PendingCheck, PronunciationOutcome } from "@triolingo/shared/pronunciation";
import { afterEach, assert, expect, test, vi } from "vitest";
import { checkPronunciation } from "./check";

const check: PendingCheck = {
  sessionId: "3c9e7a14-2b6d-4f80-9e1a-5d7c0b2f4e68",
  audioMs: 1300,
  turns: [
    {
      words: [
        {
          text: "we",
          display: "We",
          startMs: 500,
          endMs: 727,
          confidence: 0.98,
          filler: false,
          phones: [
            { symbol: "w", stress: 0 },
            { symbol: "iː", stress: 1 },
          ],
        },
      ],
    },
  ],
};

const outcome: PronunciationOutcome = {
  status: "done",
  result: {
    phonesChecked: 2,
    cleanPhones: ["iː"],
    correctPct: 50,
    sounds: [
      {
        expected: "w",
        heard: "v",
        count: 1,
        examples: [{ word: "We", startMs: 500, endMs: 727 }],
      },
    ],
    unreduced: [],
    unreducedWords: 0,
    unclear: [],
  },
};

class FakeWorker extends EventTarget {
  readonly url: URL;
  readonly options: WorkerOptions | undefined;
  readonly posted: unknown[] = [];
  terminations = 0;

  constructor(url: URL, options?: WorkerOptions) {
    super();
    this.url = url;
    this.options = options;
  }

  postMessage(message: unknown) {
    this.posted.push(message);
  }

  terminate() {
    this.terminations += 1;
  }

  reply(data: unknown) {
    this.dispatchEvent(new MessageEvent("message", { data }));
  }

  fail(message: string) {
    this.dispatchEvent(new ErrorEvent("error", { message }));
  }

  sendUnreadable() {
    this.dispatchEvent(new MessageEvent("messageerror"));
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
});

function startCheck() {
  const workers: FakeWorker[] = [];
  vi.stubGlobal(
    "Worker",
    class extends FakeWorker {
      constructor(url: URL, options?: WorkerOptions) {
        super(url, options);
        workers.push(this);
      }
    },
  );
  const result = checkPronunciation(check);
  const [worker] = workers;
  assert(worker !== undefined, "No worker has been started");
  return { result, worker };
}

test("posts the check as it is to a new module worker", () => {
  const { worker } = startCheck();

  expect(worker.url.pathname).toMatch(/\/pronunciation\/worker\.ts$/);
  expect(worker.options).toEqual({ type: "module" });
  expect(worker.posted).toEqual([check]);
});

test("resolves the outcome the worker replies with", async () => {
  const { result, worker } = startCheck();

  worker.reply({ outcome });

  await expect(result).resolves.toEqual(outcome);
  expect(worker.terminations).toBe(1);
});

test("rejects with the message of an error reply", async () => {
  const { result, worker } = startCheck();

  worker.reply({ error: "The pronunciation model isn't installed." });

  await expect(result).rejects.toThrow("The pronunciation model isn't installed.");
  expect(worker.terminations).toBe(1);
});

test("rejects when the worker fails", async () => {
  const { result, worker } = startCheck();

  worker.fail("Uncaught RangeError: Array buffer allocation failed");

  await expect(result).rejects.toThrow("Uncaught RangeError: Array buffer allocation failed");
  expect(worker.terminations).toBe(1);
});

test("rejects a reply that can't be read", async () => {
  const { result, worker } = startCheck();

  worker.sendUnreadable();

  await expect(result).rejects.toThrow("The pronunciation check sent a reply that can't be read");
  expect(worker.terminations).toBe(1);
});

test("rejects a reply that is neither an outcome nor an error", async () => {
  const { result, worker } = startCheck();

  worker.reply({ outcome: { status: "pending" } });

  await expect(result).rejects.toThrow();
  expect(worker.terminations).toBe(1);
});
