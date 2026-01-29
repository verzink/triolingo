import { type AnalysisState, analysisStateSchema } from "@triolingo/shared/analysis";
import type { InterruptRequest } from "@triolingo/shared/reply";
import type { Report } from "@triolingo/shared/report";
import {
  type SessionEnd,
  sessionEndSchema,
  type SessionStart,
  sessionStartSchema,
} from "@triolingo/shared/session";
import { ApiError, fetchJson, fetchOk } from "./client";

type Snippet = NonNullable<Report["mistakes"][number]["snippet"]>;

export function createSession(signal: AbortSignal): Promise<SessionStart> {
  return fetchJson("/api/sessions", sessionStartSchema, { method: "POST", signal });
}

export async function interruptReply(
  sessionId: string,
  spokenText: string,
  signal: AbortSignal,
): Promise<void> {
  await fetchOk(`/api/sessions/${sessionId}/interrupt`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ spokenText } satisfies InterruptRequest),
    signal,
  });
}

export async function endSession(
  sessionId: string,
  recording: Blob,
  signal: AbortSignal,
): Promise<SessionEnd> {
  try {
    return await fetchJson(`/api/sessions/${sessionId}/end`, sessionEndSchema, {
      method: "POST",
      headers: { "Content-Type": "audio/wav" },
      body: recording,
      signal,
    });
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      return { kept: false };
    }
    throw error;
  }
}

export function retryAnalysis(sessionId: string): Promise<AnalysisState> {
  return fetchJson(`/api/sessions/${sessionId}/analysis/retry`, analysisStateSchema, {
    method: "POST",
  });
}

export function snippetUrl(sessionId: string, { startMs, endMs }: Snippet): string {
  const params = new URLSearchParams({ startMs: String(startMs), endMs: String(endMs) });
  return `/api/sessions/${sessionId}/audio?${params.toString()}`;
}
