import type { PatternStatus } from "@triolingo/shared/patterns";

type PatternTimeline = {
  mistakeTimes: number[];
  correctUseTimes: number[];
  analyzedTimes: number[];
};

const recurringMistakeConversations = 2;

const masteredCorrectUseConversations = 2;

const masteredAnalyzedConversations = 3;

export function patternStatus(timeline: PatternTimeline): PatternStatus {
  const latestMistake = Math.max(...timeline.mistakeTimes);
  const countAfterLatestMistake = (times: number[]) =>
    times.filter((time) => time > latestMistake).length;
  const correctUseConversations = countAfterLatestMistake(timeline.correctUseTimes);
  if (
    correctUseConversations >= masteredCorrectUseConversations &&
    countAfterLatestMistake(timeline.analyzedTimes) >= masteredAnalyzedConversations
  ) {
    return "mastered";
  }
  if (correctUseConversations > 0) {
    return "improving";
  }
  if (timeline.mistakeTimes.length >= recurringMistakeConversations) {
    return "recurring";
  }
  return "new";
}
