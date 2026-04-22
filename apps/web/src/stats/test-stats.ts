import type { MetricKey } from "@triolingo/shared/metrics";
import type { Stats } from "@triolingo/shared/stats";

type Conversation = Stats["conversations"][number];

type MeasuredKey = Exclude<MetricKey, "correctSounds" | "unreducedVowels">;

export const statsNow = new Date(2026, 9, 23, 12).getTime();

function sessionId(number: number): string {
  return `00000000-0000-4000-8000-${String(number).padStart(12, "0")}`;
}

function daysAgo(days: number, hour = 18, minute = 30): number {
  return new Date(2026, 9, 23 - days, hour, minute).getTime();
}

function reviewed(
  speakingMs: number,
  metrics: Record<MeasuredKey, number>,
): Pick<Conversation, "analysis" | "speakingMs" | "metrics"> {
  return {
    analysis: "done",
    speakingMs,
    metrics: { ...metrics, correctSounds: null, unreducedVowels: null },
  };
}

export const sampleStats: Stats = {
  conversations: [
    {
      id: sessionId(1),
      startedAt: daysAgo(80),
      topic: "",
      ...reviewed(152_000, {
        wpm: 92.4,
        mlr: 4,
        midClausePauses: 9.8,
        longPauses: 3.4,
        fillers: 6,
        errors: 6.2,
        mtld: 46.1,
        wordsPerTurn: 13.2,
      }),
    },
    {
      id: sessionId(2),
      startedAt: daysAgo(61),
      topic: "Planning a weekend in Lisbon",
      ...reviewed(198_000, {
        wpm: 95.1,
        mlr: 4.3,
        midClausePauses: 9.5,
        longPauses: 3.1,
        fillers: 5.6,
        errors: 5.9,
        mtld: 47.8,
        wordsPerTurn: 14,
      }),
    },
    {
      id: sessionId(3),
      startedAt: daysAgo(47),
      topic: "",
      ...reviewed(176_000, {
        wpm: 94,
        mlr: 4.2,
        midClausePauses: 9.6,
        longPauses: 3.3,
        fillers: 5.8,
        errors: 6,
        mtld: 47.2,
        wordsPerTurn: 13.6,
      }),
    },
    {
      id: sessionId(4),
      startedAt: daysAgo(40),
      topic: "Ordering at a café",
      analysis: null,
      speakingMs: null,
      metrics: null,
    },
    {
      id: sessionId(5),
      startedAt: daysAgo(33),
      topic: "",
      ...reviewed(241_000, {
        wpm: 99.6,
        mlr: 4.7,
        midClausePauses: 8.9,
        longPauses: 2.9,
        fillers: 5.1,
        errors: 5.3,
        mtld: 50.4,
        wordsPerTurn: 15.5,
      }),
    },
    {
      id: sessionId(6),
      startedAt: daysAgo(31),
      topic: "Job interview for a frontend developer role",
      ...reviewed(263_000, {
        wpm: 102.3,
        mlr: 4.9,
        midClausePauses: 8.6,
        longPauses: 2.7,
        fillers: 4.9,
        errors: 5,
        mtld: 52,
        wordsPerTurn: 16.1,
      }),
    },
    {
      id: sessionId(7),
      startedAt: daysAgo(26),
      topic: "",
      ...reviewed(225_000, {
        wpm: 101,
        mlr: 5,
        midClausePauses: 8.7,
        longPauses: 2.8,
        fillers: 4.6,
        errors: 4.8,
        mtld: 53.5,
        wordsPerTurn: 17,
      }),
    },
    {
      id: sessionId(8),
      startedAt: daysAgo(19),
      topic:
        "Explaining to my manager why the release slipped by two weeks and what we will change next time\nStay calm and bring a plan",
      ...reviewed(287_000, {
        wpm: 106.8,
        mlr: 5.3,
        midClausePauses: 7.9,
        longPauses: 2.4,
        fillers: 4.2,
        errors: 4.4,
        mtld: 55.9,
        wordsPerTurn: 18.2,
      }),
    },
    {
      id: sessionId(9),
      startedAt: daysAgo(12),
      topic: "",
      ...reviewed(312_000, {
        wpm: 110.5,
        mlr: 5.6,
        midClausePauses: 7.4,
        longPauses: 2.2,
        fillers: 3.9,
        errors: 3.9,
        mtld: 57.3,
        wordsPerTurn: 19,
      }),
    },
    {
      id: sessionId(10),
      startedAt: daysAgo(9),
      topic: "Small talk with a new neighbour",
      ...reviewed(274_000, {
        wpm: 109.2,
        mlr: 5.5,
        midClausePauses: 7.6,
        longPauses: 2.1,
        fillers: 3.6,
        errors: 4.1,
        mtld: 58.8,
        wordsPerTurn: 19.6,
      }),
    },
    {
      id: sessionId(11),
      startedAt: daysAgo(8),
      topic: "Returning a jacket that doesn't fit",
      analysis: "failed",
      speakingMs: null,
      metrics: null,
    },
    {
      id: sessionId(12),
      startedAt: daysAgo(2),
      topic: "Job interview for a frontend developer role",
      ...reviewed(336_000, {
        wpm: 116.9,
        mlr: 5.9,
        midClausePauses: 6.7,
        longPauses: 1.9,
        fillers: 3.4,
        errors: 3.4,
        mtld: 60.2,
        wordsPerTurn: 20.8,
      }),
    },
    {
      id: sessionId(13),
      startedAt: daysAgo(1),
      topic: "",
      ...reviewed(358_000, {
        wpm: 121.3,
        mlr: 6.2,
        midClausePauses: 6.1,
        longPauses: 1.6,
        fillers: 3.1,
        errors: 3,
        mtld: 62.9,
        wordsPerTurn: 22.1,
      }),
    },
    {
      id: sessionId(14),
      startedAt: daysAgo(0, 9, 30),
      topic: "",
      analysis: "reviewing",
      speakingMs: null,
      metrics: null,
    },
  ],
  patterns: [],
};
