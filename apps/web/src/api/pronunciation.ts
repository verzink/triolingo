import { healthSchema } from "@triolingo/shared/health";
import {
  type PendingCheck,
  pendingCheckSchema,
  type PronunciationOutcome,
} from "@triolingo/shared/pronunciation";
import * as z from "zod";
import { ApiError, fetchJson, fetchOk } from "./client";

const pendingCheckListSchema = z.array(pendingCheckSchema);

const settledStatuses: ReadonlySet<number> = new Set([404, 409]);

export async function modelInstalled(): Promise<boolean> {
  const health = await fetchJson("/api/health", healthSchema);
  return health.pronunciationModel;
}

export async function startModelDownload(): Promise<void> {
  await fetchOk("/api/pronunciation/model", { method: "POST" });
}

export function pendingChecks(): Promise<PendingCheck[]> {
  return fetchJson("/api/pronunciation/pending", pendingCheckListSchema);
}

export async function savePronunciation(
  sessionId: string,
  outcome: PronunciationOutcome,
): Promise<void> {
  try {
    await fetchOk(`/api/sessions/${sessionId}/pronunciation`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(outcome),
    });
  } catch (error) {
    if (!(error instanceof ApiError && settledStatuses.has(error.status))) {
      throw error;
    }
  }
}
