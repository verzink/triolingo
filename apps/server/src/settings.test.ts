import { expect, test } from "bun:test";
import { defaultSettings } from "@triolingo/shared/settings";
import { sql } from "drizzle-orm";
import { type Database, openDatabase } from "./db/client";
import * as schema from "./db/schema";
import { readSettings, writeSettings } from "./settings";
import { localHeaders, testApp } from "./test-app";

function getSettings(db: Database) {
  return testApp({ db }).request("/api/settings", { headers: localHeaders });
}

function patchSettings(db: Database, body: unknown) {
  return testApp({ db }).request("/api/settings", {
    method: "PATCH",
    headers: { ...localHeaders, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

test("GET /api/settings returns the defaults on a fresh database", async () => {
  const response = await getSettings(openDatabase(":memory:"));

  expect(response.status).toBe(200);
  expect(await response.json()).toEqual(defaultSettings);
});

test("PATCH /api/settings changes the sent field and keeps the others", async () => {
  const db = openDatabase(":memory:");
  await patchSettings(db, { partnerName: "Sam" });

  const response = await patchSettings(db, { speed: 1.1 });

  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ ...defaultSettings, partnerName: "Sam", speed: 1.1 });
});

test("patched settings persist for later reads", async () => {
  const db = openDatabase(":memory:");
  await patchSettings(db, { theme: "dark", goals: ["work", "travel"] });

  const response = await getSettings(db);

  expect(await response.json()).toEqual({
    ...defaultSettings,
    theme: "dark",
    goals: ["work", "travel"],
  });
});

test("an invalid PATCH responds with 400 naming the field and saves nothing", async () => {
  const db = openDatabase(":memory:");

  const response = await patchSettings(db, { partnerName: "Sam", speed: 3 });

  expect(response.status).toBe(400);
  expect(await response.json()).toEqual({ error: "speed: Too big: expected number to be <=1.2" });
  expect(readSettings(db)).toEqual(defaultSettings);
});

test("a PATCH with no fields or no JSON body responds with 400", async () => {
  const db = openDatabase(":memory:");

  const empty = await patchSettings(db, {});
  const notJson = await testApp({ db }).request("/api/settings", {
    method: "PATCH",
    headers: localHeaders,
    body: "partnerName=Sam",
  });

  expect(empty.status).toBe(400);
  expect(await empty.json()).toEqual({ error: "Nothing to update" });
  expect(notJson.status).toBe(400);
  expect(await notJson.json()).toEqual({ error: "Nothing to update" });
});

test("a stored row missing a field reads back with that field's default", () => {
  const db = openDatabase(":memory:");
  writeSettings(db, { ...defaultSettings, theme: "dark", partnerName: "Sam" });
  db.update(schema.settings)
    .set({ data: sql`json_remove(${schema.settings.data}, '$.partnerName')` })
    .run();

  expect(readSettings(db)).toEqual({ ...defaultSettings, theme: "dark" });
});
