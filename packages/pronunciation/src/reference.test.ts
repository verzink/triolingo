import { expect, test } from "bun:test";
import { pronunciationResultSchema } from "@triolingo/shared/pronunciation";
import { type LogProbs, type PhoneScore, ctcAlign, scorePhones } from "./align";
import { assess } from "./assess";
import type { AudioRange, SpokenTurn } from "./chunks";
import { isWeakVowel, judge } from "./judge";
import type { Stress } from "./phones";
import reference from "./reference.fixture.json";
import { blankId, phoneId, phoneSymbol, specialIds, vocabSize } from "./vocab";

type Case = (typeof reference.cases)[number];
type Turn = Case["turns"][number];
type Chunk = Case["chunks"][number];
type Score = Case["scores"][number];
type Judgement = Case["verdicts"][number];

const trailingSilenceMs = 500;

const movedOnPurpose = [
  { name: "full vowels in weak syllables", turn: 0, word: 1, phone: 3, verdict: "sound" },
  { name: "short i as ee", turn: 0, word: 5, phone: 2, verdict: "ok" },
] as const;

function isEntry(entry: number[]): entry is [number, number] {
  return entry.length === 2;
}

function isPhone(pair: (string | number)[]): pair is [string, number] {
  return pair.length === 2 && typeof pair[0] === "string" && typeof pair[1] === "number";
}

function isStress(stress: number): stress is Stress {
  return stress === 0 || stress === 1 || stress === 2;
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

function phonesOf({ turns }: Case, { turn, firstWord, wordCount }: Chunk) {
  const words = turns[turn]?.words.slice(firstWord, firstWord + wordCount) ?? [];
  return words.flatMap((word, index) =>
    word.phones
      .filter(isPhone)
      .map(([symbol, stress]) => ({ turn, word: firstWord + index, symbol, stress })),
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

function judgeAgain({ turns, scores }: Case, { turn, word, phone }: Judgement): Judgement[] {
  const spoken = turns[turn]?.words[word];
  const pair = spoken?.phones[phone];
  const score = scores.filter((entry) => entry.turn === turn && entry.word === word)[phone];
  if (spoken === undefined || pair === undefined || !isPhone(pair) || score === undefined) {
    return [];
  }
  const [symbol, stress] = pair;
  const heard = phoneSymbol(score.rival);
  if (!isStress(stress) || heard === undefined) {
    return [];
  }
  const verdict = judge(spoken.text, { symbol, stress }, phoneScoreOf(score), heard);
  return [{ turn, word, phone, verdict }];
}

function spokenTurnOf({ words }: Turn): SpokenTurn {
  return {
    words: words.map(({ phones, ...word }) => ({
      ...word,
      phones: phones
        .filter(isPhone)
        .flatMap(([symbol, stress]) => (isStress(stress) ? [{ symbol, stress }] : [])),
    })),
  };
}

function cleanPhonesOf({ turns, verdicts }: Case): string[] {
  const checked = verdicts.flatMap(({ turn, word, phone, verdict }) => {
    const spoken = turns[turn]?.words[word];
    const pair = spoken?.phones[phone];
    if (spoken === undefined || pair === undefined || !isPhone(pair)) {
      return [];
    }
    const [symbol, stress] = pair;
    const bySoundRules =
      verdict !== null && isStress(stress) && !isWeakVowel(spoken.text, { symbol, stress });
    return bySoundRules ? [{ symbol, verdict }] : [];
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

function withMovedVerdicts(fixtureCase: Case): Case {
  const verdicts = fixtureCase.verdicts.map((judgement) => {
    const moved = movedOnPurpose.find(
      ({ name, turn, word, phone }) =>
        name === fixtureCase.name &&
        turn === judgement.turn &&
        word === judgement.word &&
        phone === judgement.phone,
    );
    return moved === undefined ? judgement : { ...judgement, verdict: moved.verdict };
  });
  return { ...fixtureCase, verdicts };
}

const revisedCases = reference.cases.map(withMovedVerdicts);

test.each(reference.cases)("$name: phones align and score as in the reference", (fixtureCase) => {
  const chunks = fixtureCase.chunks.map((chunk) => alignChunk(fixtureCase, chunk));

  expect(chunks.flatMap(({ phones }) => phones)).toEqual(
    fixtureCase.scores.map(({ turn, word, symbol, stress }) => ({ turn, word, symbol, stress })),
  );
  expect(chunks.flatMap(({ scores }) => scores)).toEqual(fixtureCase.scores.map(phoneScoreOf));
});

test.each(revisedCases)(
  "$name: phones are judged as in the reference, apart from the verdicts moved on purpose",
  (fixtureCase) => {
    const verdicts = fixtureCase.verdicts.flatMap((judgement) =>
      judgeAgain(fixtureCase, judgement),
    );

    expect(verdicts).toEqual(fixtureCase.verdicts);
  },
);

test.each(revisedCases)(
  "$name: turns are assessed as in the reference, apart from the verdicts moved on purpose",
  async (fixtureCase) => {
    const turns = fixtureCase.turns.map(spokenTurnOf);
    const ends = turns.flatMap(({ words }) => words.map(({ endMs }) => endMs));
    const ranges: AudioRange[] = [];
    const logProbsOf = async (range: AudioRange) => {
      const chunk = fixtureCase.chunks[ranges.length];
      ranges.push(range);
      if (chunk === undefined) {
        throw new Error(`the reference has no chunk at ${range.startMs}..${range.endMs} ms`);
      }
      return recordedLogProbs(chunk);
    };

    const result = await assess(turns, Math.max(...ends) + trailingSilenceMs, logProbsOf);

    expect(ranges).toEqual(fixtureCase.chunks.map(({ startMs, endMs }) => ({ startMs, endMs })));
    expect(result).toEqual({
      ...fixtureCase.result,
      correctPct: correctPctOf(fixtureCase),
      cleanPhones: cleanPhonesOf(fixtureCase),
      unreducedWords: unreducedWordsOf(fixtureCase),
    });
    expect(pronunciationResultSchema.parse(result)).toEqual(result);
  },
);
