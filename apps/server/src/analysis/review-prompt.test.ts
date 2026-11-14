import { expect, test } from "bun:test";
import { languageCodeSchema, languages } from "@triolingo/shared/languages";
import { reviewSchema } from "@triolingo/shared/review";
import {
  type Settings,
  defaultSettings,
  explanationLanguages,
  settingsSchema,
} from "@triolingo/shared/settings";
import { linesOnlyIn, sections } from "../test-prompt";
import { type ReviewMaterial, reviewInstructions, reviewMessage } from "./review-prompt";

const goals = settingsSchema.shape.goals.unwrap().element.options;

const dialogue = [
  "Alex (partner): How was your weekend?",
  "U1: It was great, I go …(1.3s) to the beach(?) with my sister.",
  "Alex (partner): Nice! Was the water warm?",
  "U2: Yes, very warm. (live transcript, less exact)",
].join("\n");

const pattern = { id: 4, title: "Past tense for finished events", rule: "Past simple" };
const target = { id: 7, title: "Questions about the past", rule: "Did-questions" };
const fact = "They have a cat called Miso";

function withSettings(changes: Partial<Settings>): Settings {
  return { ...defaultSettings, ...changes };
}

function instructions(changes: Partial<Settings> = {}): string {
  return reviewInstructions(withSettings(changes));
}

function message(changes: Partial<ReviewMaterial> = {}): string {
  return reviewMessage({
    settings: defaultSettings,
    dialogue,
    knownPatterns: [],
    knownFacts: [],
    targets: [],
    ...changes,
  });
}

test("the instructions and the message have no gaps or empty sections, with defaults and with everything filled in", () => {
  const settings = withSettings({
    name: "Dima",
    aboutMe: "I build websites.\nI'm moving to Valencia next spring.",
    nativeLanguage: "Russian",
    level: "B2",
    goals,
    practiceLanguage: "es",
    context: "Finding a flat to rent",
  });
  const filled = [
    reviewInstructions(settings),
    message({ settings, knownPatterns: [pattern], knownFacts: [fact], targets: [target] }),
  ];

  for (const text of [instructions(), message(), ...filled]) {
    expect(text).not.toContain("undefined");
    expect(text).not.toContain("\n\n\n");
    expect(text).toBe(text.trim());
    expect(sections(text).map((section) => section.trim())).not.toContain("");
  }
});

test("the instructions name every field of the review", () => {
  const text = instructions();

  for (const field of Object.keys(reviewSchema.shape)) {
    expect(text).toContain(field);
  }
});

test("the instructions name the practice language, the explanation language and English, and no other language", () => {
  const names = Object.values(explanationLanguages);

  for (const code of languageCodeSchema.options) {
    const named = [languages[code].name, "Japanese", "English"];
    const text = instructions({ practiceLanguage: code, explanationLanguage: "ja" });

    expect(names.filter((name) => text.includes(name))).toEqual(
      names.filter((name) => named.includes(name)),
    );
  }
});

test("feedback is written in the explanation language and the learner's words stay in the practice language", () => {
  const text = instructions({ practiceLanguage: "es", explanationLanguage: "ja" });

  expect(text).toContain("addressed to the learner in Japanese");
  expect(text).toContain("corrections, quotes and examples in Spanish");
  expect(text).toContain("Quote only correct Spanish");
  expect(text).toContain("a short Japanese name");
});

test("natural rewrites keep what the learner meant and add nothing they didn't say", () => {
  const betterPhrasing = instructions()
    .split("\n")
    .find((line) => line.includes("betterPhrasing:"));

  expect(betterPhrasing).toContain("never add facts, answers or details they didn't say");
});

test("English is named only for the rule labels and the memory notes", () => {
  const text = instructions({ practiceLanguage: "es", explanationLanguage: "ja" });

  expect(text.split("\n").filter((line) => line.includes("English"))).toEqual([
    expect.stringContaining('"rule"'),
    expect.stringContaining("memory"),
  ]);
});

test("English transcripts keep hesitation sounds, and Spanish ones have them removed", () => {
  const english = instructions({ practiceLanguage: "en" });
  const spanish = instructions({ practiceLanguage: "es" });

  expect(english).toContain('"um" and "uh" are kept');
  expect(spanish).not.toContain('"um"');
  expect(spanish).toContain("removed hesitation sounds");
});

test("a native language gets its own section, and an empty one leaves no trace", () => {
  const without = instructions();
  const withNative = instructions({ nativeLanguage: "Portuguese" });

  expect(sections(withNative)).toHaveLength(sections(without).length + 1);
  expect(sections(withNative).filter((section) => !section.includes("Portuguese"))).toEqual(
    sections(without),
  );
  expect(instructions({ nativeLanguage: " \n " })).toBe(without);
});

test("essentials leaves out minor mistakes, and everything reports them too", () => {
  const essentials = instructions({ strictness: "essentials" });
  const everything = instructions({ strictness: "everything" });

  expect(linesOnlyIn(essentials, everything)).toEqual([
    expect.stringContaining('only "high" and "medium"'),
  ]);
  expect(linesOnlyIn(everything, essentials)).toEqual([expect.stringContaining('"low"')]);
});

test("the message carries the dialogue unchanged, after the context or a no-topic line", () => {
  const context = "Ordering lunch at a busy café in Lisbon";
  const withContext = message({ settings: withSettings({ context }) });

  expect(sections(message())).toEqual([
    expect.stringContaining("no set topic"),
    `Transcript:\n${dialogue}`,
  ]);
  expect(sections(withContext)).toEqual([
    expect.stringContaining(context),
    `Transcript:\n${dialogue}`,
  ]);
  expect(withContext).not.toContain("no set topic");
});

test("known patterns, known facts and targets each get a section only when given", () => {
  const text = message({ knownPatterns: [pattern], knownFacts: [fact], targets: [target] });

  expect(sections(text).slice(sections(message()).length)).toEqual([
    expect.stringContaining("\n#4: Past tense for finished events (rule: Past simple)"),
    expect.stringContaining(`\n- ${fact}`),
    expect.stringContaining("\n#7: Questions about the past (rule: Did-questions)"),
  ]);
});

test("the learner section comes first and only when something about them is known", () => {
  const known: [Partial<Settings>, string][] = [
    [{ name: "Dima" }, "Dima"],
    [{ level: "B2" }, "B2"],
    [{ goals: ["interviews", "travel"] }, "job interviews, travel"],
    [{ aboutMe: "I have two dogs." }, "I have two dogs."],
  ];

  for (const [changes, shown] of known) {
    const [learner, ...rest] = sections(message({ settings: withSettings(changes) }));

    expect(learner).toContain(shown);
    expect(rest).toEqual(sections(message()));
  }
});

test("blank free text and blank facts leave no trace", () => {
  const blank = withSettings({ name: "  ", aboutMe: " \n ", context: "\n\n" });

  expect(message({ settings: blank, knownFacts: ["", " \n "] })).toBe(message());
});
