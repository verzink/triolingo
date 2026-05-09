import { type AnalysisState, unfinishedStatuses } from "@triolingo/shared/analysis";
import type { Stats } from "@triolingo/shared/stats";

const topicLength = 80;

const lastPartialWord = /\s+\S*$/;

const unfinished: ReadonlySet<AnalysisState["status"]> = new Set(unfinishedStatuses);

const startTime = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

export function conversationTime(startedAt: number): string {
  return startTime.format(startedAt);
}

export function conversationTopic(topic: string): string {
  const [firstLine = ""] = topic.split("\n", 1);
  const line = firstLine.trim();
  if (line === "") {
    return "Free conversation";
  }
  if (line.length <= topicLength) {
    return line;
  }
  const wholeWords = line.slice(0, topicLength + 1).replace(lastPartialWord, "");
  return `${wholeWords.slice(0, topicLength)}…`;
}

export function feedbackNote(analysis: Stats["conversations"][number]["analysis"]): string | null {
  if (analysis === null) {
    return "No feedback";
  }
  if (unfinished.has(analysis)) {
    return "Feedback on its way";
  }
  return analysis === "failed" ? "Feedback failed" : null;
}
