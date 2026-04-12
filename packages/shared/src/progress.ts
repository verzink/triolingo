import type { Stats } from "./stats";

export const periods = [7, 30, 90, "all"] as const;

export type Period = (typeof periods)[number];

type Conversation = Stats["conversations"][number];

type Windows<T> = { current: T[]; previous: T[] | null };

type Total = { current: number; previous: number | null };

type CalendarDay = { day: number; conversations: number; speakingMs: number };

const calendarWeeks = 12;

const daysPerWeek = 7;

const monday = 1;

function dayStart(time: number, daysBefore: number): number {
  const date = new Date(time);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() - daysBefore).getTime();
}

function sum(values: readonly number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

function speakingTime(conversations: readonly Conversation[]): number {
  return sum(conversations.map(({ speakingMs }) => speakingMs ?? 0));
}

function perWindow<T, R>({ current, previous }: Windows<T>, measure: (items: T[]) => R) {
  return { current: measure(current), previous: previous === null ? null : measure(previous) };
}

export function splitByPeriod<T extends { startedAt: number }>(
  items: readonly T[],
  period: Period,
  now: number,
): Windows<T> {
  if (period === "all") {
    return { current: [...items], previous: null };
  }
  const currentStart = dayStart(now, period - 1);
  const previousStart = dayStart(now, period * 2 - 1);
  return {
    current: items.filter(({ startedAt }) => startedAt >= currentStart),
    previous: items.filter(
      ({ startedAt }) => startedAt >= previousStart && startedAt < currentStart,
    ),
  };
}

export function practiceTotals(
  conversations: Stats["conversations"],
  period: Period,
  now: number,
): { conversations: Total; speakingMs: Total } {
  const windows = splitByPeriod(conversations, period, now);
  return {
    conversations: perWindow(windows, (window) => window.length),
    speakingMs: perWindow(windows, speakingTime),
  };
}

export function dayStreak(conversations: Stats["conversations"], now: number): number {
  const days = new Set(conversations.map(({ startedAt }) => dayStart(startedAt, 0)));
  const countFrom = days.has(dayStart(now, 0)) ? 0 : 1;
  let streak = 0;
  while (days.has(dayStart(now, countFrom + streak))) {
    streak += 1;
  }
  return streak;
}

export function practiceCalendar(
  conversations: Stats["conversations"],
  now: number,
): CalendarDay[][] {
  const byDay = Map.groupBy(conversations, ({ startedAt }) => dayStart(startedAt, 0));
  const daysSinceMonday = (new Date(now).getDay() - monday + daysPerWeek) % daysPerWeek;
  const shownDays = (calendarWeeks - 1) * daysPerWeek + daysSinceMonday + 1;
  const days = Array.from({ length: shownDays }, (_, daysBefore) => {
    const day = dayStart(now, daysBefore);
    const onDay = byDay.get(day) ?? [];
    return { day, conversations: onDay.length, speakingMs: speakingTime(onDay) };
  }).toReversed();
  return Array.from({ length: calendarWeeks }, (_, week) =>
    days.slice(week * daysPerWeek, (week + 1) * daysPerWeek),
  );
}
