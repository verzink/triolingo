import { expect, test } from "bun:test";
import type { Turn } from "@triolingo/shared/session";
import { defaultSettings } from "@triolingo/shared/settings";
import type { ConversationMessage } from "./claude";
import { toClaudeMessages } from "./messages";
import { openingInstruction, wrapUpInstruction } from "./prompt";

type ConversationTurn = Pick<Turn, "speaker" | "text">;

const settings = { ...defaultSettings, partnerName: "Marta" };

const opening: ConversationMessage = { role: "user", content: openingInstruction(settings) };
const wrapUpNote: ConversationMessage = { role: "system", content: wrapUpInstruction };
const wrapUp: ConversationTurn = { speaker: "system", text: wrapUpInstruction };

function learner(text: string): ConversationTurn {
  return { speaker: "learner", text };
}

function partner(text: string): ConversationTurn {
  return { speaker: "partner", text };
}

test("learner turns become user messages and partner turns the model's own messages", () => {
  const turns = [
    learner("Hi, I'm Sam."),
    partner("Nice to meet you, Sam! What do you do?"),
    learner("I'm a nurse."),
  ];

  expect(toClaudeMessages(turns, settings)).toEqual([
    { role: "user", content: "Hi, I'm Sam." },
    { role: "assistant", content: "Nice to meet you, Sam! What do you do?" },
    { role: "user", content: "I'm a nurse." },
  ]);
});

test("a conversation the partner opens starts with the opening instruction", () => {
  const turns = [partner("Hi! How's your day going?"), learner("Pretty good, thanks.")];

  expect(toClaudeMessages([], settings)).toEqual([opening]);
  expect(toClaudeMessages(turns, settings)).toEqual([
    opening,
    { role: "assistant", content: "Hi! How's your day going?" },
    { role: "user", content: "Pretty good, thanks." },
  ]);
});

test("a wrap-up note after the learner's turn comes last or right before the partner's reply", () => {
  const turns = [learner("I have to go soon."), wrapUp];

  expect(toClaudeMessages(turns, settings)).toEqual([
    { role: "user", content: "I have to go soon." },
    wrapUpNote,
  ]);
  expect(toClaudeMessages([...turns, partner("Okay, talk soon!")], settings)).toEqual([
    { role: "user", content: "I have to go soon." },
    wrapUpNote,
    { role: "assistant", content: "Okay, talk soon!" },
  ]);
});

test("a wrap-up note waits for the partner's reply when the learner speaks again first", () => {
  const turns = [learner("I have to go soon."), wrapUp, learner("Sorry, my train is here.")];

  expect(toClaudeMessages(turns, settings)).toEqual([
    { role: "user", content: "I have to go soon." },
    { role: "user", content: "Sorry, my train is here." },
    wrapUpNote,
  ]);
  expect(toClaudeMessages([...turns, partner("No problem, bye!")], settings)).toEqual([
    { role: "user", content: "I have to go soon." },
    { role: "user", content: "Sorry, my train is here." },
    wrapUpNote,
    { role: "assistant", content: "No problem, bye!" },
  ]);
});

test("a wrap-up note before the partner's opening follows the opening instruction", () => {
  const turns = [wrapUp, partner("Hi! Tell me one good thing about your day.")];

  expect(toClaudeMessages([wrapUp], settings)).toEqual([opening, wrapUpNote]);
  expect(toClaudeMessages(turns, settings)).toEqual([
    opening,
    wrapUpNote,
    { role: "assistant", content: "Hi! Tell me one good thing about your day." },
  ]);
});
