import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Report } from "@triolingo/shared/report";
import { ApiError } from "../api/client";
import { analysisQuery, reportQuery } from "../api/queries";
import { retryAnalysis } from "../api/sessions";

export type Feedback =
  | { state: "loading" | "queued" | "transcribing" | "reviewing" | "missing" | "unreachable" }
  | { state: "failed" | "retryFailed"; retry: () => void }
  | { state: "ready"; report: Report };

export function useFeedback(sessionId: string): Feedback {
  const queryClient = useQueryClient();
  const analysisOptions = analysisQuery(sessionId);
  const analysis = useQuery(analysisOptions);
  const status = analysis.data?.status;
  const report = useQuery({ ...reportQuery(sessionId), enabled: status === "done" });
  const retry = useMutation({
    mutationFn: () => retryAnalysis(sessionId),
    onSuccess: (state) => queryClient.setQueryData(analysisOptions.queryKey, state),
  });

  if (status === undefined) {
    if (analysis.error === null) {
      return { state: "loading" };
    }
    const missing = analysis.error instanceof ApiError && analysis.error.status === 404;
    return { state: missing ? "missing" : "unreachable" };
  }
  if (status === "failed") {
    return { state: retry.isError ? "retryFailed" : "failed", retry: () => retry.mutate() };
  }
  if (status !== "done") {
    return { state: status };
  }
  if (report.data === undefined) {
    return { state: report.isError ? "unreachable" : "loading" };
  }
  return { state: "ready", report: report.data };
}
