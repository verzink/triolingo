import { expect, test } from "bun:test";
import { languageCodeSchema, languages } from "@triolingo/shared/languages";
import { type Settings, defaultSettings, settingsSchema } from "@triolingo/shared/settings";
import { linesOnlyIn, sections } from "../test-prompt";
import { type PartnerMaterial, openingInstruction, partnerPrompt } from "./prompt";

const personalities = settingsSchema.shape.personality.unwrap().options;
const levels = settingsSchema.shape.level.unwrap().options;
const goals = settingsSchema.shape.goals.unwrap().element.options;
const correctionLevels = settingsSchema.shape.corrections.unwrap().options;
const sessionLengths = [...settingsSchema.shape.sessionMinutes.unwrap().values];

const pastTense = { id: 1, title: "Past tense for finished events", rule: "Past simple" };
const comparatives = {
  id: 2,
  title: "Comparatives with -er",
  rule: "Comparative of short adjectives",
};

function prompt(
  changes: Partial<Settings> = {},
  material: Partial<Omit<PartnerMaterial, "settings">> = {},
): string {
  return partnerPrompt({
    settings: { ...defaultSettings, ...changes },
    memories: [],
    voiceGender: null,
    targets: [],
    estimatedLevel: null,
    ...material,
  });
}

test("the prompt has no gaps or empty sections, with defaults and with everything filled in", () => {
  const filled = prompt(
    {
      name: "Dima",
      aboutMe: "I build websites and I'm moving to Valencia next spring.",
      nativeLanguage: "Russian",
      level: "B2",
      goals,
      practiceLanguage: "es",
      context: "Finding a flat to rent",
      personality: "curious",
      corrections: "often",
    },
    {
      memories: ["They have a cat called Miso"],
      voiceGender: "feminine",
      targets: [pastTense, comparatives],
    },
  );

  for (const text of [prompt(), filled]) {
    expect(text).not.toContain("undefined");
    expect(text).not.toContain("\n\n\n");
    expect(text).toBe(text.trim());
    expect(sections(text).map((section) => section.trim())).not.toContain("");
  }
});

test("the prompt names the practice language and no other", () => {
  const names = languageCodeSchema.options.map((code) => languages[code].name);

  for (const code of languageCodeSchema.options) {
    const text = prompt({ practiceLanguage: code });

    expect(names.filter((name) => text.includes(name))).toEqual([languages[code].name]);
  }
});

test("the partner's name replaces the default one everywhere", () => {
  const text = prompt({ partnerName: "Marta" });

  expect(text).toContain("Marta");
  expect(text).not.toContain(defaultSettings.partnerName);
});

test("each personality gives its own persona line and changes nothing else", () => {
  const prompts = personalities.map((personality) => prompt({ personality }));

  expect(new Set(prompts).size).toBe(personalities.length);
  for (const text of prompts) {
    expect(linesOnlyIn(text, prompt()).length).toBeLessThanOrEqual(1);
  }
});

test("a voice gender extends the persona line, and no gender leaves it as it is", () => {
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

test("a picked CEFR level is named, and auto without an estimate names none", () => {
  const auto = prompt({ level: "auto" });
  const cefrLevels = levels.filter((level) => level !== "auto");

  expect(auto).toContain("You don't know their level yet");
  for (const level of cefrLevels) {
    expect(prompt({ level })).toContain(level);
    expect(auto).not.toContain(level);
  }
  expect(new Set(levels.map((level) => prompt({ level }))).size).toBe(levels.length);
});

test("on auto the estimated level reads like a picked one, and a picked level beats the estimate", () => {
  expect(prompt({ level: "auto" }, { estimatedLevel: "B2" })).toBe(prompt({ level: "B2" }));
  expect(prompt({ level: "C1" }, { estimatedLevel: "B2" })).toBe(prompt({ level: "C1" }));
});

test("a native language gets its own section, and an empty one leaves no trace", () => {
  const without = prompt({ nativeLanguage: "" });
  const withNative = prompt({ nativeLanguage: "Portuguese" });

  expect(withNative).toContain("Portuguese");
  expect(sections(withNative)).toHaveLength(sections(without).length + 1);
  expect(sections(withNative).filter((section) => !section.includes("Portuguese"))).toEqual(
    sections(without),
  );
});

test("a known name adds a single line that uses it", () => {
  expect(linesOnlyIn(prompt({ name: "Dima" }), prompt())).toEqual([
    expect.stringContaining("Dima"),
  ]);
});

test("what they wrote about themselves takes the place of the fallback", () => {
  const aboutMe = "I build websites and I'm moving to Valencia next spring.";
  const text = prompt({ aboutMe });

  expect(text).toContain(aboutMe);
  expect(sections(text)).toHaveLength(sections(prompt()).length);
  expect(linesOnlyIn(prompt(), text)).toHaveLength(1);
});

test("each goal adds its own line under one heading, and no goals means no section", () => {
  const none = prompt({ goals: [] });
  const all = prompt({ goals });

  expect(sections(all)).toHaveLength(sections(none).length + 1);
  expect(linesOnlyIn(all, none)).toHaveLength(goals.length + 1);
  for (const goal of goals) {
    expect(linesOnlyIn(prompt({ goals: [goal] }), none)).toHaveLength(2);
  }
  expect(new Set(goals.map((goal) => prompt({ goals: [goal] }))).size).toBe(goals.length);
});

test("a context becomes today's topic instead of following their lead", () => {
  const context = "Ordering lunch at a busy café in Lisbon";
  const text = prompt({ context });

  expect(text).toContain(context);
  expect(sections(text)).toHaveLength(sections(prompt()).length);
  expect(linesOnlyIn(prompt(), text)).toHaveLength(1);
});

test("each corrections setting gives its own rule and changes nothing else", () => {
  const prompts = correctionLevels.map((corrections) => prompt({ corrections }));

  expect(new Set(prompts).size).toBe(correctionLevels.length);
  for (const text of prompts) {
    expect(linesOnlyIn(text, prompt()).length).toBeLessThanOrEqual(1);
  }
});

test("memories appear only when memory is on and there is something to remember", () => {
  const memories = ["Their sister just had a baby", "They're training for a half marathon"];
  const plain = prompt({ memory: true });
  const remembered = prompt({ memory: true }, { memories });

  for (const memory of memories) {
    expect(remembered).toContain(memory);
  }
  expect(sections(remembered)).toHaveLength(sections(plain).length + 1);
  expect(prompt({ memory: false }, { memories })).toBe(plain);
  expect(prompt({ memory: true }, { memories: ["", "  "] })).toBe(plain);
});

test("practice targets get a section of their own before how to talk, one line each, and no targets leave no trace", () => {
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

test("a practice target's rule and title stay on one line", () => {
  const broken = {
    ...pastTense,
    title: " Past tense\nfor finished events ",
    rule: "Past\n  simple",
  };

  expect(prompt({}, { targets: [broken] })).toBe(prompt({}, { targets: [pastTense] }));
});

test("the planned length follows sessionMinutes", () => {
  const prompts = sessionLengths.map((sessionMinutes) => prompt({ sessionMinutes }));

  expect(new Set(prompts).size).toBe(sessionLengths.length);
  expect(linesOnlyIn(prompt({ sessionMinutes: 15 }), prompt({ sessionMinutes: 5 }))).toEqual([
    expect.stringContaining("15"),
  ]);
});

test("blank lines and stray spaces in free text don't reach the prompt", () => {
  expect(
    prompt({
      aboutMe: "  I love hiking.\n\n\n  I have two dogs.  ",
      context: "\n\nWeekend plans\n",
    }),
  ).toBe(prompt({ aboutMe: "I love hiking.\nI have two dogs.", context: "Weekend plans" }));
  expect(prompt({ name: "  ", aboutMe: " \n ", nativeLanguage: "\t", context: "  " })).toBe(
    prompt(),
  );
});

test("single-line fields collapse their whitespace to single spaces", () => {
  expect(
    prompt({
      name: " Dima \n K ",
      nativeLanguage: "Brazilian\n  Portuguese",
      partnerName: "Marta  Lu",
    }),
  ).toBe(
    prompt({ name: "Dima K", nativeLanguage: "Brazilian Portuguese", partnerName: "Marta Lu" }),
  );
  expect(openingInstruction({ ...defaultSettings, partnerName: "Marta \n Lu" })).toBe(
    openingInstruction({ ...defaultSettings, partnerName: "Marta Lu" }),
  );
});

test("the opening greets as the partner and changes when there is a context", () => {
  const without = openingInstruction({ ...defaultSettings, partnerName: "Marta" });
  const withContext = openingInstruction({
    ...defaultSettings,
    partnerName: "Marta",
    context: "Planning a weekend trip to the coast",
  });

  expect(without).toContain("Marta");
  expect(withContext).toContain("Marta");
  expect(withContext).not.toBe(without);
  expect(openingInstruction({ ...defaultSettings, partnerName: "Marta", context: "  " })).toBe(
    without,
  );
});
