import { queryOptions } from "@tanstack/react-query";
import {
  type AnalysisState,
  analysisStateSchema,
  unfinishedStatuses,
} from "@triolingo/shared/analysis";
import { healthSchema } from "@triolingo/shared/health";
import type { LanguageCode } from "@triolingo/shared/languages";
import { reportSchema } from "@triolingo/shared/report";
import { settingsSchema } from "@triolingo/shared/settings";
import { type Stats, statsSchema } from "@triolingo/shared/stats";
import { voiceSchema } from "@triolingo/shared/voices";
import * as z from "zod";
import { ApiError, fetchJson } from "./client";

const defaultRetries = 3;
const analysisPollInterval = 2_000;
const statsPollInterval = 5_000;
const modelDownloadPollInterval = 1_000;

const unfinished: ReadonlySet<AnalysisState["status"]> = new Set(unfinishedStatuses);

const voiceListSchema = z.array(voiceSchema);

function retryUnlessMissing(failureCount: number, error: Error): boolean {
  return failureCount < defaultRetries && !(error instanceof ApiError && error.status === 404);
}

function beingAnalyzed({ analysis }: Stats["conversations"][number]): boolean {
  return analysis !== null && unfinished.has(analysis);
}

export const settingsQuery = queryOptions({
  queryKey: ["settings"],
  queryFn: ({ signal }) => fetchJson("/api/settings", settingsSchema, { signal }),
});

export const healthQuery = queryOptions({
  queryKey: ["health"],
  queryFn: ({ signal }) => fetchJson("/api/health", healthSchema, { signal }),
  refetchInterval: ({ state }) =>
    state.data?.pronunciationModelDownload?.status === "downloading"
      ? modelDownloadPollInterval
      : false,
});

export function voicesQuery(language: LanguageCode) {
  return queryOptions({
    queryKey: ["voices", language],
    queryFn: ({ signal }) =>
      fetchJson(`/api/voices?language=${language}`, voiceListSchema, { signal }),
    staleTime: Infinity,
  });
}

export function analysisQuery(sessionId: string) {
  return queryOptions({
    queryKey: ["sessions", sessionId, "analysis"],
    queryFn: ({ signal }) =>
      fetchJson(`/api/sessions/${sessionId}/analysis`, analysisStateSchema, { signal }),
    refetchInterval: ({ state }) =>
      state.data !== undefined && unfinished.has(state.data.status) ? analysisPollInterval : false,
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

export function statsQuery(language: LanguageCode) {
  return queryOptions({
    queryKey: ["sessions", "stats", language],
    queryFn: ({ signal }) => fetchJson(`/api/stats?language=${language}`, statsSchema, { signal }),
    refetchInterval: ({ state }) =>
      state.data?.conversations.some(beingAnalyzed) ? statsPollInterval : false,
  });
}
