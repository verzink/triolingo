import type { Review } from "@triolingo/shared/review";
import { sampleReview } from "../analysis/test-review";

export type Mistake = Review["mistakes"][number];

export const yesterday: Mistake = {
  turn: 1,
  quote: "I have finished it yesterday",
  correction: "I finished it yesterday",
  category: "tense",
  rule: "Present perfect with a finished past time",
  explanation: "Yesterday is over, so the verb needs the past simple.",
  severity: "high",
  patternId: 0,
  patternTitle: "Past simple with a finished time",
};

export const lastWeek: Mistake = {
  ...yesterday,
  turn: 2,
  quote: "I have seen him last week",
  correction: "I saw him last week",
};

export const ayer: Mistake = {
  ...yesterday,
  quote: "Ayer he comido paella",
  correction: "Ayer comí paella",
  rule: "Preterite for a finished time",
  explanation: "Ayer is over, so the verb takes the preterite: comí.",
  patternTitle: "The preterite with ayer",
};

export const articles: Mistake = {
  turn: 3,
  quote: "I bought car",
  correction: "I bought a car",
  category: "articles",
  rule: "Article before a singular countable noun",
  explanation: "A singular countable noun needs a or the in front of it.",
  severity: "medium",
  patternId: 0,
  patternTitle: "Articles with countable nouns",
};

export const onTheBus: Mistake = {
  ...articles,
  quote: "I came in the bus",
  correction: "I came on the bus",
  category: "prepositions",
  rule: "On with buses and trains",
  explanation: "You travel on a bus or a train, not in it.",
  patternTitle: "Prepositions with transport",
};

export const veryMuch: Mistake = {
  ...articles,
  quote: "I like very much coffee",
  correction: "I like coffee very much",
  category: "wordOrder",
  rule: "Very much after the object",
  explanation: "Very much comes after the thing you like, not before it.",
  patternTitle: "Where very much goes",
};

export const finishedOnMonday = {
  patternId: 1,
  correctUses: 1,
  example: "I finished it on Monday.",
};

export function reviewWith(mistakes: Mistake[], patternUses: Review["patternUses"] = []): Review {
  return { ...sampleReview, mistakes, patternUses };
}

export function patternNote(id: number, { patternTitle, rule }: Mistake) {
  return { id, title: patternTitle, rule };
}

export function example({ quote, correction }: Mistake) {
  return { quote, correction };
}
