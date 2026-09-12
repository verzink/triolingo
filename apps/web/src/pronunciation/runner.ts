import type { PendingCheck, PronunciationOutcome } from "@triolingo/shared/pronunciation";

type RunnerDeps = {
  modelInstalled: () => Promise<boolean>;
  pendingChecks: () => Promise<PendingCheck[]>;
  check: (check: PendingCheck) => Promise<PronunciationOutcome>;
  save: (sessionId: string, outcome: PronunciationOutcome) => Promise<void>;
  saved: () => void;
};

type PronunciationRunner = { wake(): Promise<void>; stop(): void };

export function createPronunciationRunner(deps: RunnerDeps): PronunciationRunner {
  let running = false;
  let lookAgain = false;
  let stopped = false;
  let run = Promise.resolve();

  const nextCheck = async (failed: ReadonlySet<string>) => {
    if (stopped) {
      return undefined;
    }
    const waiting = await deps.pendingChecks();
    return stopped ? undefined : waiting.find(({ sessionId }) => !failed.has(sessionId));
  };

  const outcomeOf = async (check: PendingCheck): Promise<PronunciationOutcome | null> => {
    try {
      return await deps.check(check);
    } catch (error) {
      console.error(`Pronunciation check of ${check.sessionId} failed`, error);
      return null;
    }
  };

  const checkWaiting = async (failed: Set<string>) => {
    let next = await nextCheck(failed);
    while (next !== undefined) {
      const outcome = await outcomeOf(next);
      if (outcome === null) {
        failed.add(next.sessionId);
      } else {
        await deps.save(next.sessionId, outcome);
        deps.saved();
      }
      next = await nextCheck(failed);
    }
  };

  const runUntilNothingLeft = async () => {
    const failed = new Set<string>();
    try {
      do {
        lookAgain = false;
        if (await deps.modelInstalled()) {
          await checkWaiting(failed);
        }
      } while (lookAgain);
    } finally {
      running = false;
    }
  };

  return {
    wake() {
      stopped = false;
      if (running) {
        lookAgain = true;
      } else {
        running = true;
        run = runUntilNothingLeft().catch(() => undefined);
      }
      return run;
    },
    stop() {
      stopped = true;
    },
  };
}
