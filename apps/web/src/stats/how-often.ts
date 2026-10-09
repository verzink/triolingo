import type { Period } from "@triolingo/shared/progress";
import { timesText } from "../report/format";
import { periodPhrases } from "./period";

export function howOften(inPeriod: number, overall: number, period: Period): string {
  const times = timesText(inPeriod);
  const sentence = `${times.charAt(0).toUpperCase()}${times.slice(1)} ${periodPhrases[period]}`;
  return overall > inPeriod ? `${sentence}, ${overall} in total` : sentence;
}
