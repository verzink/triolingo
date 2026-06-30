import type { Period } from "@triolingo/shared/progress";

export const periodPhrases: Record<Period, string> = {
  7: "in the last 7 days",
  30: "in the last 30 days",
  90: "in the last 90 days",
  all: "so far",
};

export const previousPhrases: Record<Exclude<Period, "all">, string> = {
  7: "the previous 7 days",
  30: "the previous 30 days",
  90: "the previous 90 days",
};
