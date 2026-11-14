import type { PatternStatus } from "@triolingo/shared/patterns";

type PatternTimeline = {
  mistakeTimes: number[];
  correctUseTimes: number[];
  analyzedTimes: number[];
};

const recurringMistakes = 2;
const masteryUses = 2;
const masteryConversations = 3;

export function patternStatus(timeline: PatternTimeline): PatternStatus {
  const latestMistake = Math.max(...timeline.mistakeTimes);
  const after = (times: number[]) => times.filter((time) => time > latestMistake).length;
  const correctUses = after(timeline.correctUseTimes);
  if (correctUses >= masteryUses && after(timeline.analyzedTimes) >= masteryConversations) {
    return "mastered";
  }
  if (correctUses > 0) {
    return "improving";
  }
  if (timeline.mistakeTimes.length >= recurringMistakes) {
    return "recurring";
  }
  return "new";
}
