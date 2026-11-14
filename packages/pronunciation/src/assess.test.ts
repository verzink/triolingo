import { describe, expect, test } from "bun:test";
import type { LogProbs } from "./align";
import { type ScoredWord, assess, stressedSpelling, summarize } from "./assess";
import type { SpokenWord } from "./chunks";
import type { Phone, Stress } from "./phones";
import { blankId, phoneId, vocabSize } from "./vocab";

type Options = { margin?: number; confidence?: number; filler?: boolean; stress?: Stress };

const rivalLp = Math.log(0.9);

function spoken(text: string, startMs: number, phones: readonly Phone[]): SpokenWord {
  return {
    text,
    display: text,
    startMs,
    endMs: startMs + 400,
    confidence: 0.95,
    filler: false,
    phones,
  };
}

function peaksAt(symbols: readonly string[]): LogProbs {
  const values = new Float32Array(symbols.length * vocabSize).fill(Math.log(0.001));
  symbols.forEach((symbol, frame) => {
    values[frame * vocabSize + (phoneId(symbol) ?? blankId)] = Math.log(0.9);
  });
  return { values, frames: symbols.length, classes: vocabSize };
}

function word(
  display: string,
  heardAs: Record<string, string>,
  { margin = -3, confidence = 0.95, filler = false, stress = 1 }: Options = {},
): ScoredWord {
  const mixups = Object.entries(heardAs);
  return {
    word: {
      text: display.toLowerCase(),
      display,
      startMs: 0,
      endMs: 400,
      confidence,
      filler,
      phones: mixups.map(([symbol]) => ({ symbol, stress })),
    },
    scores: mixups.map(([, heard]) => ({
      start: 0,
      end: 5,
      expectedLp: rivalLp + margin,
      rivalId: phoneId(heard) ?? -1,
      rivalLp,
    })),
  };
}

describe("stressedSpelling", () => {
  test("capitalizes the stressed vowel", () => {
    expect(stressedSpelling("develop", 3, 1)).toBe("devElop");
    expect(stressedSpelling("hotel", 2, 1)).toBe("hotEl");
    expect(stressedSpelling("became", 2, 1)).toBe("becAme");
  });

  test("null when the spelling doesn't match the syllables", () => {
    expect(stressedSpelling("comfortable", 5, 0)).toBeNull();
  });
});

describe("summarize", () => {
  test("a single mix-up is reported only if clear and high impact", () => {
    const result = summarize([
      word("think", { θ: "s" }, { margin: -5 }),
      word("mother", { ð: "z" }, { margin: -4 }),
      word("rain", { ɹ: "r" }, { margin: -6 }),
    ]);

    expect(result.sounds).toMatchObject([{ expected: "θ", heard: "s", count: 1 }]);
  });

  test("keeps the top six sounds by impact and count", () => {
    const result = summarize([
      word("rope", { ɹ: "r", p: "b" }),
      word("ripe", { ɹ: "r", p: "b" }),
      word("hike", { h: "x", k: "ɡ" }),
      word("hook", { h: "x", k: "ɡ" }),
      word("half", { h: "x", f: "v" }),
      word("leaf", { f: "v" }),
      word("mother", { ð: "z" }),
      word("other", { ð: "z" }),
      word("thin", { θ: "s" }, { margin: -6 }),
    ]);

    expect(result.sounds.map(({ expected, heard, count }) => [expected, heard, count])).toEqual([
      ["ð", "z", 2],
      ["θ", "s", 1],
      ["h", "x", 3],
      ["ɹ", "r", 2],
      ["p", "b", 2],
      ["k", "ɡ", 2],
    ]);
  });

  test("four examples per sound at most, ignoring case", () => {
    const result = summarize(
      ["We", "we", "went", "west", "wind", "wet"].map((display) => word(display, { w: "v" })),
    );

    expect(result.sounds).toMatchObject([
      {
        count: 6,
        examples: [{ word: "We" }, { word: "went" }, { word: "west" }, { word: "wind" }],
      },
    ]);
  });

  test("unclear: two mix-ups, or unsure and not a function word", () => {
    const result = summarize([
      word("think", { θ: "s", ŋ: "n" }),
      word("sing", { ŋ: "n" }),
      word("the", {}, { confidence: 0.4 }),
      word("museum", {}, { confidence: 0.4 }),
      word("Saturday", { s: "z" }, { confidence: 0.2 }),
    ]);

    expect(result.unclear).toEqual([
      { word: "think", startMs: 0, endMs: 400 },
      { word: "museum", startMs: 0, endMs: 400 },
      { word: "Saturday", startMs: 0, endMs: 400 },
    ]);
    expect(result.phonesChecked).toBe(3);
  });

  test("fillers aren't checked", () => {
    const result = summarize([word("Um,", { m: "n" }, { filler: true })]);

    expect(result).toMatchObject({ phonesChecked: 0, correctPct: null, sounds: [], unclear: [] });
  });

  test("unreduced words are listed once, counted each time", () => {
    const result = summarize([
      word("banana", { ə: "a" }, { stress: 0 }),
      word("Banana", { ə: "a" }, { stress: 0 }),
    ]);

    expect(result).toMatchObject({
      phonesChecked: 0,
      correctPct: null,
      unreduced: [{ word: "banana", startMs: 0, endMs: 400, stressed: null }],
      unreducedWords: 2,
    });
  });

  test("lists at most eight words but counts them all", () => {
    const result = summarize(
      ["banana", "sofa", "camera", "pizza", "panda", "zebra", "drama", "comma", "koala"].map(
        (display) => word(display, { ə: "a" }, { confidence: 0.5, stress: 0 }),
      ),
    );

    expect(result.unclear).toHaveLength(8);
    expect(result.unreduced).toHaveLength(8);
    expect(result.unreducedWords).toBe(9);
  });

  test("clean sounds are listed once, in order of first appearance", () => {
    const result = summarize([
      word("sit", { s: "s", ɪ: "ɪ", t: "t" }, { margin: 0 }),
      word("Um,", { m: "n" }, { filler: true }),
      word("think", { θ: "s" }),
      word("Saturday", { d: "t" }, { confidence: 0.2 }),
      word("banana", { ə: "a" }, { stress: 0 }),
      word("this", { ð: "d", ɪ: "iː" }),
      word("sun", { s: "s" }, { margin: 0 }),
    ]);

    expect(result.cleanPhones).toEqual(["s", "ɪ", "t"]);
  });

  test("a mishearing or a weak vowel isn't clean", () => {
    const result = summarize([
      word("thin", { θ: "θ", n: "n" }, { margin: 0 }),
      word("think", { θ: "s" }),
      word("going", { ɪ: "iː" }, { margin: -8, stress: 0 }),
    ]);

    expect(result).toMatchObject({ sounds: [], cleanPhones: ["n"], phonesChecked: 4 });
  });
});

describe("assess", () => {
  test("splits phones the model doesn't know into ones it does", async () => {
    const words = [
      spoken("hour", 1000, [{ symbol: "aʊɚ", stress: 1 }]),
      spoken("cat", 1450, [
        { symbol: "k", stress: 0 },
        { symbol: "æ", stress: 1 },
        { symbol: "t", stress: 0 },
      ]),
    ];
    const frames = ["a", "ʊ", "ɚ", "k", "æ", "t"].flatMap((symbol) => ["<pad>", symbol]);

    const result = await assess([{ words }], 3000, async () => peaksAt(frames));

    expect(result).toMatchObject({ phonesChecked: 5, correctPct: 100 });
  });
});
