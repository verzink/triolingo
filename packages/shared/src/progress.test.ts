import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { dayStreak, practiceCalendar, practiceTotals, splitByPeriod } from "./progress";
import type { Stats } from "./stats";

type Conversation = Stats["conversations"][number];

const at = (date: number, hour = 12, minute = 0) => new Date(2026, 9, date, hour, minute).getTime();

const march = (date: number, hour = 12, minute = 0) =>
  new Date(2026, 2, date, hour, minute).getTime();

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

function conversationsOn(...dates: number[]): Conversation[] {
  return dates.map((date) => conversation(at(date)));
}

describe("splitByPeriod", () => {
  test("splits 7 days into today with the 6 days before it and the 7 days before those", () => {
    const items = [at(9, 23, 59), at(10, 0), at(16, 23, 59), at(17, 0), at(23)].map(
      (startedAt) => ({ startedAt }),
    );

    expect(splitByPeriod(items, 7, now)).toEqual({
      current: [{ startedAt: at(17, 0) }, { startedAt: at(23) }],
      previous: [{ startedAt: at(10, 0) }, { startedAt: at(16, 23, 59) }],
    });
  });

  test("puts everything in the current window for all time", () => {
    const items = [{ startedAt: at(1) }, { startedAt: at(23) }];

    expect(splitByPeriod(items, "all", now)).toEqual({ current: items, previous: null });
  });
});

describe("practiceTotals", () => {
  const conversations = [
    conversation(at(2), { speakingMs: 300_000 }),
    conversation(at(12), { speakingMs: 60_000 }),
    conversation(at(15), { speakingMs: 90_000 }),
    conversation(at(20), { speakingMs: 120_000 }),
    conversation(at(23), { speakingMs: null }),
  ];

  test("counts the conversations and sums their speaking time in each window", () => {
    expect(practiceTotals(conversations, 7, now)).toEqual({
      conversations: { current: 2, previous: 2 },
      speakingMs: { current: 120_000, previous: 150_000 },
    });
  });

  test("has no previous window for all time", () => {
    expect(practiceTotals(conversations, "all", now)).toEqual({
      conversations: { current: 5, previous: null },
      speakingMs: { current: 570_000, previous: null },
    });
  });
});

describe("dayStreak", () => {
  test("counts today and the days in a row before it", () => {
    expect(dayStreak(conversationsOn(21, 22, 23), now)).toBe(3);
  });

  test("counts from yesterday while there is no conversation today yet", () => {
    expect(dayStreak(conversationsOn(21, 22), now)).toBe(2);
  });

  test("is 0 when the latest conversation was two days ago", () => {
    expect(dayStreak(conversationsOn(20, 21), now)).toBe(0);
  });

  test("counts a day with several conversations once", () => {
    const conversations = [conversation(at(22, 9)), conversation(at(22, 20)), conversation(now)];

    expect(dayStreak(conversations, now)).toBe(2);
  });

  test("stops at the first day without a conversation", () => {
    expect(dayStreak(conversationsOn(18, 19, 21, 22, 23), now)).toBe(3);
  });
});

describe("practiceCalendar", () => {
  test("shows 12 weeks from Monday to Sunday, from Monday 3 August to today", () => {
    const weeks = practiceCalendar([], now);

    expect(weeks.map((week) => week.map(({ day }) => new Date(day).getDay()))).toEqual([
      ...Array.from({ length: 11 }, () => [1, 2, 3, 4, 5, 6, 0]),
      [1, 2, 3, 4, 5],
    ]);
    expect(weeks.at(0)?.at(0)?.day).toBe(new Date(2026, 7, 3).getTime());
    expect(weeks.at(-1)?.at(-1)?.day).toBe(at(23, 0));
  });

  test("counts the conversations and sums the speaking time of each day", () => {
    const weeks = practiceCalendar(
      [
        conversation(new Date(2026, 7, 2, 12).getTime(), { speakingMs: 60_000 }),
        conversation(at(21, 9), { speakingMs: 60_000 }),
        conversation(at(21, 18), { speakingMs: 90_000 }),
        conversation(at(22), { speakingMs: null }),
      ],
      now,
    );

    expect(weeks.at(-1)).toEqual([
      { day: at(19, 0), conversations: 0, speakingMs: 0 },
      { day: at(20, 0), conversations: 0, speakingMs: 0 },
      { day: at(21, 0), conversations: 2, speakingMs: 150_000 },
      { day: at(22, 0), conversations: 1, speakingMs: 0 },
      { day: at(23, 0), conversations: 0, speakingMs: 0 },
    ]);
    expect(weeks.flat().reduce((total, day) => total + day.conversations, 0)).toBe(3);
  });
});

describe("across the switch to summer time in Berlin", () => {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;

  beforeAll(() => {
    process.env.TZ = "Europe/Berlin";
  });

  afterAll(() => {
    process.env.TZ = zone;
  });

  test("starts the 7-day window at local midnight", () => {
    const lateEvening = { startedAt: march(25, 23, 30) };
    const midnight = { startedAt: march(26, 0) };

    expect(splitByPeriod([lateEvening, midnight], 7, april(1))).toEqual({
      current: [midnight],
      previous: [lateEvening],
    });
  });

  test("keeps the calendar days at local midnight though 29 March has 23 hours", () => {
    const weeks = practiceCalendar([], april(1)).slice(-2);

    expect(weeks.map((week) => week.map(({ day }) => day))).toEqual([
      [23, 24, 25, 26, 27, 28, 29].map((date) => march(date, 0)),
      [march(30, 0), march(31, 0), april(1, 0)],
    ]);
  });

  test("runs a streak across 29 March", () => {
    const conversations = [27, 28, 29, 30, 31].map((date) => conversation(march(date)));

    expect(dayStreak(conversations, april(1))).toBe(5);
  });
});
