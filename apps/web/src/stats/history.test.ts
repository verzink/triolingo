import { expect, test } from "vitest";
import { conversationTime, conversationTopic, feedbackNote } from "./history";

const eightyCharacters =
  "Talking about the weekend with a friend who has just moved to a new flat in town";

test.each([
  ["", "Free conversation"],
  ["Planning a weekend in Lisbon", "Planning a weekend in Lisbon"],
  ["Ordering at a café\nAsk about the cakes too", "Ordering at a café"],
  [eightyCharacters, eightyCharacters],
  [`${eightyCharacters} center`, `${eightyCharacters}…`],
  [
    `${eightyCharacters}s`,
    "Talking about the weekend with a friend who has just moved to a new flat in…",
  ],
  ["x".repeat(90), `${"x".repeat(80)}…`],
])("the topic %j reads as %j", (topic, line) => {
  expect(conversationTopic(topic)).toBe(line);
});

test.each([
  ["queued", "Feedback on its way"],
  ["transcribing", "Feedback on its way"],
  ["reviewing", "Feedback on its way"],
  ["failed", "Feedback failed"],
  [null, "No feedback"],
  ["done", null],
] as const)("a conversation with the analysis %j notes %j", (analysis, note) => {
  expect(feedbackNote(analysis)).toBe(note);
});

test("names a conversation by its weekday, date and start time", () => {
  expect(conversationTime(new Date(2026, 9, 23, 9, 30).getTime())).toBe("Fri 23 Oct, 09:30");
});
