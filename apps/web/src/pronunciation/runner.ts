import type { PendingCheck, PronunciationOutcome } from "@triolingo/shared/pronunciation";

type RunnerDeps = {
  modelInstalled: () => Promise<boolean>;
  pendingChecks: () => Promise<PendingCheck[]>;
  check: (check: PendingCheck) => Promise<PronunciationOutcome>;
  save: (sessionId: string, outcome: PronunciationOutcome) => Promise<void>;
  saved: () => void;
  exclusively: (work: () => Promise<void>) => Promise<void>;
  // Schedules the next look after a failed check: a minute later, or when a test says.
  later?: (look: () => void) => void;
};

type PronunciationRunner = { wake(): Promise<void>; stop(): void };

// A failed check, say after a dropped connection or a lost GPU device, gets two more tries a
// minute apart. A new runner, after a page load, starts counting again.
export const checkAttempts = 3;
const retryAfterMs = 60_000;

function inAMinute(look: () => void): void {
  setTimeout(look, retryAfterMs);
}

export function createPronunciationRunner(deps: RunnerDeps): PronunciationRunner {
  const attempts = new Map<string, number>();
  let failedThisLook = new Set<string>();
  let running = false;
  let lookAgain = false;
  let stopped = false;
  let run = Promise.resolve();

  const nextCheck = async () => {
    if (stopped) {
      return undefined;
    }
    const waiting = await deps.pendingChecks();
    return stopped
      ? undefined
      : waiting.find(
          ({ sessionId }) =>
            !failedThisLook.has(sessionId) && (attempts.get(sessionId) ?? 0) < checkAttempts,
        );
  };

  const outcomeOf = async (check: PendingCheck): Promise<PronunciationOutcome | null> => {
    try {
      return await deps.check(check);
    } catch (error) {
      console.error(`Pronunciation check of ${check.sessionId} failed`, error);
      return null;
    }
  };

  const checkWaiting = async () => {
    let next = await nextCheck();
    while (next !== undefined) {
      const outcome = await outcomeOf(next);
      if (outcome === null) {
        failedThisLook.add(next.sessionId);
        attempts.set(next.sessionId, (attempts.get(next.sessionId) ?? 0) + 1);
      } else {
        await deps.save(next.sessionId, outcome);
        deps.saved();
      }
      next = await nextCheck();
    }
  };

  const retryLater = () => {
    const triesLeft = [...failedThisLook].some((id) => (attempts.get(id) ?? 0) < checkAttempts);
    if (triesLeft) {
      // Not while a conversation keeps the runner stopped. Its end wakes the runner anyway.
      (deps.later ?? inAMinute)(() => {
        if (!stopped) {
          void runner.wake();
        }
      });
    }
  };

  const drain = async () => {
    failedThisLook = new Set();
    try {
      do {
        lookAgain = false;
        if (await deps.modelInstalled()) {
          await checkWaiting();
        }
      } while (lookAgain);
    } finally {
      running = false;
      retryLater();
    }
  };

  const runner: PronunciationRunner = {
    wake() {
      stopped = false;
      if (running) {
        lookAgain = true;
      } else {
        running = true;
        run = deps.exclusively(drain).catch(() => undefined);
      }
      return run;
    },
    stop() {
      stopped = true;
    },
  };
  return runner;
}
