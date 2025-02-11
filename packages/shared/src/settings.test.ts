import { describe, expect, test } from "bun:test";
import { defaultSettings, settingsSchema, type Settings } from "./settings";

describe("settingsSchema", () => {
  test("fills every field with its default when given an empty object", () => {
    expect(settingsSchema.parse({})).toEqual({
      name: "",
      aboutMe: "",
      nativeLanguage: "",
      level: "auto",
      goals: [],
      language: "en",
      context: "",
      sessionMinutes: 10,
      firstSpeaker: "partner",
      partnerName: "Alex",
      voices: {
        en: "aura-2-thalia-en",
        es: "aura-2-diana-es",
        fr: "aura-2-agathe-fr",
        de: "aura-2-aurelia-de",
        it: "aura-2-cinzia-it",
        nl: "aura-2-beatrix-nl",
      },
      speed: 1,
      personality: "friendly",
      patience: "patient",
      corrections: "rare",
      practiceTargets: true,
      memory: true,
      explanationLanguage: "en",
      strictness: "essentials",
      pronunciationCheck: false,
      theme: "system",
      microphoneId: null,
      subtitles: true,
      reduceMotion: false,
    });
  });

  test("keeps the defaults for fields missing from a partial input", () => {
    const partial: Partial<Settings> = {
      language: "fr",
      partnerName: "Camille",
      goals: ["travel", "work"],
    };

    expect(settingsSchema.parse(partial)).toEqual({ ...defaultSettings, ...partial });
  });

  test.each([
    ["a speed above 1.2", { speed: 1.25 }],
    ["a speed below 0.8", { speed: 0.75 }],
    ["an unknown language", { language: "pt" }],
    ["a goal picked twice", { goals: ["work", "travel", "work"] }],
    ["a name longer than 60 characters", { name: "a".repeat(61) }],
  ])("rejects %s", (_case, input) => {
    expect(settingsSchema.safeParse(input).success).toBe(false);
  });
});
