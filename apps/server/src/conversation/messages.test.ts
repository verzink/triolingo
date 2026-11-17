import { describe, expect, test } from "bun:test";
import { defaultSettings } from "@triolingo/shared/settings";
import type { Turn } from "../db/schema";
import { toConversationMessages } from "./messages";
import type { ConversationMessage } from "./model";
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

function user(content: string): ConversationMessage {
  return { role: "user", content };
}

function assistant(content: string): ConversationMessage {
  return { role: "assistant", content };
}

describe("toConversationMessages", () => {
  test("starts with the opening instruction when the partner opens", () => {
    const turns = [partner("Hi! How's your day going?"), learner("Pretty good, thanks.")];

    expect(toConversationMessages(turns, settings)).toEqual([
      opening,
      assistant("Hi! How's your day going?"),
      user("Pretty good, thanks."),
    ]);
  });

  test("a wrap-up note waits for the partner's reply", () => {
    const turns = [learner("Bye."), wrapUp, learner("Wait, my train!"), partner("No problem!")];

    expect(toConversationMessages(turns, settings)).toEqual([
      user("Bye."),
      user("Wait, my train!"),
      wrapUpNote,
      assistant("No problem!"),
    ]);
  });
});
