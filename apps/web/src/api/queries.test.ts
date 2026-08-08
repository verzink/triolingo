import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { act, cleanup, renderHook } from "@testing-library/react";
import type { AnalysisState } from "@triolingo/shared/analysis";
import type { Stats } from "@triolingo/shared/stats";
import { createElement } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { statsNow } from "../stats/test-stats";
import { statsQuery } from "./queries";
import { serve } from "./test-fetch";

const statsPath = "/api/stats?language=en";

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

async function advance(milliseconds: number) {
  await act(() => vi.advanceTimersByTimeAsync(milliseconds));
}

test("polls the stats every 5 seconds until no conversation is being analysed", async () => {
  const answers = [oneConversation("reviewing")];
  const fetchMock = serve({
    [statsPath]: () => Response.json(answers.shift() ?? oneConversation("done")),
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  renderHook(() => useQuery(statsQuery("en")), {
    wrapper: ({ children }) => createElement(QueryClientProvider, { client }, children),
  });

  await advance(0);
  expect(fetchMock).toHaveBeenCalledTimes(1);
  await advance(4_999);
  expect(fetchMock).toHaveBeenCalledTimes(1);
  await advance(1);
  expect(fetchMock).toHaveBeenCalledTimes(2);
  await advance(15_000);
  expect(fetchMock).toHaveBeenCalledTimes(2);
});
