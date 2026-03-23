import { describe, expect, test } from "bun:test";
import { defaultSettings, settingsSchema, type Settings } from "./settings";

describe("settingsSchema", () => {
  test("gives every field a default", () => {
    expect(Object.keys(settingsSchema.parse({}))).toEqual(Object.keys(settingsSchema.shape));
  });

  test("accepts its own defaults", () => {
    expect(settingsSchema.parse(defaultSettings)).toEqual(defaultSettings);
  });

  test("keeps the defaults for fields missing from a partial input", () => {
    const partial: Partial<Settings> = {
      practiceLanguage: "fr",
      partnerName: "Camille",
      goals: ["travel", "work"],
    };

    expect(settingsSchema.parse(partial)).toEqual({ ...defaultSettings, ...partial });
  });

  test.each([
    ["a speed above 1.2", { speed: 1.25 }],
    ["a speed below 0.8", { speed: 0.75 }],
    ["an unknown practice language", { practiceLanguage: "pt" }],
    ["a goal picked twice", { goals: ["work", "travel", "work"] }],
    ["a name longer than 60 characters", { name: "a".repeat(61) }],
    ["a blank partner name", { partnerName: "   " }],
    ["an empty microphone id", { microphoneId: "" }],
  ])("rejects %s", (_case, input) => {
    expect(settingsSchema.safeParse(input).success).toBe(false);
  });
});
