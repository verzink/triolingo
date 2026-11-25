import type { PendingCheck, PronunciationOutcome } from "@triolingo/shared/pronunciation";
import { afterEach, describe, expect, test, vi } from "vitest";
import { checkAttempts, createPronunciationRunner } from "./runner";
import { doneOutcome, unavailableOutcome, waitingCheck } from "./test-checks";

const callLimit = 50;

afterEach(() => {
  vi.restoreAllMocks();
});

function fakeServer(...sessionIds: string[]) {
  const waiting = new Set(sessionIds);
  const calls: string[] = [];
  const answers = {
    modelInstalled: vi.fn(() => Promise.resolve(true)),
    pendingChecks: vi.fn(() => Promise.resolve(Array.from(waiting, waitingCheck))),
    check: vi.fn<(check: PendingCheck) => Promise<PronunciationOutcome>>(() =>
      Promise.resolve(doneOutcome),
    ),
    save: vi.fn((sessionId: string) => {
      waiting.delete(sessionId);
      return Promise.resolve();
    }),
  };
  const record = (call: string) => {
    if (calls.length === callLimit) {
      throw new Error("Runner didn't stop");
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
      record(`save ${outcome.status} ${sessionId}`);
      return answers.save(sessionId);
    },
    saved: () => record("saved"),
    exclusively: (work: () => Promise<void>) => work(),
  };
  return { waiting, answers, deps, log: () => calls.join(", ") };
}

type Server = ReturnType<typeof fakeServer>;

function sharedLock() {
  let released = Promise.resolve();
  return (work: () => Promise<void>) => {
    const held = released.then(work);
    released = held.catch(() => undefined);
    return held;
  };
}

type Runner = ReturnType<typeof createPronunciationRunner>;

async function holdFirstCheck(server: Server, runner: Runner) {
  const checking = Promise.withResolvers<PronunciationOutcome>();
  server.answers.check.mockReturnValueOnce(checking.promise);
  const run = runner.wake();
  await vi.waitFor(() => expect(server.log()).toContain("check old"));
  return { run, finish: () => checking.resolve(doneOutcome) };
}

async function listing(server: Server, runner: Runner) {
  const list = Promise.withResolvers<PendingCheck[]>();
  server.answers.pendingChecks.mockReturnValueOnce(list.promise);
  const run = runner.wake();
  await vi.waitFor(() => expect(server.log()).toContain("list"));
  return { run, answer: list.resolve };
}

test("does nothing while the model is missing", async () => {
  const server = fakeServer("old");
  server.answers.modelInstalled.mockResolvedValue(false);

  await expect(createPronunciationRunner(server.deps).wake()).resolves.toBeUndefined();

  expect(server.log()).toBe("model");
});

test("checks waiting conversations one at a time, oldest first", async () => {
  const server = fakeServer("old", "new");
  server.answers.check.mockResolvedValueOnce(doneOutcome).mockResolvedValueOnce(unavailableOutcome);

  await createPronunciationRunner(server.deps).wake();

  expect(server.log()).toBe(
    "model, list, check old, save done old, saved, list, check new, save unavailable new, saved, list",
  );
});

test("a failed check is logged and tried again on a later look", async () => {
  const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const lostDevice = new Error("The GPU device was lost");
  const server = fakeServer("old", "new");
  server.answers.check.mockImplementation(({ sessionId }) =>
    sessionId === "old" ? Promise.reject(lostDevice) : Promise.resolve(doneOutcome),
  );
  const looks: (() => void)[] = [];
  const runner = createPronunciationRunner({ ...server.deps, later: (look) => looks.push(look) });

  await runner.wake();

  expect(consoleError).toHaveBeenCalledWith("Pronunciation check of old failed", lostDevice);
  expect(server.log()).toBe("model, list, check old, list, check new, save done new, saved, list");
  expect(looks).toHaveLength(1);

  server.answers.check.mockResolvedValue(doneOutcome);
  looks[0]?.();
  await vi.waitFor(() => expect(server.waiting.size).toBe(0));
  expect(looks).toHaveLength(1);
});

test(`a check that fails ${checkAttempts} times is left for a new runner`, async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  const server = fakeServer("old");
  server.answers.check.mockRejectedValue(new Error("The download dropped"));
  const looks: (() => void)[] = [];
  const runner = createPronunciationRunner({ ...server.deps, later: (look) => looks.push(look) });

  await runner.wake();
  for (let look = 1; look < checkAttempts; look += 1) {
    looks[look - 1]?.();
    await vi.waitFor(() => expect(server.answers.check).toHaveBeenCalledTimes(look + 1));
  }
  await runner.wake();

  expect(server.answers.check).toHaveBeenCalledTimes(checkAttempts);
  expect(looks).toHaveLength(checkAttempts - 1);

  server.answers.check.mockResolvedValue(doneOutcome);
  await createPronunciationRunner(server.deps).wake();
  expect(server.waiting.size).toBe(0);
});

test("a later look while a conversation keeps the runner stopped starts nothing", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  const server = fakeServer("old");
  server.answers.check.mockRejectedValueOnce(new Error("The download dropped"));
  const looks: (() => void)[] = [];
  const runner = createPronunciationRunner({ ...server.deps, later: (look) => looks.push(look) });
  await runner.wake();

  runner.stop();
  looks[0]?.();

  await Promise.resolve();
  expect(server.answers.check).toHaveBeenCalledOnce();
});

test.each([
  ["modelInstalled", "model"],
  ["pendingChecks", "model, list"],
  ["save", "model, list, check old, save done old"],
] as const)("a failing %s ends the run, the next wake retries", async (request, calls) => {
  const consoleError = vi.spyOn(console, "error");
  const server = fakeServer("old", "new");
  server.answers[request].mockRejectedValueOnce(new TypeError("Failed to fetch"));
  const runner = createPronunciationRunner(server.deps);

  await expect(runner.wake()).resolves.toBeUndefined();
  expect(server.log()).toBe(calls);

  await runner.wake();
  expect(server.waiting.size).toBe(0);
  expect(consoleError).not.toHaveBeenCalled();
});

describe("wake", () => {
  test("during a check joins the run and picks up late arrivals", async () => {
    const server = fakeServer("old");
    const runner = createPronunciationRunner(server.deps);
    const { run, finish } = await holdFirstCheck(server, runner);

    server.waiting.add("late");
    expect(runner.wake()).toBe(run);
    finish();
    await run;

    expect(server.log()).toBe(
      "model, list, check old, save done old, saved, list, check late, save done late, saved, list, model, list",
    );
  });

  test("while listing makes the run list again", async () => {
    const server = fakeServer();
    const runner = createPronunciationRunner(server.deps);
    const { run, answer } = await listing(server, runner);

    server.waiting.add("late");
    void runner.wake();
    answer([]);
    await run;

    expect(server.log()).toBe("model, list, model, list, check late, save done late, saved, list");
  });
});

describe("stop", () => {
  test("lets the running check finish, starts no other", async () => {
    const server = fakeServer("old", "new");
    const runner = createPronunciationRunner(server.deps);
    const { run, finish } = await holdFirstCheck(server, runner);

    runner.stop();
    finish();
    await run;
    expect(server.log()).toBe("model, list, check old, save done old, saved");

    await runner.wake();
    expect(server.waiting.size).toBe(0);
  });

  test("while listing starts no check", async () => {
    const server = fakeServer("old");
    const runner = createPronunciationRunner(server.deps);
    const { run, answer } = await listing(server, runner);

    runner.stop();
    answer([waitingCheck("old")]);
    await run;

    expect(server.log()).toBe("model, list");
  });
});

test("a second tab waits for the lock, then finds nothing left", async () => {
  const server = fakeServer("old");
  const exclusively = sharedLock();
  const thisTab = createPronunciationRunner({ ...server.deps, exclusively });
  const otherTab = createPronunciationRunner({ ...server.deps, exclusively });
  const { run, finish } = await holdFirstCheck(server, thisTab);

  const otherRun = otherTab.wake();
  finish();
  await Promise.all([run, otherRun]);

  expect(server.log()).toBe("model, list, check old, save done old, saved, list, model, list");
});
