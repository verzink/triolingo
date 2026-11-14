import { describe, expect, test } from "bun:test";
import { languageCodeSchema, languages } from "@triolingo/shared/languages";
import { type Settings, defaultSettings, settingsSchema } from "@triolingo/shared/settings";
import { linesOnlyIn, sections } from "../test-prompt";
import { type PartnerMaterial, openingInstruction, partnerPrompt } from "./prompt";

type Material = Partial<Omit<PartnerMaterial, "settings">>;

const personalities = settingsSchema.shape.personality.unwrap().options;
const levels = settingsSchema.shape.level.unwrap().options;
const goals = settingsSchema.shape.goals.unwrap().element.options;
const correctionLevels = settingsSchema.shape.corrections.unwrap().options;

const aboutMe = "I build websites and I'm moving to Valencia next spring.";
const context = "Ordering lunch at a busy café in Lisbon";
const memories = ["Their sister just had a baby", "They're training for a half marathon"];
const pastTense = { id: 1, title: "Past tense for finished events", rule: "Past simple" };
const comparatives = {
  id: 2,
  title: "Comparatives with -er",
  rule: "Comparative of short adjectives",
};

function prompt(changes: Partial<Settings> = {}, material: Material = {}): string {
  return partnerPrompt({
    settings: { ...defaultSettings, ...changes },
    memories: [],
    voiceGender: null,
    targets: [],
    estimatedLevel: null,
    ...material,
  });
}

describe("partnerPrompt", () => {
  test.each([
    ["defaults", prompt()],
    [
      "everything filled in",
      prompt(
        { name: "Dima", aboutMe, nativeLanguage: "Russian", level: "B2", goals, context },
        { memories, voiceGender: "feminine", targets: [pastTense, comparatives] },
      ),
    ],
  ])("has no gaps or empty sections with %s", (_, text) => {
    expect(text).not.toContain("undefined");
    expect(text).not.toContain("\n\n\n");
    expect(text).toBe(text.trim());
    expect(sections(text).map((section) => section.trim())).not.toContain("");
  });

  test.each(languageCodeSchema.options)("practicing %s names only that language", (code) => {
    const names = languageCodeSchema.options.map((other) => languages[other].name);

    const text = prompt({ practiceLanguage: code });

    expect(names.filter((name) => text.includes(name))).toEqual([languages[code].name]);
  });

  test("the partner's name replaces the default one everywhere", () => {
    const text = prompt({ partnerName: "Marta" });

    expect(text).toContain("Marta");
    expect(text).not.toContain(defaultSettings.partnerName);
  });

  test.each([
    ["personality", personalities.map((personality) => prompt({ personality }))],
    ["corrections", correctionLevels.map((corrections) => prompt({ corrections }))],
  ])("each %s gets its own text", (_, prompts) => {
    expect(new Set(prompts).size).toBe(prompts.length);
  });

  test("a voice gender extends the persona line", () => {
    const neutral = prompt();
    const personaLine = neutral.slice(0, neutral.indexOf("\n"));
    const feminine = prompt({}, { voiceGender: "feminine" });
    const masculine = prompt({}, { voiceGender: "masculine" });

    expect(feminine).not.toBe(masculine);
    for (const gendered of [feminine, masculine]) {
      expect(linesOnlyIn(neutral, gendered)).toEqual([personaLine]);
      expect(linesOnlyIn(gendered, neutral)).toEqual([expect.stringContaining(personaLine)]);
    }
  });

  describe("level", () => {
    test("names the level, or none for auto without an estimate", () => {
      const auto = prompt({ level: "auto" });

      expect(auto).toContain("You don't know their level yet");
      for (const level of levels.filter((option) => option !== "auto")) {
        expect(prompt({ level })).toContain(level);
        expect(auto).not.toContain(level);
      }
    });

    test("auto uses the estimate unless a level is picked", () => {
      expect(prompt({ level: "auto" }, { estimatedLevel: "B2" })).toBe(prompt({ level: "B2" }));
      expect(prompt({ level: "C1" }, { estimatedLevel: "B2" })).toBe(prompt({ level: "C1" }));
    });
  });

  test.each([
    ["native language", { nativeLanguage: "Portuguese" }, {}, ["Portuguese"]],
    ["name", { name: "Dima" }, {}, ["Dima"]],
    ["memories", {}, { memories }, memories],
  ] satisfies [string, Partial<Settings>, Material, string[]][])(
    "a section appears for %s",
    (_, changes, material, shown) => {
      const text = prompt(changes, material);

      for (const line of shown) {
        expect(text).toContain(line);
      }
      expect(sections(text)).toHaveLength(sections(prompt()).length + 1);
    },
  );

  test.each([
    ["what they wrote about themselves", { aboutMe }, aboutMe],
    ["a context", { context }, context],
  ] satisfies [string, Partial<Settings>, string][])(
    "%s replaces its fallback line",
    (_, changes, shown) => {
      const text = prompt(changes);

      expect(text).toContain(shown);
      expect(sections(text)).toHaveLength(sections(prompt()).length);
    },
  );

  test("all goals add a section with a line each", () => {
    const none = prompt({ goals: [] });
    const all = prompt({ goals });

    expect(sections(all)).toHaveLength(sections(none).length + 1);
    expect(linesOnlyIn(all, none)).toHaveLength(goals.length + 1);
  });

  test("practice targets go in a section before How to talk", () => {
    const plain = sections(prompt());
    const steered = sections(prompt({}, { targets: [pastTense, comparatives] }));
    const howToTalk = plain.findIndex((section) => section.startsWith("How to talk:"));

    expect(steered.toSpliced(howToTalk, 1)).toEqual(plain);
    expect(steered.at(howToTalk)?.split("\n")).toEqual([
      expect.stringContaining("never mention"),
      "- Past simple (Past tense for finished events)",
      "- Comparative of short adjectives (Comparatives with -er)",
    ]);
  });

  test("the planned length follows sessionMinutes", () => {
    expect(linesOnlyIn(prompt({ sessionMinutes: 15 }), prompt({ sessionMinutes: 5 }))).toEqual([
      expect.stringContaining("15"),
    ]);
  });

  describe("whitespace", () => {
    test("free text loses blank lines and stray spaces", () => {
      expect(
        prompt({
          aboutMe: "  I love hiking.\n\n\n  I have two dogs.  ",
          context: "\n\nWeekend plans\n",
        }),
      ).toBe(prompt({ aboutMe: "I love hiking.\nI have two dogs.", context: "Weekend plans" }));
    });

    test("blank fields leave no trace", () => {
      const blank = { name: "  ", aboutMe: " \n ", nativeLanguage: "\t", context: "  " };

      expect(prompt(blank, { memories: ["", "  "] })).toBe(prompt());
    });

    test("single-line fields collapse to single spaces", () => {
      const messy = { name: " Dima \n K ", nativeLanguage: "Brazilian\n  Portuguese" };
      const tidy = { name: "Dima K", nativeLanguage: "Brazilian Portuguese" };
      const broken = {
        ...pastTense,
        title: " Past tense\nfor finished events ",
        rule: "Past\n  simple",
      };

      expect(prompt({ ...messy, partnerName: "Marta  Lu" }, { targets: [broken] })).toBe(
        prompt({ ...tidy, partnerName: "Marta Lu" }, { targets: [pastTense] }),
      );
    });
  });
});

describe("openingInstruction", () => {
  const marta: Settings = { ...defaultSettings, partnerName: "Marta" };

  test("asks about the topic when there is a context", () => {
    const withContext = openingInstruction({ ...marta, context: "Planning a trip to the coast" });

    expect(withContext).toContain("Marta");
    expect(withContext).not.toBe(openingInstruction(marta));
  });

  test("a blank context counts as none", () => {
    expect(openingInstruction({ ...marta, context: "  " })).toBe(openingInstruction(marta));
  });
});
