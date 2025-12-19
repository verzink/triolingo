import { queryOptions } from "@tanstack/react-query";
import { type AnalysisState, analysisStateSchema } from "@triolingo/shared/analysis";
import { reportSchema } from "@triolingo/shared/report";
import { settingsSchema } from "@triolingo/shared/settings";
import { ApiError, fetchJson } from "./client";

const defaultRetries = 3;
const analysisPollInterval = 2_000;

const workingStatuses: ReadonlySet<AnalysisState["status"]> = new Set([
  "queued",
  "transcribing",
  "reviewing",
]);

function retryUnlessMissing(failureCount: number, error: Error): boolean {
  return failureCount < defaultRetries && !(error instanceof ApiError && error.status === 404);
}

export const settingsQuery = queryOptions({
  queryKey: ["settings"],
  queryFn: ({ signal }) => fetchJson("/api/settings", settingsSchema, { signal }),
});

export function analysisQuery(sessionId: string) {
  return queryOptions({
    queryKey: ["sessions", sessionId, "analysis"],
    queryFn: ({ signal }) =>
      fetchJson(`/api/sessions/${sessionId}/analysis`, analysisStateSchema, { signal }),
    refetchInterval: ({ state }) =>
      state.data !== undefined && workingStatuses.has(state.data.status)
        ? analysisPollInterval
        : false,
    retry: retryUnlessMissing,
  });
}

export function reportQuery(sessionId: string) {
  return queryOptions({
    queryKey: ["sessions", sessionId, "report"],
    queryFn: ({ signal }) =>
      fetchJson(`/api/sessions/${sessionId}/report`, reportSchema, { signal }),
    staleTime: Infinity,
    retry: retryUnlessMissing,
  });
}
