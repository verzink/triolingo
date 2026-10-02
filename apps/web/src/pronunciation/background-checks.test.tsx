import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { PendingCheck, PronunciationOutcome } from "@triolingo/shared/pronunciation";
import { act, cleanup, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { modelInstalled, pendingChecks, savePronunciation } from "../api/pronunciation";
import { Conversation } from "../conversation/context";
import { useBackgroundChecks } from "./background-checks";
import type { checkPronunciation } from "./check";
import { grantLocks } from "./test-locks";

const fakes = vi.hoisted(() => ({
  modelInstalled: vi.fn<typeof modelInstalled>(),
  pendingChecks: vi.fn<typeof pendingChecks>(),
  savePronunciation: vi.fn<typeof savePronunciation>(),
  checkPronunciation: vi.fn<typeof checkPronunciation>(),
}));

vi.mock("../api/pronunciation", () => ({
  modelInstalled: fakes.modelInstalled,
  pendingChecks: fakes.pendingChecks,
  savePronunciation: fakes.savePronunciation,
}));

vi.mock("./check", () => ({ checkPronunciation: fakes.checkPronunciation }));

const first = "5b1e9c3a-7d24-4f68-8a0b-2c6e1f9d4a37";
const second = "9e4c2a71-3b8d-4f05-b6e2-7a1d0c5f8b93";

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

beforeEach(grantLocks);

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

function waitingCheck(sessionId: string): PendingCheck {
  return { sessionId, audioMs: 1000, turns: [] };
}

function serverWaitingFor(...sessionIds: string[]) {
  const waiting = new Set(sessionIds);
  fakes.modelInstalled.mockResolvedValue(true);
  fakes.pendingChecks.mockImplementation(() => Promise.resolve(Array.from(waiting, waitingCheck)));
  fakes.savePronunciation.mockImplementation((sessionId) => {
    waiting.delete(sessionId);
    return Promise.resolve();
  });
  fakes.checkPronunciation.mockResolvedValue(done);
  return waiting;
}

function renderBackgroundChecks(queryClient: QueryClient) {
  return renderHook(({ busy }: { busy: boolean }) => useBackgroundChecks(busy), {
    initialProps: { busy: false },
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>
        <Conversation.Provider>{children}</Conversation.Provider>
      </QueryClientProvider>
    ),
  });
}

function settle() {
  return act(() => new Promise((resolve) => setTimeout(resolve, 0)));
}

test("starts no new check while a conversation runs and carries on once it is over", async () => {
  const waiting = serverWaitingFor(first, second);
  const checking = Promise.withResolvers<PronunciationOutcome>();
  fakes.checkPronunciation.mockReturnValueOnce(checking.promise);
  const { rerender } = renderBackgroundChecks(new QueryClient());
  await vi.waitFor(() => expect(fakes.checkPronunciation).toHaveBeenCalledOnce());

  rerender({ busy: true });
  checking.resolve(done);
  await settle();

  expect(waiting).toEqual(new Set([second]));
  expect(fakes.checkPronunciation).toHaveBeenCalledOnce();

  rerender({ busy: false });
  await vi.waitFor(() => expect(waiting.size).toBe(0));
});

test("refreshes what the app shows about a conversation once its check is saved", async () => {
  serverWaitingFor(first);
  const queryClient = new QueryClient();
  const reportKey = ["sessions", first, "report"];
  queryClient.setQueryData(reportKey, "the report before the check");

  renderBackgroundChecks(queryClient);

  await vi.waitFor(() => expect(queryClient.getQueryState(reportKey)?.isInvalidated).toBe(true));
  expect(fakes.savePronunciation).toHaveBeenCalledExactlyOnceWith(first, done);
});
