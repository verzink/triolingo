import type { MetricKey } from "@triolingo/shared/metrics";
import type { Stats } from "@triolingo/shared/stats";

type Conversation = Stats["conversations"][number];

type Hit = Stats["patterns"][number]["hits"][number];

type SoundHit = Stats["sounds"][number]["hits"][number];

type MeasuredKey = Exclude<MetricKey, "correctSounds" | "unreducedVowels">;

export const statsNow = new Date(2026, 9, 23, 12).getTime();

function sessionId(number: number): string {
  return `00000000-0000-4000-8000-${String(number).padStart(12, "0")}`;
}

function daysAgo(days: number, hour = 18, minute = 30): number {
  return new Date(2026, 9, 23 - days, hour, minute).getTime();
}

function hit(
  conversation: number,
  days: number,
  ...examples: [quote: string, correction: string][]
): Hit {
  return {
    sessionId: sessionId(conversation),
    startedAt: daysAgo(days),
    count: examples.length,
    examples: examples.map(([quote, correction]) => ({ quote, correction })),
  };
}

function heard(conversation: number, days: number, count: number, ...words: string[]): SoundHit {
  return {
    sessionId: sessionId(conversation),
    startedAt: daysAgo(days),
    count,
    examples: words.map((word) => ({ word })),
  };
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
  patterns: [
    {
      id: 1,
      title: "Past tense for finished events",
      rule: "Past simple",
      status: "recurring",
      hits: [
        hit(
          3,
          47,
          ["I go to the cinema last week", "I went to the cinema last week"],
          ["we meet them yesterday", "we met them yesterday"],
        ),
        hit(7, 26, ["she tell me about it on Monday", "she told me about it on Monday"]),
        hit(
          9,
          12,
          ["I buy a new laptop last month", "I bought a new laptop last month"],
          ["we have a long call yesterday", "we had a long call yesterday"],
        ),
        hit(13, 1, [
          "the team finish the release on Friday",
          "the team finished the release on Friday",
        ]),
      ],
    },
    {
      id: 2,
      title: "Articles before singular nouns",
      rule: "Indefinite article",
      status: "recurring",
      hits: [
        hit(
          8,
          19,
          ["I work as developer", "I work as a developer"],
          ["it was interesting experience", "it was an interesting experience"],
          ["we need new plan", "we need a new plan"],
        ),
        hit(
          12,
          2,
          ["I had interview on Tuesday", "I had an interview on Tuesday"],
          ["she is engineer", "she is an engineer"],
        ),
      ],
    },
    {
      id: 3,
      title: "Comparatives with -er",
      rule: "Comparative of short adjectives",
      status: "new",
      hits: [hit(12, 2, ["this flat is more cheap", "this flat is cheaper"])],
    },
    {
      id: 4,
      title: "Prepositions of time",
      rule: "In, on and at with times",
      status: "improving",
      hits: [
        hit(
          5,
          33,
          ["I was born on 1995", "I was born in 1995"],
          ["see you in Monday", "see you on Monday"],
        ),
        hit(8, 19, ["the meeting is in 10 o'clock", "the meeting is at 10 o'clock"]),
      ],
    },
    {
      id: 5,
      title: "Third person -s",
      rule: "Present simple with he, she and it",
      status: "mastered",
      hits: [
        hit(
          1,
          80,
          ["he work from home", "he works from home"],
          ["it take an hour", "it takes an hour"],
        ),
        hit(2, 61, ["my sister live in Porto", "my sister lives in Porto"]),
        hit(7, 26, ["she want to join us", "she wants to join us"]),
      ],
    },
    {
      id: 6,
      title: "Word order in questions",
      rule: "Question word order",
      status: "new",
      hits: [hit(10, 9, ["what you are doing this weekend?", "what are you doing this weekend?"])],
    },
    {
      id: 7,
      title: "Make or do",
      rule: "Collocations with make and do",
      status: "mastered",
      hits: [hit(2, 61, ["I did a mistake", "I made a mistake"])],
    },
  ],
  sounds: [],
};

const pronunciationChecks = new Map([
  [sessionId(5), { correctSounds: 84.6, unreducedVowels: 3.8 }],
  [sessionId(6), { correctSounds: 86.2, unreducedVowels: 3.3 }],
  [sessionId(7), { correctSounds: 85.4, unreducedVowels: 3.5 }],
  [sessionId(8), { correctSounds: 87.9, unreducedVowels: 2.8 }],
  [sessionId(9), { correctSounds: 88.6, unreducedVowels: 2.5 }],
  [sessionId(10), { correctSounds: 90.1, unreducedVowels: 2.1 }],
  [sessionId(12), { correctSounds: 91.7, unreducedVowels: 1.5 }],
  [sessionId(13), { correctSounds: 93.4, unreducedVowels: 1.1 }],
]);

function withCheck(conversation: Conversation): Conversation {
  const check = pronunciationChecks.get(conversation.id);
  if (check === undefined || conversation.metrics === null) {
    return conversation;
  }
  return { ...conversation, metrics: { ...conversation.metrics, ...check } };
}

export const soundStats: Stats = {
  ...sampleStats,
  conversations: sampleStats.conversations.map(withCheck),
  sounds: [
    {
      key: "ɪ>iː",
      title: "short i as in sit sounds like long ee as in see",
      tip: "Keep it short and relaxed: sit, not seat.",
      status: "improving",
      hits: [
        heard(5, 33, 2, "live", "still"),
        heard(7, 26, 2, "it", "big"),
        heard(9, 12, 1, "live"),
      ],
    },
    {
      key: "æ>ɛ",
      title: "a as in cat sounds like e as in bed",
      tip: "Drop your jaw and open your mouth wider: bad, not bed.",
      status: "mastered",
      hits: [heard(5, 33, 2, "bad", "back"), heard(6, 31, 1, "plan")],
    },
    {
      key: "θ>s",
      title: "th as in think sounds like s",
      tip: "Put the tip of your tongue between your teeth and blow gently. For s it stays behind the teeth.",
      status: "recurring",
      hits: [
        heard(6, 31, 3, "think", "three", "method"),
        heard(8, 19, 2, "thing", "month"),
        heard(10, 9, 2, "thanks", "birthday"),
        heard(13, 1, 3, "think", "nothing", "both"),
      ],
    },
    {
      key: "w>v",
      title: "w as in want sounds like v",
      tip: "Round your lips as if to whistle, then open them. Your teeth shouldn't touch your lip.",
      status: "recurring",
      hits: [
        heard(7, 26, 1, "work"),
        heard(9, 12, 3, "we", "weekend", "away"),
        heard(12, 2, 2, "work", "web"),
      ],
    },
    {
      key: "ð>d",
      title: "th as in this sounds like d",
      tip: "Keep the tip of your tongue between your teeth and let the sound flow instead of tapping the ridge behind them.",
      status: "new",
      hits: [heard(12, 2, 3, "they", "that")],
    },
    {
      key: "z>s",
      title: "z as in his sounds like s",
      tip: "Keep your voice on to the end of the word: his, dogs.",
      status: "new",
      hits: [heard(13, 1, 2, "was", "plans")],
    },
  ],
};
