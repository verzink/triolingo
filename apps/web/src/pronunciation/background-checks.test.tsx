import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook } from "@testing-library/react";
import type { PronunciationOutcome } from "@triolingo/shared/pronunciation";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { modelInstalled, pendingChecks, savePronunciation } from "../api/pronunciation";
import { healthQuery } from "../api/queries";
import { serve } from "../api/test-fetch";
import { testHealth } from "../api/test-health";
import { Conversation } from "../conversation/context";
import { useBackgroundChecks } from "./background-checks";
import type { checkPronunciation } from "./check";
import { doneOutcome, waitingCheck } from "./test-checks";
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

beforeEach(() => {
  grantLocks();
  serve({ "/api/health": () => Response.json(testHealth()) });
});

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});

function serverWaitingFor(...sessionIds: string[]) {
  const waiting = new Set(sessionIds);
  fakes.modelInstalled.mockResolvedValue(true);
  fakes.pendingChecks.mockImplementation(() => Promise.resolve(Array.from(waiting, waitingCheck)));
  fakes.savePronunciation.mockImplementation((sessionId) => {
    waiting.delete(sessionId);
    return Promise.resolve();
  });
  fakes.checkPronunciation.mockResolvedValue(doneOutcome);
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

test("starts no check while busy and carries on afterwards", async () => {
  const waiting = serverWaitingFor(first, second);
  const checking = Promise.withResolvers<PronunciationOutcome>();
  fakes.checkPronunciation.mockReturnValueOnce(checking.promise);
  const { rerender } = renderBackgroundChecks(new QueryClient());
  await vi.waitFor(() => expect(fakes.checkPronunciation).toHaveBeenCalledOnce());

  rerender({ busy: true });
  checking.resolve(doneOutcome);
  await act(() => new Promise((resolve) => setTimeout(resolve, 0)));

  expect(waiting).toEqual(new Set([second]));
  expect(fakes.checkPronunciation).toHaveBeenCalledOnce();

  rerender({ busy: false });
  await vi.waitFor(() => expect(waiting.size).toBe(0));
});

test("invalidates the session queries once a check is saved", async () => {
  serverWaitingFor(first);
  const queryClient = new QueryClient();
  const reportKey = ["sessions", first, "report"];
  queryClient.setQueryData(reportKey, "report before the check");

  renderBackgroundChecks(queryClient);

  await vi.waitFor(() => expect(queryClient.getQueryState(reportKey)?.isInvalidated).toBe(true));
  expect(fakes.savePronunciation).toHaveBeenCalledExactlyOnceWith(first, doneOutcome);
});

test("checks the waiting conversations once the model has downloaded", async () => {
  serverWaitingFor(first);
  fakes.modelInstalled.mockResolvedValue(false);
  let health = testHealth({
    pronunciationModel: false,
    pronunciationModelDownload: { status: "downloading", percent: 99 },
  });
  serve({ "/api/health": () => Response.json(health) });
  const queryClient = new QueryClient();
  renderBackgroundChecks(queryClient);
  await vi.waitFor(() => expect(queryClient.getQueryData(healthQuery.queryKey)).toEqual(health));
  await vi.waitFor(() => expect(fakes.modelInstalled).toHaveBeenCalled());
  expect(fakes.checkPronunciation).not.toHaveBeenCalled();

  health = testHealth();
  fakes.modelInstalled.mockResolvedValue(true);
  await act(() => queryClient.refetchQueries({ queryKey: healthQuery.queryKey }));

  await vi.waitFor(() => expect(fakes.checkPronunciation).toHaveBeenCalledOnce());
});
