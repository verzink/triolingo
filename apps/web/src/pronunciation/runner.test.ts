import type { PendingCheck, PronunciationOutcome } from "@triolingo/shared/pronunciation";
import { afterEach, expect, test, vi } from "vitest";
import { createPronunciationRunner } from "./runner";

const oldest = "5b1e9c3a-7d24-4f68-8a0b-2c6e1f9d4a37";
const newer = "9e4c2a71-3b8d-4f05-b6e2-7a1d0c5f8b93";
const latest = "c2a7e5d1-6f3b-4a98-9d14-0b8e3f6a2c57";
const callLimit = 50;

const done: PronunciationOutcome = {
  status: "done",
  result: {
    phonesChecked: 2,
    cleanPhones: ["iː"],
    correctPct: 50,
    sounds: [],
    unreduced: [],
    unreducedWords: 0,
    unclear: [],
  },
};

const unavailable: PronunciationOutcome = { status: "unavailable", reason: "webgpu" };

afterEach(() => {
  vi.restoreAllMocks();
});

function waitingCheck(sessionId: string): PendingCheck {
  return { sessionId, audioMs: 1000, turns: [] };
}

function fakeServer(...sessionIds: string[]) {
  const waiting = new Set(sessionIds);
  const calls: string[] = [];
  const answers = {
    modelInstalled: vi.fn(() => Promise.resolve(true)),
    pendingChecks: vi.fn(() => Promise.resolve(Array.from(waiting, waitingCheck))),
    check: vi.fn<(check: PendingCheck) => Promise<PronunciationOutcome>>(() =>
      Promise.resolve(done),
    ),
    save: vi.fn((sessionId: string) => {
      waiting.delete(sessionId);
      return Promise.resolve();
    }),
  };
  const record = (call: string) => {
    if (calls.length === callLimit) {
      throw new Error("The runner doesn't come to an end");
    }
    calls.push(call);
  };
  const deps = {
    modelInstalled: () => {
      record("model");
      return answers.modelInstalled();
    },
    pendingChecks: () => {
      record("list");
      return answers.pendingChecks();
    },
    check: (check: PendingCheck) => {
      record(`check ${check.sessionId}`);
      return answers.check(check);
    },
    save: (sessionId: string, outcome: PronunciationOutcome) => {
      record(`save ${outcome.status} for ${sessionId}`);
      return answers.save(sessionId);
    },
    saved: () => record("saved"),
    exclusively: (work: () => Promise<void>) => work(),
  };
  return { waiting, calls, answers, deps };
}

function sharedLock() {
  let released = Promise.resolve();
  return (work: () => Promise<void>) => {
    const held = released.then(work);
    released = held.catch(() => undefined);
    return held;
  };
}

test("asks for nothing else while the pronunciation model is missing", async () => {
  const server = fakeServer(oldest);
  server.answers.modelInstalled.mockResolvedValue(false);

  await expect(createPronunciationRunner(server.deps).wake()).resolves.toBeUndefined();

  expect(server.calls).toEqual(["model"]);
});

test("checks the waiting conversations one at a time, oldest first, saving each outcome", async () => {
  const server = fakeServer(oldest, newer);
  server.answers.check.mockResolvedValueOnce(done).mockResolvedValueOnce(unavailable);

  await createPronunciationRunner(server.deps).wake();

  expect(server.calls).toEqual([
    "model",
    "list",
    `check ${oldest}`,
    `save done for ${oldest}`,
    "saved",
    "list",
    `check ${newer}`,
    `save unavailable for ${newer}`,
    "saved",
    "list",
  ]);
});

test("logs a failed check, goes on with the others and leaves it waiting until the app opens again", async () => {
  const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const lostDevice = new Error("The GPU device was lost");
  const server = fakeServer(oldest, newer);
  server.answers.check.mockImplementation(({ sessionId }) =>
    sessionId === oldest ? Promise.reject(lostDevice) : Promise.resolve(done),
  );
  const runner = createPronunciationRunner(server.deps);

  await runner.wake();

  expect(consoleError).toHaveBeenCalledWith(`Pronunciation check of ${oldest} failed`, lostDevice);
  expect(server.calls).toEqual([
    "model",
    "list",
    `check ${oldest}`,
    "list",
    `check ${newer}`,
    `save done for ${newer}`,
    "saved",
    "list",
  ]);
  expect(server.waiting).toEqual(new Set([oldest]));

  server.answers.check.mockResolvedValue(done);
  await runner.wake();
  expect(server.waiting).toEqual(new Set([oldest]));

  await createPronunciationRunner(server.deps).wake();
  expect(server.waiting.size).toBe(0);
});

test.each([
  ["modelInstalled", ["model"]],
  ["pendingChecks", ["model", "list"]],
  ["save", ["model", "list", `check ${oldest}`, `save done for ${oldest}`]],
] as const)(
  "a failed %s request ends the run quietly and the next wake starts again",
  async (request, calls) => {
    const consoleError = vi.spyOn(console, "error");
    const server = fakeServer(oldest, newer);
    server.answers[request].mockRejectedValueOnce(new TypeError("Failed to fetch"));
    const runner = createPronunciationRunner(server.deps);

    await expect(runner.wake()).resolves.toBeUndefined();
    expect(server.calls).toEqual(calls);

    await runner.wake();
    expect(server.waiting.size).toBe(0);
    expect(consoleError).not.toHaveBeenCalled();
  },
);

test("a wake during a check joins that run, which also checks what became waiting meanwhile", async () => {
  const server = fakeServer(oldest);
  const checking = Promise.withResolvers<PronunciationOutcome>();
  server.answers.check.mockReturnValueOnce(checking.promise);
  const runner = createPronunciationRunner(server.deps);

  const run = runner.wake();
  await vi.waitFor(() => expect(server.calls).toContain(`check ${oldest}`));
  server.waiting.add(latest);
  expect(runner.wake()).toBe(run);
  checking.resolve(done);
  await run;

  expect(server.calls).toEqual([
    "model",
    "list",
    `check ${oldest}`,
    `save done for ${oldest}`,
    "saved",
    "list",
    `check ${latest}`,
    `save done for ${latest}`,
    "saved",
    "list",
    "model",
    "list",
  ]);
});

test("reads the list again when a wake came while the last list was on its way", async () => {
  const server = fakeServer();
  const lastList = Promise.withResolvers<PendingCheck[]>();
  server.answers.pendingChecks.mockReturnValueOnce(lastList.promise);
  const runner = createPronunciationRunner(server.deps);

  const run = runner.wake();
  await vi.waitFor(() => expect(server.calls).toContain("list"));
  server.waiting.add(latest);
  void runner.wake();
  lastList.resolve([]);
  await run;

  expect(server.calls).toEqual([
    "model",
    "list",
    "model",
    "list",
    `check ${latest}`,
    `save done for ${latest}`,
    "saved",
    "list",
  ]);
});

test("a stop lets the check in flight finish and be saved but starts no other", async () => {
  const server = fakeServer(oldest, newer);
  const checking = Promise.withResolvers<PronunciationOutcome>();
  server.answers.check.mockReturnValueOnce(checking.promise);
  const runner = createPronunciationRunner(server.deps);

  const run = runner.wake();
  await vi.waitFor(() => expect(server.calls).toContain(`check ${oldest}`));
  runner.stop();
  checking.resolve(done);
  await run;

  expect(server.calls).toEqual([
    "model",
    "list",
    `check ${oldest}`,
    `save done for ${oldest}`,
    "saved",
  ]);

  await runner.wake();
  expect(server.waiting.size).toBe(0);
});

test("a stop while the list is on its way starts no check", async () => {
  const server = fakeServer(oldest);
  const list = Promise.withResolvers<PendingCheck[]>();
  server.answers.pendingChecks.mockReturnValueOnce(list.promise);
  const runner = createPronunciationRunner(server.deps);

  const run = runner.wake();
  await vi.waitFor(() => expect(server.calls).toContain("list"));
  runner.stop();
  list.resolve([waitingCheck(oldest)]);
  await run;

  expect(server.calls).toEqual(["model", "list"]);
});

test("a runner in another tab waits for the lock, then finds nothing left to check", async () => {
  const server = fakeServer(oldest);
  const checking = Promise.withResolvers<PronunciationOutcome>();
  server.answers.check.mockReturnValueOnce(checking.promise);
  const exclusively = sharedLock();
  const thisTab = createPronunciationRunner({ ...server.deps, exclusively });
  const otherTab = createPronunciationRunner({ ...server.deps, exclusively });

  const runs = [thisTab.wake()];
  await vi.waitFor(() => expect(server.calls).toContain(`check ${oldest}`));
  runs.push(otherTab.wake());
  checking.resolve(done);
  await Promise.all(runs);

  expect(server.calls).toEqual([
    "model",
    "list",
    `check ${oldest}`,
    `save done for ${oldest}`,
    "saved",
    "list",
    "model",
    "list",
  ]);
});
