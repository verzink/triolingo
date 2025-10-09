import type { Turn } from "@triolingo/shared/session";
import { longPauseMs } from "./fluency";
import type { TurnWords } from "./turns";
import type { Word } from "./words";

const lowConfidence = 0.55;
const secondMs = 1000;

export function verbatim(words: readonly Word[]): string {
  const parts: string[] = [];
  for (const [index, word] of words.entries()) {
    parts.push(
      word.confidence < lowConfidence && !word.filler ? `${word.display}(?)` : word.display,
    );
    const next = words.at(index + 1);
    if (next !== undefined && next.startMs - word.endMs >= longPauseMs) {
      parts.push(`…(${((next.startMs - word.endMs) / secondMs).toFixed(1)}s)`);
    }
  }
  return parts.join(" ");
}

export function dialogue(
  turns: readonly Pick<Turn, "speaker" | "text">[],
  turnWords: readonly TurnWords[],
  partnerName: string,
): string {
  const learnerTurns = turnWords.values();
  const lines: string[] = [];
  for (const turn of turns) {
    if (turn.speaker === "partner") {
      lines.push(`${partnerName} (partner): ${turn.text}`);
    } else if (turn.speaker === "learner") {
      const { value } = learnerTurns.next();
      if (value !== undefined) {
        const text =
          value.words.length > 0
            ? verbatim(value.words)
            : `${value.liveText} (live transcript, less exact)`;
        lines.push(`U${value.number}: ${text}`);
      }
    }
  }
  return lines.join("\n");
}
