import { describe, expect, test } from "bun:test";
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

const everything = withSettings({
  name: "Dima",
  aboutMe: "I build websites.\nI'm moving to Valencia next spring.",
  nativeLanguage: "Russian",
  level: "B2",
  goals,
  practiceLanguage: "es",
  context: "Finding an apartment to rent",
});

test.each([
  ["instructions with defaults", () => instructions()],
  ["message with defaults", () => message()],
  ["instructions with everything filled in", () => reviewInstructions(everything)],
  [
    "message with everything filled in",
    () =>
      message({
        settings: everything,
        knownPatterns: [pattern],
        knownFacts: [fact],
        targets: [target],
      }),
  ],
])("%s has no gaps or empty sections", (_, build) => {
  const text = build();

  expect(text).not.toContain("undefined");
  expect(text).not.toContain("\n\n\n");
  expect(text).toBe(text.trim());
  expect(sections(text).map((section) => section.trim())).not.toContain("");
});

describe("reviewInstructions", () => {
  test("names every field of the review", () => {
    const text = instructions();

    for (const field of Object.keys(reviewSchema.shape)) {
      expect(text).toContain(field);
    }
  });

  test.each(languageCodeSchema.options)("practicing %s mentions no unrelated language", (code) => {
    const text = instructions({ practiceLanguage: code, explanationLanguage: "ja" });
    const named = Object.values(explanationLanguages).filter((name) => text.includes(name));

    expect(new Set(named)).toEqual(new Set([languages[code].name, "Japanese", "English"]));
  });

  test("only English transcripts keep hesitation sounds", () => {
    expect(instructions({ practiceLanguage: "en" })).toContain('"um" and "uh" are kept');
    expect(instructions({ practiceLanguage: "es" })).not.toContain('"um"');
  });

  test("adds a section for a native language that isn't blank", () => {
    const without = instructions();
    const withNative = instructions({ nativeLanguage: "Portuguese" });

    expect(withNative).toContain("Portuguese");
    expect(sections(withNative)).toHaveLength(sections(without).length + 1);
    expect(instructions({ nativeLanguage: " \n " })).toBe(without);
  });

  test("strictness changes one line", () => {
    const essentials = instructions({ strictness: "essentials" });
    const strict = instructions({ strictness: "everything" });

    expect(linesOnlyIn(essentials, strict)).toHaveLength(1);
    expect(linesOnlyIn(strict, essentials)).toHaveLength(1);
  });
});

describe("reviewMessage", () => {
  test("starts with the topic or a no-topic line", () => {
    const context = "Ordering lunch at a busy café in Lisbon";
    const transcript = `Transcript:\n${dialogue}`;

    expect(sections(message())).toEqual([expect.stringContaining("no set topic"), transcript]);
    expect(sections(message({ settings: withSettings({ context }) }))).toEqual([
      expect.stringContaining(context),
      transcript,
    ]);
  });

  test("adds sections for known patterns, facts and targets", () => {
    const text = message({ knownPatterns: [pattern], knownFacts: [fact], targets: [target] });

    expect(sections(text).slice(sections(message()).length)).toEqual([
      expect.stringContaining("\n#4: Past tense for finished events (rule: Past simple)"),
      expect.stringContaining(`\n- ${fact}`),
      expect.stringContaining("\n#7: Questions about the past (rule: Did-questions)"),
    ]);
  });

  test.each([
    [{ name: "Dima" }, "Dima"],
    [{ level: "B2" }, "B2"],
    [{ goals: ["interviews", "travel"] }, "job interviews, travel"],
    [{ aboutMe: "I have two dogs." }, "I have two dogs."],
  ] satisfies [Partial<Settings>, string][])(
    "puts what it knows about the learner first: %j",
    (changes, shown) => {
      const [learner, ...rest] = sections(message({ settings: withSettings(changes) }));

      expect(learner).toContain(shown);
      expect(rest).toEqual(sections(message()));
    },
  );

  test("blank free text and blank facts leave no trace", () => {
    const blank = withSettings({ name: "  ", aboutMe: " \n ", context: "\n\n" });

    expect(message({ settings: blank, knownFacts: ["", " \n "] })).toBe(message());
  });
});
