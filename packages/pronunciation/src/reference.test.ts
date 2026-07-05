import { expect, test } from "bun:test";
import { type LogProbs, ctcAlign, scorePhones } from "./align";
import reference from "./reference.fixture.json";
import { blankId, phoneId, specialIds, vocabSize } from "./vocab";

type Case = (typeof reference.cases)[number];
type Chunk = Case["chunks"][number];

function isEntry(entry: number[]): entry is [number, number] {
  return entry.length === 2;
}

function isPhone(pair: (string | number)[]): pair is [string, number] {
  return pair.length === 2 && typeof pair[0] === "string" && typeof pair[1] === "number";
}

function logProbsOf(chunk: Chunk): LogProbs {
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
  const logProbs = logProbsOf(chunk);
  const spans = ctcAlign(logProbs, tokens, blankId) ?? [];
  return { phones, scores: scorePhones(logProbs, tokens, spans, specialIds) };
}

test.each(reference.cases)("$name: phones align and score as in the reference", (fixtureCase) => {
  const chunks = fixtureCase.chunks.map((chunk) => alignChunk(fixtureCase, chunk));

  expect(chunks.flatMap(({ phones }) => phones)).toEqual(
    fixtureCase.scores.map(({ turn, word, symbol, stress }) => ({ turn, word, symbol, stress })),
  );
  expect(chunks.flatMap(({ scores }) => scores)).toEqual(
    fixtureCase.scores.map(({ start, end, expected, rival, rivalLp }) => ({
      start,
      end,
      expectedLp: expected,
      rivalId: rival,
      rivalLp,
    })),
  );
});
