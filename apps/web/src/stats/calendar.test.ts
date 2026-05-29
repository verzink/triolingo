import { type CalendarDay, practiceCalendar } from "@triolingo/shared/progress";
import type { Stats } from "@triolingo/shared/stats";
import { expect, test } from "vitest";
import { calendarStep, calendarSummary, monthLabel, practiceDay } from "./calendar";
import { sampleStats, statsNow } from "./test-stats";

const friday = new Date(2026, 9, 23).getTime();

function weekFrom(monday: Date): CalendarDay[] {
  return [{ day: monday.getTime(), conversations: 0, speakingMs: 0 }];
}

function summary(conversations: Stats["conversations"]): string {
  return calendarSummary(practiceCalendar(conversations, statsNow));
}

test.each([
  [0, 0, 0],
  [1, 0, 1],
  [1, 179_999, 1],
  [1, 180_000, 2],
  [1, 359_999, 2],
  [1, 360_000, 3],
  [1, 599_999, 3],
  [1, 600_000, 4],
])("%i conversations with %i ms of speaking are step %i", (conversations, speakingMs, step) => {
  expect(calendarStep({ day: friday, conversations, speakingMs })).toBe(step);
});

test.each([
  [2, 843_000, ["2 conversations", "14 min 3 s of speaking"]],
  [1, 0, ["1 conversation"]],
  [0, 0, ["no practice"]],
])("%i conversations with %i ms of speaking read as %j", (conversations, speakingMs, details) => {
  expect(practiceDay({ day: friday, conversations, speakingMs })).toEqual({
    date: "Friday 23 October",
    details,
  });
});

test("labels a week with its month when it starts in the month's first seven days", () => {
  expect(monthLabel(weekFrom(new Date(2026, 7, 3)))).toBe("Aug");
  expect(monthLabel(weekFrom(new Date(2026, 7, 10)))).toBeNull();
  expect(monthLabel(weekFrom(new Date(2026, 7, 31)))).toBeNull();
  expect(monthLabel(weekFrom(new Date(2026, 8, 7)))).toBe("Sept");
});

test("counts the days with practice in the last 12 weeks", () => {
  const twoToday = sampleStats.conversations
    .slice(0, 2)
    .map((conversation) => ({ ...conversation, startedAt: statsNow }));

  expect(summary(sampleStats.conversations)).toBe("14 practice days in the last 12 weeks");
  expect(summary(twoToday)).toBe("1 practice day in the last 12 weeks");
  expect(summary([])).toBe("No practice in the last 12 weeks");
});
