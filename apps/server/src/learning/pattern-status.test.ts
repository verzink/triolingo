import { describe, expect, test } from "bun:test";
import type { PatternStatus } from "@triolingo/shared/patterns";
import { patternStatus } from "./pattern-status";

type Conversation = "mistake" | "correct" | "both" | "neither";

function statusAfter(conversations: Conversation[]): PatternStatus {
  const timesOf = (...kinds: Conversation[]) =>
    conversations.flatMap((kind, time) => (kinds.includes(kind) ? [time] : []));
  return patternStatus({
    mistakeTimes: timesOf("mistake", "both"),
    correctUseTimes: timesOf("correct", "both"),
    analyzedTimes: conversations.map((_, time) => time),
  });
}

describe("patternStatus", () => {
  test.each<[string, Conversation[], PatternStatus]>([
    ["one mistake", ["mistake"], "new"],
    ["mistakes in two conversations", ["mistake", "mistake"], "recurring"],
    ["a correct use after the mistake", ["mistake", "correct"], "improving"],
    ["a correct use before the latest mistake", ["mistake", "correct", "mistake"], "recurring"],
    ["a correct use in the mistake's own conversation", ["mistake", "both"], "recurring"],
    [
      "2 correct uses and 3 conversations after the mistake",
      ["mistake", "correct", "correct", "neither"],
      "mastered",
    ],
    [
      "2 correct uses but only 2 conversations after",
      ["mistake", "correct", "correct"],
      "improving",
    ],
    [
      "1 correct use and 3 conversations after",
      ["mistake", "correct", "neither", "neither"],
      "improving",
    ],
    [
      "a new mistake after mastery",
      ["mistake", "correct", "correct", "neither", "mistake"],
      "recurring",
    ],
  ])("%s: %s", (_, conversations, status) => {
    expect(statusAfter(conversations)).toBe(status);
  });
});
