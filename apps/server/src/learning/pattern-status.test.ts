import { expect, test } from "bun:test";
import type { PatternStatus } from "@triolingo/shared/patterns";
import { patternStatus } from "./pattern-status";

type Conversation = "mistake" | "correct" | "both" | "neither";

function statusAfter(...conversations: Conversation[]): PatternStatus {
  const timesOf = (...kinds: Conversation[]) =>
    conversations.flatMap((kind, time) => (kinds.includes(kind) ? [time] : []));
  return patternStatus({
    mistakeTimes: timesOf("mistake", "both"),
    correctUseTimes: timesOf("correct", "both"),
    analyzedTimes: conversations.map((_, time) => time),
  });
}

test("one mistake makes a pattern new, and mistakes in two conversations make it recurring", () => {
  expect(statusAfter("mistake")).toBe("new");
  expect(statusAfter("mistake", "mistake")).toBe("recurring");
});

test("a correct use after the latest mistake makes a pattern improving, a recurring one too", () => {
  expect(statusAfter("mistake", "correct")).toBe("improving");
  expect(statusAfter("mistake", "mistake", "correct")).toBe("improving");
});

test("a correct use before the latest mistake or in the same conversation doesn't count", () => {
  expect(statusAfter("mistake", "correct", "mistake")).toBe("recurring");
  expect(statusAfter("mistake", "both")).toBe("recurring");
});

test("two conversations with a correct use and three analyzed ones after the latest mistake make a pattern mastered", () => {
  expect(statusAfter("mistake", "correct", "correct", "neither")).toBe("mastered");
  expect(statusAfter("mistake", "correct", "correct")).toBe("improving");
  expect(statusAfter("mistake", "correct", "neither", "neither")).toBe("improving");
});

test("a new mistake after mastery makes a pattern recurring again", () => {
  expect(statusAfter("mistake", "correct", "correct", "neither", "mistake")).toBe("recurring");
});
