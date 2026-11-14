import { describe, expect, test } from "bun:test";
import { type PhoneScore, margin } from "./align";
import { type ScoredWord, summarize } from "./assess";
import type { SpokenWord } from "./chunks";
import golden from "./golden.fixture.json";
import { judge } from "./judge";
import type { Phone } from "./phones";
import { soundKey } from "./sounds";
import { fixturePhones } from "./test-fixtures";
import { phoneSymbol } from "./vocab";

type Recording = (typeof golden.recordings)[number];

type ScoredPhone = { word: SpokenWord; phone: Phone; score: PhoneScore };

const minNativeCorrectPct = 96;
const minRecall = 0.8;

const natives = golden.recordings.filter(({ kind }) => kind === "native");
const imitations = golden.recordings.filter(({ kind }) => kind === "imitation");

function isScore(row: number[]): row is [number, number, number, number, number] {
  return row.length === 5;
}

function isLabel(label: (string | number)[]): label is [number, string, string] {
  const [word, expected, heard] = label;
  return (
    label.length === 3 &&
    typeof word === "number" &&
    typeof expected === "string" &&
    typeof heard === "string"
  );
}

function scoredWords({ words }: Recording): ScoredWord[] {
  return words.map(({ phones, scores, ...word }) => ({
    word: { ...word, phones: fixturePhones(phones) },
    scores: scores.filter(isScore).map(([start, end, expectedLp, rivalId, rivalLp]) => ({
      start,
      end,
      expectedLp,
      rivalId,
      rivalLp,
    })),
  }));
}

function scoredPhones({ word, scores }: ScoredWord): ScoredPhone[] {
  return scores.flatMap((score, index) => {
    const phone = word.phones[index];
    return phone === undefined ? [] : [{ word, phone, score }];
  });
}

function labeledPhones(recording: Recording): ScoredPhone[] {
  const words = scoredWords(recording);
  return recording.labels.filter(isLabel).map(([index, expected]) => {
    const scored = words.at(index);
    const found = (scored === undefined ? [] : scoredPhones(scored)).filter(
      ({ phone }) => phone.symbol === expected,
    );
    const [only, ...others] = found;
    if (only === undefined || others.length > 0) {
      throw new Error(`${recording.name}: word ${index} has ${found.length} phones ${expected}`);
    }
    return only;
  });
}

function isFlagged({ word, phone, score }: ScoredPhone): boolean {
  const heard = phoneSymbol(score.rivalId);
  return heard !== undefined && judge(word.text, phone, score, heard) === "sound";
}

function unlabeledSounds(recording: Recording): string[] {
  const labeled = labeledPhones(recording);
  return summarize(scoredWords(recording))
    .sounds.filter(
      ({ expected, examples }) =>
        !labeled.some(
          ({ word, phone }) =>
            phone.symbol === expected && examples.some(({ startMs }) => startMs === word.startMs),
        ),
    )
    .map(({ expected, heard }) => soundKey(expected, heard));
}

describe("golden set", () => {
  test("natives are at least 96% correct", () => {
    const { correctPct } = summarize(natives.flatMap(scoredWords));

    expect(correctPct).toBeGreaterThanOrEqual(minNativeCorrectPct);
  });

  test("natives report no sounds", () => {
    const reporting = natives.filter(
      (recording) => summarize(scoredWords(recording)).sounds.length > 0,
    );

    expect(reporting.map(({ name }) => name)).toEqual([]);
  });

  test("flags at least 80% of the misheard labels", () => {
    const misheard = golden.recordings
      .flatMap(labeledPhones)
      .filter(({ score }) => margin(score) < 0);

    expect(misheard.filter(isFlagged).length / misheard.length).toBeGreaterThanOrEqual(minRecall);
  });

  test("imitations report only labeled sounds", () => {
    const unlabeled = imitations.flatMap((recording) =>
      unlabeledSounds(recording).map((key) => `${recording.name} ${key}`),
    );

    expect(unlabeled).toEqual([]);
  });
});
