export type PatternStatus = "new" | "recurring" | "improving" | "mastered";

type PatternHistory = {
  mistakeTimes: number[];
  correctUseTimes: number[];
  analyzedTimes: number[];
};

const recurringMistakeConversations = 2;

const masteredCorrectUseConversations = 2;

const masteredAnalyzedConversations = 3;

export function patternStatus(history: PatternHistory): PatternStatus {
  const latestMistake = Math.max(...history.mistakeTimes);
  const countAfterLatestMistake = (times: number[]) =>
    times.filter((time) => time > latestMistake).length;
  const correctUseConversations = countAfterLatestMistake(history.correctUseTimes);
  if (
    correctUseConversations >= masteredCorrectUseConversations &&
    countAfterLatestMistake(history.analyzedTimes) >= masteredAnalyzedConversations
  ) {
    return "mastered";
  }
  if (correctUseConversations > 0) {
    return "improving";
  }
  if (history.mistakeTimes.length >= recurringMistakeConversations) {
    return "recurring";
  }
  return "new";
}
