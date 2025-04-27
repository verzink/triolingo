import type { Turn } from "@triolingo/shared/session";
import type { Settings } from "@triolingo/shared/settings";
import type { ConversationMessage } from "./claude";
import { openingInstruction } from "./prompt";

type ConversationTurn = Pick<Turn, "speaker" | "text">;

function partnerOpens(turns: ConversationTurn[]): boolean {
  return turns.find((turn) => turn.speaker !== "system")?.speaker !== "learner";
}

export function toClaudeMessages(
  turns: ConversationTurn[],
  settings: Settings,
): ConversationMessage[] {
  const messages: ConversationMessage[] = partnerOpens(turns)
    ? [{ role: "user", content: openingInstruction(settings) }]
    : [];
  let pendingNotes: ConversationMessage[] = [];
  for (const { speaker, text } of turns) {
    if (speaker === "learner") {
      messages.push({ role: "user", content: text });
    } else if (speaker === "system") {
      pendingNotes.push({ role: "system", content: text });
    } else {
      messages.push(...pendingNotes, { role: "assistant", content: text });
      pendingNotes = [];
    }
  }
  return [...messages, ...pendingNotes];
}
