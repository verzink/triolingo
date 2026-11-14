import { describe, expect, test } from "bun:test";
import { defaultSettings, settingsSchema, type Settings } from "./settings";

describe("settingsSchema", () => {
  test("every field has a default that is valid", () => {
    expect(Object.keys(defaultSettings)).toEqual(Object.keys(settingsSchema.shape));
    expect(settingsSchema.parse(defaultSettings)).toEqual(defaultSettings);
  });

  test("a partial input keeps the other defaults", () => {
    const partial: Partial<Settings> = { practiceLanguage: "fr", partnerName: "Camille" };

    expect(settingsSchema.parse(partial)).toEqual({ ...defaultSettings, ...partial });
  });

  test("drops the theme saved by older versions", () => {
    const stored = { ...defaultSettings, theme: "light" };

    expect(settingsSchema.parse(stored)).toEqual(defaultSettings);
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
