import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { act, cleanup, renderHook } from "@testing-library/react";
import type { AnalysisState } from "@triolingo/shared/analysis";
import type { Stats } from "@triolingo/shared/stats";
import { createElement } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { statsNow } from "../stats/test-stats";
import { statsQuery } from "./queries";
import { serve } from "./test-fetch";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function oneConversation(analysis: AnalysisState["status"]): Stats {
  return {
    conversations: [
      {
        id: "00000000-0000-4000-8000-000000000001",
        startedAt: statsNow,
        topic: "",
        analysis,
        speakingMs: null,
        metrics: null,
      },
    ],
    patterns: [],
    sounds: [],
  };
}

function watchStats(answer: () => Stats) {
  const fetchMock = serve({ "/api/stats?language=en": () => Response.json(answer()) });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  renderHook(() => useQuery(statsQuery("en")), {
    wrapper: ({ children }) => createElement(QueryClientProvider, { client }, children),
  });
  return fetchMock;
}

async function advance(milliseconds: number) {
  await act(() => vi.advanceTimersByTimeAsync(milliseconds));
}

test("statsQuery polls every 5 s until the analysis is done", async () => {
  const answers = [oneConversation("reviewing"), oneConversation("reviewing")];
  const fetchMock = watchStats(() => answers.shift() ?? oneConversation("done"));

  await advance(0);
  expect(fetchMock).toHaveBeenCalledTimes(1);
  await advance(4_999);
  expect(fetchMock).toHaveBeenCalledTimes(1);
  await advance(1);
  expect(fetchMock).toHaveBeenCalledTimes(2);

  await advance(5_000);
  expect(fetchMock).toHaveBeenCalledTimes(3);
  await advance(15_000);
  expect(fetchMock).toHaveBeenCalledTimes(3);
});
