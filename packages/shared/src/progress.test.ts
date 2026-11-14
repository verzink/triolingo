import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import type { MetricKey } from "./metrics";
import type { PatternStatus } from "./patterns";
import {
  availableMetrics,
  dayStreak,
  metricMeans,
  metricSeries,
  periodMistakes,
  periodSounds,
  practiceCalendar,
  practiceTotals,
  splitByPeriod,
} from "./progress";
import type { Stats } from "./stats";

type Conversation = Stats["conversations"][number];
type Pattern = Stats["patterns"][number];
type Hit = Pattern["hits"][number];
type Sound = Stats["sounds"][number];
type SoundHit = Sound["hits"][number];

const at = (date: number, hour = 12, minute = 0) => new Date(2026, 9, date, hour, minute).getTime();
const march = (date: number, hour = 12) => new Date(2026, 2, date, hour).getTime();
const april = (date: number, hour = 12) => new Date(2026, 3, date, hour).getTime();
const now = at(23);

function conversation(startedAt: number, fields: Partial<Conversation> = {}): Conversation {
  return {
    id: crypto.randomUUID(),
    startedAt,
    topic: "",
    analysis: null,
    speakingMs: null,
    metrics: null,
    ...fields,
  };
}

const unmeasured: Record<MetricKey, number | null> = {
  wpm: null,
  mlr: null,
  midClausePauses: null,
  longPauses: null,
  fillers: null,
  errors: null,
  mtld: null,
  wordsPerTurn: null,
  correctSounds: null,
  unreducedVowels: null,
};

function analyzed(startedAt: number, metrics: Partial<Record<MetricKey, number>>): Conversation {
  return conversation(startedAt, { analysis: "done", metrics: { ...unmeasured, ...metrics } });
}

function pattern(id: number, status: PatternStatus, hits: Hit[]): Pattern {
  return { id, title: `Pattern ${id}`, rule: `Rule ${id}`, status, hits };
}

function hit(startedAt: number, count: number, examples: Hit["examples"] = []): Hit {
  return { sessionId: crypto.randomUUID(), startedAt, count, examples };
}

function mixUp(key: string, status: PatternStatus, hits: SoundHit[]): Sound {
  return { key, title: `Sound ${key}`, tip: `Tip ${key}`, status, hits };
}

function heard(startedAt: number, count: number, ...words: string[]): SoundHit {
  return {
    sessionId: crypto.randomUUID(),
    startedAt,
    count,
    examples: words.map((word) => ({ word })),
  };
}

function conversationOf({ sessionId, startedAt }: Hit | SoundHit) {
  return { sessionId, startedAt };
}

describe("splitByPeriod", () => {
  test("splits into the last 7 days and the 7 before", () => {
    const items = [at(9, 23, 59), at(10, 0), at(16, 23, 59), at(17, 0), at(23)].map(
      (startedAt) => ({ startedAt }),
    );

    expect(splitByPeriod(items, 7, now)).toEqual({
      current: [{ startedAt: at(17, 0) }, { startedAt: at(23) }],
      previous: [{ startedAt: at(10, 0) }, { startedAt: at(16, 23, 59) }],
    });
  });

  test("all time keeps everything in the current window", () => {
    const items = [{ startedAt: at(1) }, { startedAt: at(23) }];

    expect(splitByPeriod(items, "all", now)).toEqual({ current: items, previous: null });
  });
});

test("practiceTotals for the current and previous window", () => {
  const conversations = [
    conversation(at(2), { speakingMs: 300_000 }),
    conversation(at(12), { speakingMs: 60_000 }),
    conversation(at(15), { speakingMs: 90_000 }),
    conversation(at(20), { speakingMs: 120_000 }),
    conversation(at(23), { speakingMs: null }),
  ];

  expect(practiceTotals(conversations, 7, now)).toEqual({
    conversations: { current: 2, previous: 2 },
    speakingMs: { current: 120_000, previous: 150_000 },
  });
});

describe("dayStreak", () => {
  test.each([
    ["counts back from yesterday while today is empty", [21, 22], 2],
    ["is 0 when the last conversation was two days ago", [20, 21], 0],
    ["stops at the first gap", [18, 19, 21, 22, 23], 3],
  ])("%s", (_name, dates, expected) => {
    expect(
      dayStreak(
        dates.map((date) => conversation(at(date))),
        now,
      ),
    ).toBe(expected);
  });

  test("several conversations in a day count once", () => {
    const conversations = [conversation(at(22, 9)), conversation(at(22, 20)), conversation(now)];

    expect(dayStreak(conversations, now)).toBe(2);
  });
});

describe("practiceCalendar", () => {
  test("12 weeks from Monday, ending today", () => {
    const weeks = practiceCalendar([], now);

    expect(weeks.map((week) => week.map(({ day }) => new Date(day).getDay()))).toEqual([
      ...Array.from({ length: 11 }, () => [1, 2, 3, 4, 5, 6, 0]),
      [1, 2, 3, 4, 5],
    ]);
    expect(weeks.at(0)?.at(0)?.day).toBe(new Date(2026, 7, 3).getTime());
    expect(weeks.at(-1)?.at(-1)?.day).toBe(at(23, 0));
  });

  test("Sunday closes a week and Monday opens a new one", () => {
    const sunday = practiceCalendar([], at(25));
    const monday = practiceCalendar([], at(26));

    expect(sunday).toHaveLength(12);
    expect(sunday.at(-1)?.map(({ day }) => day)).toEqual(
      [19, 20, 21, 22, 23, 24, 25].map((date) => at(date, 0)),
    );
    expect(monday.at(-1)?.map(({ day }) => day)).toEqual([at(26, 0)]);
  });

  test("counts conversations and speaking time per day", () => {
    const weeks = practiceCalendar(
      [
        conversation(new Date(2026, 7, 2, 12).getTime(), { speakingMs: 60_000 }),
        conversation(at(21, 9), { speakingMs: 60_000 }),
        conversation(at(21, 18), { speakingMs: 90_000 }),
        conversation(at(22), { speakingMs: null }),
      ],
      now,
    );

    expect(
      weeks.at(-1)?.map(({ conversations, speakingMs }) => [conversations, speakingMs]),
    ).toEqual([
      [0, 0],
      [0, 0],
      [2, 150_000],
      [1, 0],
      [0, 0],
    ]);
    expect(weeks.flat().reduce((total, day) => total + day.conversations, 0)).toBe(3);
  });
});

test("availableMetrics lists measured metrics in the usual order", () => {
  const conversations = [
    analyzed(at(20), { mtld: 52, wpm: 110 }),
    conversation(at(21)),
    analyzed(at(22), { fillers: 2.5 }),
  ];

  expect(availableMetrics(conversations)).toEqual(["wpm", "fillers", "mtld"]);
});

test("metricSeries gives points with a 3-point average", () => {
  const first = analyzed(at(18), { wpm: 100 });
  const second = analyzed(at(20), { wpm: 110 });
  const third = analyzed(at(22), { wpm: 120 });
  const fourth = analyzed(at(23), { wpm: 130 });
  const conversations = [
    first,
    conversation(at(19)),
    second,
    analyzed(at(21), { mlr: 5 }),
    third,
    fourth,
  ];

  expect(metricSeries(conversations, "wpm")).toEqual([
    { sessionId: first.id, startedAt: at(18), value: 100, average: 100 },
    { sessionId: second.id, startedAt: at(20), value: 110, average: 105 },
    { sessionId: third.id, startedAt: at(22), value: 120, average: 110 },
    { sessionId: fourth.id, startedAt: at(23), value: 130, average: 120 },
  ]);
});

test("metricMeans is null for an empty window", () => {
  const conversations = [1, 12, 16, 18, 23].map((date) => analyzed(at(date), { wpm: 10 * date }));
  const points = metricSeries(conversations, "wpm");

  expect(metricMeans(points, 7, now)).toEqual({ current: 205, previous: 140 });
  expect(metricMeans(points.slice(0, 3), 7, now)).toEqual({ current: null, previous: 140 });
});

describe("periodMistakes", () => {
  const went = { quote: "I goed home", correction: "I went home" };
  const saw = { quote: "I seen it", correction: "I saw it" };
  const bought = { quote: "I buyed bread", correction: "I bought bread" };
  const told = { quote: "She telled me", correction: "She told me" };

  test("counts mistakes in the period and in total", () => {
    const hits = [hit(at(5), 2), hit(at(18), 1), hit(at(22), 3)];
    const mistakes = periodMistakes(
      [pattern(1, "mastered", [hit(at(3), 1)]), pattern(2, "recurring", hits)],
      7,
      now,
    );

    expect(mistakes).toMatchObject([
      { id: 2, title: "Pattern 2", rule: "Rule 2", status: "recurring", inPeriod: 4, overall: 6 },
    ]);
  });

  test("newest three examples first, each with its conversation", () => {
    const tuesday = hit(at(20), 2, [went, saw]);
    const thursday = hit(at(22), 2, [bought, told]);
    const [mistake] = periodMistakes([pattern(1, "recurring", [tuesday, thursday])], 7, now);

    expect(mistake?.examples).toEqual([
      { ...conversationOf(thursday), ...told },
      { ...conversationOf(thursday), ...bought },
      { ...conversationOf(tuesday), ...saw },
    ]);
  });

  test("no examples from before the period", () => {
    const tuesday = hit(at(20), 1, [saw]);
    const earlier = hit(at(12), 2, [went, told]);
    const [mistake] = periodMistakes([pattern(1, "recurring", [earlier, tuesday])], 7, now);

    expect(mistake?.examples).toEqual([{ ...conversationOf(tuesday), ...saw }]);
  });

  test("orders by status, then by count", () => {
    const mistakes = periodMistakes(
      [
        pattern(1, "mastered", [hit(at(18), 5)]),
        pattern(2, "improving", [hit(at(19), 1)]),
        pattern(3, "new", [hit(at(20), 3)]),
        pattern(4, "recurring", [hit(at(21), 1)]),
        pattern(5, "recurring", [hit(at(22), 2)]),
        pattern(6, "new", [hit(at(23), 3)]),
      ],
      7,
      now,
    );

    expect(mistakes.map(({ id }) => id)).toEqual([5, 4, 3, 6, 2, 1]);
  });
});

test("periodSounds keeps the newest three examples", () => {
  const monday = heard(at(19), 1, "think");
  const tuesday = heard(at(20), 2, "three", "thing");
  const wednesday = heard(at(21), 1, "both");
  const thursday = heard(at(22), 3, "month", "think");
  const sounds = periodSounds(
    [
      mixUp("æ>ɛ", "mastered", [heard(at(3), 1, "bad")]),
      mixUp("θ>s", "recurring", [heard(at(5), 2, "thin"), monday, tuesday, wednesday, thursday]),
    ],
    7,
    now,
  );

  expect(sounds).toMatchObject([{ key: "θ>s", tip: "Tip θ>s", inPeriod: 7, overall: 9 }]);
  expect(sounds[0]?.examples).toEqual([
    { ...conversationOf(thursday), words: ["month", "think"] },
    { ...conversationOf(wednesday), words: ["both"] },
    { ...conversationOf(tuesday), words: ["three", "thing"] },
  ]);
});

describe("daylight saving time in Berlin", () => {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;

  beforeAll(() => {
    process.env.TZ = "Europe/Berlin";
  });

  afterAll(() => {
    process.env.TZ = zone;
  });

  test("the 7-day window starts at local midnight", () => {
    const lateEvening = { startedAt: new Date(2026, 2, 25, 23, 30).getTime() };
    const midnight = { startedAt: march(26, 0) };

    expect(splitByPeriod([lateEvening, midnight], 7, april(1))).toEqual({
      current: [midnight],
      previous: [lateEvening],
    });
  });

  test("calendar days and streaks run across the change", () => {
    const weeks = practiceCalendar([], april(1)).slice(-2);
    const conversations = [27, 28, 29, 30, 31].map((date) => conversation(march(date)));

    expect(weeks.map((week) => week.map(({ day }) => day))).toEqual([
      [23, 24, 25, 26, 27, 28, 29].map((date) => march(date, 0)),
      [march(30, 0), march(31, 0), april(1, 0)],
    ]);
    expect(dayStreak(conversations, april(1))).toBe(5);
  });
});
