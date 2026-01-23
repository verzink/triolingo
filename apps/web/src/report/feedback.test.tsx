import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook } from "@testing-library/react";
import type { AnalysisState } from "@triolingo/shared/analysis";
import { afterEach, assert, beforeEach, expect, test, vi } from "vitest";
import { useFeedback } from "./feedback";
import { sampleReport } from "./test-report";

const { sessionId } = sampleReport;
const analysisPath = `/api/sessions/${sessionId}/analysis`;
const retryPath = `/api/sessions/${sessionId}/analysis/retry`;
const reportPath = `/api/sessions/${sessionId}/report`;

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function serve(routes: Record<string, () => Response>) {
  const fetchMock = vi.fn((path: string) => {
    const respond = routes[path];
    return respond === undefined
      ? Promise.reject(new TypeError("Failed to fetch"))
      : Promise.resolve(respond());
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function inTurn(statuses: AnalysisState["status"][]) {
  const left = [...statuses];
  return () => Response.json({ status: left.length > 1 ? left.shift() : left[0] });
}

function renderFeedback() {
  const client = new QueryClient();
  return renderHook(() => useFeedback(sessionId), {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
}

async function advance(milliseconds: number) {
  await act(() => vi.advanceTimersByTimeAsync(milliseconds));
}

test("polls the analysis until it is done, then loads the report", async () => {
  const fetchMock = serve({
    [analysisPath]: inTurn(["queued", "transcribing", "reviewing", "done"]),
    [reportPath]: () => Response.json(sampleReport),
  });
  const { result } = renderFeedback();
  expect(result.current).toEqual({ state: "loading" });

  await advance(1_000);
  expect(result.current).toEqual({ state: "queued" });
  await advance(2_000);
  expect(result.current).toEqual({ state: "transcribing" });
  await advance(2_000);
  expect(result.current).toEqual({ state: "reviewing" });
  await advance(2_000);
  expect(result.current).toEqual({ state: "ready", report: sampleReport });
  await advance(10_000);
  expect(fetchMock.mock.calls.map(([path]) => path)).toEqual([
    analysisPath,
    analysisPath,
    analysisPath,
    analysisPath,
    reportPath,
  ]);
});

test("knows at once when the conversation has no analysis", async () => {
  const fetchMock = serve({
    [analysisPath]: () => Response.json({ error: "Not found" }, { status: 404 }),
  });
  const { result } = renderFeedback();

  await advance(0);
  expect(result.current).toEqual({ state: "missing" });
  await advance(10_000);
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

test("retries a failed analysis and polls again from the state the server returns", async () => {
  const fetchMock = serve({
    [analysisPath]: inTurn(["failed", "transcribing"]),
    [retryPath]: () => Response.json({ status: "queued" }, { status: 202 }),
  });
  const { result } = renderFeedback();
  await advance(5_000);
  const failed = result.current;
  assert(failed.state === "failed");

  act(() => failed.retry());
  await advance(1_000);
  expect(fetchMock).toHaveBeenCalledWith(retryPath, { method: "POST" });
  expect(result.current).toEqual({ state: "queued" });
  await advance(2_000);
  expect(result.current).toEqual({ state: "transcribing" });
});

test("says when a retry couldn't reach the server and keeps offering it", async () => {
  serve({ [analysisPath]: inTurn(["failed"]) });
  const { result } = renderFeedback();
  await advance(1_000);
  const failed = result.current;
  assert(failed.state === "failed");

  act(() => failed.retry());
  await advance(1_000);
  const retryFailed = result.current;
  assert(retryFailed.state === "retryFailed");

  serve({
    [analysisPath]: inTurn(["transcribing"]),
    [retryPath]: () => Response.json({ status: "queued" }, { status: 202 }),
  });
  act(() => retryFailed.retry());
  await advance(1_000);
  expect(result.current).toEqual({ state: "queued" });
});

test("gives up on an unreachable server after a few retries", async () => {
  const fetchMock = serve({});
  const { result } = renderFeedback();

  await advance(1_000);
  expect(result.current).toEqual({ state: "loading" });
  await advance(10_000);
  expect(result.current).toEqual({ state: "unreachable" });
  expect(fetchMock).toHaveBeenCalledTimes(4);
});

test("keeps showing the last status it got when later polls fail", async () => {
  const answers = [Response.json({ status: "reviewing" })];
  serve({
    [analysisPath]: () =>
      answers.shift() ?? Response.json({ error: "Database is locked" }, { status: 500 }),
  });
  const { result } = renderFeedback();

  await advance(1_000);
  expect(result.current).toEqual({ state: "reviewing" });
  await advance(20_000);
  expect(result.current).toEqual({ state: "reviewing" });
});
