import { describe, expect, test } from "bun:test";
import { pronunciationResultSchema } from "@triolingo/shared/pronunciation";
import { type LogProbs, type PhoneScore, ctcAlign, scorePhones } from "./align";
import { assess } from "./assess";
import type { AudioRange, SpokenTurn } from "./chunks";
import { isWeakVowel, judge } from "./judge";
import reference from "./reference.fixture.json";
import { fixturePhone, fixturePhones } from "./test-fixtures";
import { blankId, phoneId, phoneSymbol, specialIds, vocabSize } from "./vocab";

type Case = (typeof reference.cases)[number];
type Turn = Case["turns"][number];
type Chunk = Case["chunks"][number];
type Score = Case["scores"][number];
type Judgment = Case["verdicts"][number];
type PlacedPhone = Pick<Score, "turn" | "word" | "symbol" | "stress">;

const trailingSilenceMs = 500;

// Verdicts that differ from the old app on purpose, see docs/adr/0003 and docs/adr/0004
const changedVerdicts = [
  { name: "full vowels in weak syllables", turn: 0, word: 1, phone: 3, verdict: "sound" },
  { name: "short i as ee", turn: 0, word: 5, phone: 2, verdict: "ok" },
] as const;

function isEntry(entry: number[]): entry is [number, number] {
  return entry.length === 2;
}

function recordedLogProbs(chunk: Chunk): LogProbs {
  const values = new Float32Array(chunk.frames * vocabSize).fill(reference.floor);
  chunk.rows.forEach((row, frame) => {
    for (const [id, value] of row.filter(isEntry)) {
      values[frame * vocabSize + id] = value;
    }
  });
  return { values, frames: chunk.frames, classes: vocabSize };
}

function phonesOf({ turns }: Case, { turn, firstWord, wordCount }: Chunk): PlacedPhone[] {
  const words = turns[turn]?.words.slice(firstWord, firstWord + wordCount) ?? [];
  return words.flatMap((word, index) =>
    fixturePhones(word.phones).map((phone) => ({ turn, word: firstWord + index, ...phone })),
  );
}

function alignChunk(fixtureCase: Case, chunk: Chunk) {
  const phones = phonesOf(fixtureCase, chunk);
  const tokens = phones.flatMap(({ symbol }) => phoneId(symbol) ?? []);
  const logProbs = recordedLogProbs(chunk);
  const spans = ctcAlign(logProbs, tokens, blankId) ?? [];
  return { phones, scores: scorePhones(logProbs, tokens, spans, specialIds) };
}

function phoneScoreOf({ start, end, expected, rival, rivalLp }: Score): PhoneScore {
  return { start, end, expectedLp: expected, rivalId: rival, rivalLp };
}

function judgeAgain({ turns, scores }: Case, { turn, word, phone: index }: Judgment): Judgment[] {
  const spoken = turns[turn]?.words[word];
  const phone = fixturePhone(spoken?.phones[index]);
  const score = scores.filter((entry) => entry.turn === turn && entry.word === word)[index];
  const heard = score === undefined ? undefined : phoneSymbol(score.rival);
  if (spoken === undefined || phone === undefined || score === undefined || heard === undefined) {
    return [];
  }
  const verdict = judge(spoken.text, phone, phoneScoreOf(score), heard);
  return [{ turn, word, phone: index, verdict }];
}

function spokenTurnOf({ words }: Turn): SpokenTurn {
  return {
    words: words.map(({ phones, ...word }) => ({ ...word, phones: fixturePhones(phones) })),
  };
}

function cleanPhonesOf({ turns, verdicts }: Case): string[] {
  const checked = verdicts.flatMap(({ turn, word, phone: index, verdict }) => {
    const spoken = turns[turn]?.words[word];
    const phone = fixturePhone(spoken?.phones[index]);
    const bySoundRules =
      spoken !== undefined &&
      phone !== undefined &&
      verdict !== null &&
      !isWeakVowel(spoken.text, phone);
    return bySoundRules ? [{ symbol: phone.symbol, verdict }] : [];
  });
  const mixedUp = new Set(
    checked.filter(({ verdict }) => verdict === "sound").map(({ symbol }) => symbol),
  );
  const symbols = new Set(checked.map(({ symbol }) => symbol));
  return [...symbols].filter((symbol) => !mixedUp.has(symbol));
}

function unreducedWordsOf({ verdicts }: Case): number {
  const unreduced = verdicts.filter(({ verdict }) => verdict === "unreduced");
  return new Set(unreduced.map(({ turn, word }) => `${turn}/${word}`)).size;
}

function correctPctOf({ verdicts }: Case): number {
  const checked = verdicts.filter(({ verdict }) => verdict === "ok" || verdict === "sound");
  const correct = checked.filter(({ verdict }) => verdict === "ok").length;
  return Math.round(((100 * correct) / checked.length) * 10) / 10;
}

function withChangedVerdicts(fixtureCase: Case): Case {
  const verdicts = fixtureCase.verdicts.map((judgment) => {
    const changed = changedVerdicts.find(
      ({ name, turn, word, phone }) =>
        name === fixtureCase.name &&
        turn === judgment.turn &&
        word === judgment.word &&
        phone === judgment.phone,
    );
    return changed === undefined ? judgment : { ...judgment, verdict: changed.verdict };
  });
  return { ...fixtureCase, verdicts };
}

describe.each(reference.cases)("$name", (fixtureCase) => {
  const expected = withChangedVerdicts(fixtureCase);

  test("aligns and scores like the reference", () => {
    const chunks = fixtureCase.chunks.map((chunk) => alignChunk(fixtureCase, chunk));

    expect(chunks.flatMap(({ phones }) => phones)).toEqual(
      fixtureCase.scores.map(({ turn, word, symbol, stress }) => ({ turn, word, symbol, stress })),
    );
    expect(chunks.flatMap(({ scores }) => scores)).toEqual(fixtureCase.scores.map(phoneScoreOf));
  });

  test("judges like the reference", () => {
    const verdicts = fixtureCase.verdicts.flatMap((judgment) => judgeAgain(fixtureCase, judgment));

    expect(verdicts).toEqual(expected.verdicts);
  });

  test("assesses like the reference", async () => {
    const turns = fixtureCase.turns.map(spokenTurnOf);
    const ends = turns.flatMap(({ words }) => words.map(({ endMs }) => endMs));
    const ranges: AudioRange[] = [];
    const logProbsOf = async (range: AudioRange) => {
      const chunk = fixtureCase.chunks[ranges.length];
      ranges.push(range);
      if (chunk === undefined) {
        throw new Error(`no reference chunk for ${range.startMs}..${range.endMs} ms`);
      }
      return recordedLogProbs(chunk);
    };

    const result = await assess(turns, Math.max(...ends) + trailingSilenceMs, logProbsOf);

    expect(ranges).toEqual(fixtureCase.chunks.map(({ startMs, endMs }) => ({ startMs, endMs })));
    expect(result).toEqual({
      ...fixtureCase.result,
      correctPct: correctPctOf(expected),
      cleanPhones: cleanPhonesOf(expected),
      unreducedWords: unreducedWordsOf(expected),
    });
    expect(pronunciationResultSchema.parse(result)).toEqual(result);
  });
});
