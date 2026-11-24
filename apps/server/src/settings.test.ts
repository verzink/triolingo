import { describe, expect, mock, test } from "bun:test";
import { type Settings, defaultSettings } from "@triolingo/shared/settings";
import { sql } from "drizzle-orm";
import type { Database } from "./db/client";
import * as schema from "./db/schema";
import { testDb } from "./db/test-db";
import { readSettings, writeSettings } from "./settings";
import { expectError, get, idleDownloader, jsonRequest, localHeaders, testApp } from "./test-app";

function patchSettings(db: Database, body: unknown) {
  return testApp({ db }).request("/api/settings", jsonRequest("PATCH", body));
}

test("GET /api/settings gives the defaults on a fresh database", async () => {
  const response = await get(testApp(), "/api/settings");

  expect(response.status).toBe(200);
  expect(await response.json()).toEqual(defaultSettings);
});

describe("PATCH /api/settings", () => {
  test("merges into the stored settings", async () => {
    const db = testDb();
    await patchSettings(db, { partnerName: "Sam", goals: ["work", "travel"] });

    const response = await patchSettings(db, { speed: 1.1 });

    const merged: Settings = {
      ...defaultSettings,
      partnerName: "Sam",
      goals: ["work", "travel"],
      speed: 1.1,
    };
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(merged);
    expect(readSettings(db)).toEqual(merged);
  });

  test("turning the pronunciation check on starts the model download", async () => {
    const start = mock(() => Promise.resolve());
    const app = testApp({ modelDownloader: { ...idleDownloader, start } });
    const patch = (body: Partial<Settings>) =>
      app.request("/api/settings", jsonRequest("PATCH", body));

    await patch({ pronunciationCheck: false });
    await patch({ name: "Ada" });
    expect(start).not.toHaveBeenCalled();

    await patch({ pronunciationCheck: true });
    await patch({ name: "Bo" });
    expect(start).toHaveBeenCalledTimes(1);
  });

  test("400 names the invalid field and saves nothing", async () => {
    const db = testDb();

    const response = await patchSettings(db, { partnerName: "Sam", speed: 3 });

    await expectError(response, 400, "speed: Too big: expected number to be <=1.2");
    expect(readSettings(db)).toEqual(defaultSettings);
  });

  test("400 for a model the app doesn't offer", async () => {
    const db = testDb();

    const response = await patchSettings(db, { partnerModel: "llama-2" });

    await expectError(
      response,
      400,
      'partnerModel: Invalid option: expected one of "gpt-6-astra"|"claude-sonnet-5-5"',
    );
    expect(readSettings(db)).toEqual(defaultSettings);
  });

  test.each([
    ["an empty object", jsonRequest("PATCH", {})],
    ["a body that isn't JSON", { method: "PATCH", headers: localHeaders, body: "partnerName=Sam" }],
  ])("400 for %s", async (_, init) => {
    const response = await testApp().request("/api/settings", init);

    await expectError(response, 400, "Nothing to update");
  });
});

describe("readSettings", () => {
  test("fills in a field the stored row lacks", () => {
    const db = testDb();
    writeSettings(db, { ...defaultSettings, partnerName: "Sam", subtitles: false });
    db.update(schema.settings)
      .set({ data: sql`json_remove(${schema.settings.data}, '$.partnerName')` })
      .run();

    expect(readSettings(db)).toEqual({ ...defaultSettings, subtitles: false });
  });

  test("drops the theme older versions stored", () => {
    const db = testDb();
    db.$client.run("INSERT INTO settings (id, data, updated_at) VALUES (1, ?, ?)", [
      JSON.stringify({ name: "Ada", theme: "dark" }),
      Date.now(),
    ]);

    expect(readSettings(db)).toEqual({ ...defaultSettings, name: "Ada" });
  });

  test("reads a model the app no longer offers as the default", () => {
    const db = testDb();
    db.$client.run("INSERT INTO settings (id, data, updated_at) VALUES (1, ?, ?)", [
      JSON.stringify({ name: "Ada", partnerModel: "llama-2" }),
      Date.now(),
    ]);

    expect(readSettings(db)).toEqual({ ...defaultSettings, name: "Ada" });
  });
});
