import { afterEach, assert, describe, expect, test, vi } from "vitest";
import { checkPronunciation } from "./check";
import { doneOutcome, wordCheck } from "./test-checks";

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
  const result = checkPronunciation(wordCheck);
  const [worker] = workers;
  assert(worker !== undefined, "No worker started");
  return { result, worker };
}

describe("checkPronunciation", () => {
  test("posts the check to a module worker and resolves with its outcome", async () => {
    const { result, worker } = startCheck();
    expect(worker.url.pathname).toMatch(/\/pronunciation\/worker\.ts$/);
    expect(worker.options).toEqual({ type: "module" });
    expect(worker.posted).toEqual([wordCheck]);

    worker.reply({ outcome: doneOutcome });

    await expect(result).resolves.toEqual(doneOutcome);
    expect(worker.terminations).toBe(1);
  });

  test.each<[string, (worker: FakeWorker) => void, string]>([
    ["an error reply", (worker) => worker.reply({ error: "No model" }), "No model"],
    ["a worker error", (worker) => worker.fail("Out of memory"), "Out of memory"],
    ["an unreadable reply", (worker) => worker.sendUnreadable(), "Unreadable reply"],
    [
      "a reply of the wrong shape",
      (worker) => worker.reply({ outcome: { status: "x" } }),
      "invalid",
    ],
  ])("rejects on %s", async (_, trigger, message) => {
    const { result, worker } = startCheck();

    trigger(worker);

    await expect(result).rejects.toThrow(message);
    expect(worker.terminations).toBe(1);
  });
});
