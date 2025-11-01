import type { Review } from "@triolingo/shared/review";

export const sampleReview: Review = {
  summary:
    "You talked easily about your weekend and kept the conversation going with your own details. Most of your past tenses were right, but one finished event slipped into the present.",
  strengths: [
    {
      title: "Adding details",
      detail:
        "You didn't stop at a short answer: you said what you did, which gave your partner more to ask about.",
      quote: "Yes, very warm. We swam every day.",
    },
  ],
  mistakes: [
    {
      turn: 1,
      quote: "I go to the beach",
      correction: "I went to the beach",
      category: "tense",
      rule: "Past simple",
      explanation: "The weekend is over, so the verb needs the past simple: go becomes went.",
      severity: "high",
      patternId: 4,
      patternTitle: "Past tense for finished events",
    },
    {
      turn: 3,
      quote: "stay more long",
      correction: "stay longer",
      category: "grammarOther",
      rule: "Comparative of short adjectives",
      explanation: "Short adjectives add -er instead of taking more: longer, warmer, cheaper.",
      severity: "medium",
      patternId: 0,
      patternTitle: "Comparatives with -er",
    },
  ],
  keyIssues: [
    {
      title: "Past tense in stories",
      why: "This keeps coming back: when you talk about something that's already over, the verb often stays in the present.",
      tip: "When you tell a story, check the first verb of each sentence: went, saw, ate.",
      mistakeIndexes: [0],
    },
  ],
  betterPhrasing: [
    {
      turn: 3,
      original: "Yes, but next time I want to stay more long.",
      natural: "Definitely, but next time I'd like to stay a bit longer.",
      why: '"I\'d like to" sounds softer than "I want to" when you talk about plans.',
    },
  ],
  discourseFillers: [],
  selfRepairs: 1,
  nextFocus: ["Tell a short story about your last trip and check that every verb is in the past."],
  contextFeedback: "",
  learnerFacts: ["They spent last weekend at the beach with their sister."],
  conversationGist:
    "They talked about last weekend at the beach with their sister and said they'd like to stay longer next time.",
  speakingLevel: "B1",
  patternUses: [{ patternId: 4, correctUses: 2, example: "We swam every day." }],
};
