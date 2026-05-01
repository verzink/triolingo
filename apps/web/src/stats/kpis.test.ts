import type { Stats } from "@triolingo/shared/stats";
import { expect, test } from "vitest";
import { kpis } from "./kpis";
import { sampleStats, statsNow } from "./test-stats";

const { conversations } = sampleStats;

function finished(id: string, startedAt: Date, speakingMs: number): Stats["conversations"][number] {
  return {
    id,
    startedAt: startedAt.getTime(),
    topic: "",
    analysis: "done",
    speakingMs,
    metrics: null,
  };
}

test("sums up the last 30 days and compares them with the 30 days before", () => {
  expect(kpis(conversations, 30, statsNow)).toEqual([
    {
      label: "Conversations",
      value: 8,
      unit: null,
      change: { direction: "up", text: "Up from 4 in the previous 30 days" },
    },
    {
      label: "Minutes spoken",
      value: 30,
      unit: null,
      change: { direction: "up", text: "Up from 11 in the previous 30 days" },
    },
    { label: "Day streak", value: 3, unit: null, change: null },
    {
      label: "Average pace",
      value: 111,
      unit: "words/min",
      change: { direction: "up", text: "Up from 99 in the previous 30 days" },
    },
  ]);
});

test("compares the last 7 days with the week before", () => {
  expect(kpis(conversations, 7, statsNow)).toMatchObject([
    { value: 3, change: { direction: "same", text: "Same as the previous 7 days" } },
    { value: 12, change: { direction: "up", text: "Up from 10 in the previous 7 days" } },
    { value: 3, change: null },
    { value: 119, change: { direction: "up", text: "Up from 110 in the previous 7 days" } },
  ]);
});

test("has nothing to compare with over all time", () => {
  expect(kpis(conversations, "all", statsNow)).toMatchObject([
    { value: 14, change: null },
    { value: 47, change: null },
    { value: 3, change: null },
    { value: 104, change: null },
  ]);
});

test("a quiet week goes down, ends the streak and leaves the pace unmeasured", () => {
  const weekLater = new Date(2026, 9, 30, 12).getTime();

  expect(kpis(conversations, 7, weekLater)).toMatchObject([
    { value: 0, change: { direction: "down", text: "Down from 3 in the previous 7 days" } },
    { value: 0, change: { direction: "down", text: "Down from 12 in the previous 7 days" } },
    { value: 0, change: null },
    { value: null, change: null },
  ]);
});

test("compares the minutes as they are shown", () => {
  const twoTalks = [
    finished("00000000-0000-4000-8000-000000000101", new Date(2026, 9, 15, 18, 30), 636_000),
    finished("00000000-0000-4000-8000-000000000102", new Date(2026, 9, 23, 9, 30), 684_000),
  ];

  expect(kpis(twoTalks, 7, statsNow)).toContainEqual({
    label: "Minutes spoken",
    value: 11,
    unit: null,
    change: { direction: "same", text: "Same as the previous 7 days" },
  });
});
