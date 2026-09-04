import type { Report } from "@triolingo/shared/report";

export const sampleReport = {
  sessionId: "5b2f0c8e-3d41-4a7b-9e16-0f8a2c4d6b13",
  practiceLanguage: "en",
  explanationLanguage: "en",
  startedAt: Date.UTC(2026, 9, 12, 18, 30),
  speakingMs: 214_000,
  metrics: [
    { key: "wpm", value: 112.4, baseline: 104.9 },
    { key: "errors", value: 3.1, baseline: 4.6 },
    { key: "correctSounds", value: 87.5, baseline: null },
  ],
  baselineConversations: 3,
  summary:
    "You talked about your work as a designer with real examples and kept the conversation moving. The main slip was the present tense for projects that are already finished.",
  contextFeedback: "",
  strengths: [
    {
      title: "Real examples",
      detail:
        "You backed up what you said with a project you worked on, which gave your partner something to ask about.",
      quote: "Last year I redesigned the app for a bike shop.",
    },
    {
      title: "Asking back",
      detail: "You asked your partner questions too instead of only answering.",
      quote: "What about you, do you like your job?",
    },
  ],
  nextFocus: [
    "Tell the story of a past project and check that every verb is in the past.",
    "Use -er comparatives for short adjectives: easier, faster, cheaper.",
  ],
  keyIssues: [
    {
      title: "Past tense for finished work",
      why: "When you talked about projects that are over, the verb often stayed in the present.",
      tip: "Before you describe a project, ask yourself if it's finished. If it is, start with a past verb like worked or made.",
    },
  ],
  mistakes: [
    {
      quote: "Last year I work on a big website",
      correction: "Last year I worked on a big website",
      explanation: "Last year is over, so the verb needs the past simple: work becomes worked.",
      severity: "high",
      snippet: { startMs: 41_200, endMs: 43_900 },
    },
    {
      quote: "it was more easy",
      correction: "it was easier",
      explanation: "Short adjectives add -er instead of taking more: easier, faster, cheaper.",
      severity: "medium",
      snippet: null,
    },
  ],
  betterPhrasing: [
    {
      original: "I make the design of the screens.",
      natural: "I design the screens.",
      why: "Design works as a verb on its own, which is shorter and sounds more natural.",
    },
  ],
  pronunciation: null,
} satisfies Report;
