import { expect, test } from "bun:test";
import { defaultSettings } from "@triolingo/shared/settings";
import { createApp } from "./app";
import type { Config } from "./config";
import { type Database, openDatabase } from "./db/client";
import { readSettings } from "./settings";
import type { VoiceCatalog } from "./voices";

const config: Config = {
  anthropicApiKey: null,
  deepgramApiKey: null,
  dataDir: "/tmp/triolingo-test",
  port: 8787,
};

const voices: VoiceCatalog = { list: () => Promise.resolve([]) };

const localHeaders = { Host: "127.0.0.1:8787" };

function getSettings(db: Database) {
  return createApp({ config, db, voices }).request("/api/settings", { headers: localHeaders });
}

function patchSettings(db: Database, body: unknown) {
  return createApp({ config, db, voices }).request("/api/settings", {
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
