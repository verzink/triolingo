import type { Period } from "@triolingo/shared/progress";

export const periodPhrases: Record<Period, string> = {
  7: "in the last 7 days",
  30: "in the last 30 days",
  90: "in the last 90 days",
  all: "so far",
};
