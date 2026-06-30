import type { Period } from "@triolingo/shared/progress";
import { periodPhrases } from "./period";

const timesWords = new Map([
  [1, "Once"],
  [2, "Twice"],
]);

export function mistakeCounts(inPeriod: number, overall: number, period: Period): string {
  const times = `${timesWords.get(inPeriod) ?? `${inPeriod} times`} ${periodPhrases[period]}`;
  return overall > inPeriod ? `${times}, ${overall} in total` : times;
}
