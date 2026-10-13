import { expect, test } from "bun:test";
import { type PhoneScore, margin } from "./align";
import { type ScoredWord, summarize } from "./assess";
import type { SpokenWord } from "./chunks";
import golden from "./golden.fixture.json";
import { judge } from "./judge";
import type { Phone, Stress } from "./phones";
import { soundKey } from "./sounds";
import { phoneSymbol } from "./vocab";

type Recording = (typeof golden.recordings)[number];

type ScoredPhone = { word: SpokenWord; phone: Phone; score: PhoneScore };

const minNativeCorrectPct = 96;
const minRecall = 0.8;

const natives = golden.recordings.filter(({ kind }) => kind === "native");

function isPhone(pair: (string | number)[]): pair is [string, number] {
  return pair.length === 2 && typeof pair[0] === "string" && typeof pair[1] === "number";
}

function isStress(stress: number): stress is Stress {
  return stress === 0 || stress === 1 || stress === 2;
}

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
    word: {
      ...word,
      phones: phones
        .filter(isPhone)
        .flatMap(([symbol, stress]) => (isStress(stress) ? [{ symbol, stress }] : [])),
    },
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

function labelledPhones(recording: Recording): ScoredPhone[] {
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

function unlabelledSounds(recording: Recording): string[] {
  const labelled = labelledPhones(recording);
  return summarize(scoredWords(recording))
    .sounds.filter(
      ({ expected, examples }) =>
        !labelled.some(
          ({ word, phone }) =>
            phone.symbol === expected && examples.some(({ startMs }) => startMs === word.startMs),
        ),
    )
    .map(({ expected, heard }) => soundKey(expected, heard));
}

test("native speech comes out at least 96% correct", () => {
  const { correctPct } = summarize(natives.flatMap(scoredWords));

  expect(correctPct).toBeGreaterThanOrEqual(minNativeCorrectPct);
});

test("no native recording reports a sound", () => {
  const reporting = natives.filter(
    (recording) => summarize(scoredWords(recording)).sounds.length > 0,
  );

  expect(reporting.map(({ name }) => name)).toEqual([]);
});

test("at least 80% of the labelled substitutions the audio carries are flagged", () => {
  const carried = golden.recordings
    .flatMap(labelledPhones)
    .filter(({ score }) => margin(score) < 0);

  expect(carried.filter(isFlagged).length / carried.length).toBeGreaterThanOrEqual(minRecall);
});

test("no unlabelled sound is reported in two or more recordings", () => {
  const recordingsBySound = new Map<string, string[]>();
  for (const recording of golden.recordings) {
    for (const key of unlabelledSounds(recording)) {
      recordingsBySound.set(key, [...(recordingsBySound.get(key) ?? []), recording.name]);
    }
  }

  expect([...recordingsBySound].filter(([, names]) => names.length > 1)).toEqual([]);
});
