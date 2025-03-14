import { afterEach, expect, mock, spyOn, test } from "bun:test";
import { HTTPException } from "hono/http-exception";
import { createApp } from "./app";
import type { Config } from "./config";
import { openDatabase } from "./db/client";
import type { VoiceCatalog } from "./voices";

const config: Config = {
  anthropicApiKey: "anthropic-test-key",
  deepgramApiKey: null,
  dataDir: "/tmp/triolingo-test",
  port: 8787,
};

const db = openDatabase(":memory:");

const voices: VoiceCatalog = { list: () => Promise.resolve([]) };

const localHeaders = { Host: "127.0.0.1:8787" };

afterEach(() => {
  mock.restore();
});

test("GET /api/health reports which keys are configured without their values", async () => {
  const response = await createApp({ config, db, voices }).request("/api/health", {
    headers: localHeaders,
  });

  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({
    status: "ok",
    keys: { anthropic: true, deepgram: false },
  });
});

test("the app rejects requests from a foreign host", async () => {
  const response = await createApp({ config, db, voices }).request("/api/health", {
    headers: { Host: "attacker.example:8787" },
  });

  expect(response.status).toBe(403);
  expect(await response.json()).toEqual({ error: "Forbidden" });
});

test("an unknown API path responds with a JSON 404", async () => {
  const response = await createApp({ config, db, voices }).request("/api/missing", {
    headers: localHeaders,
  });

  expect(response.status).toBe(404);
  expect(await response.json()).toEqual({ error: "Not found" });
});

test("a route that throws responds with a JSON 500 and logs the error", async () => {
  const consoleError = spyOn(console, "error").mockImplementation(() => undefined);
  const failure = new Error("Route failed");
  const app = createApp({ config, db, voices });
  app.get("/api/broken", () => {
    throw failure;
  });

  const response = await app.request("/api/broken", { headers: localHeaders });

  expect(response.status).toBe(500);
  expect(await response.json()).toEqual({ error: "Something went wrong" });
  expect(consoleError).toHaveBeenCalledWith(failure);
});

test("an HTTPException responds with its status and message as JSON", async () => {
  const app = createApp({ config, db, voices });
  app.get("/api/locked", () => {
    throw new HTTPException(401, { message: "Missing key" });
  });

  const response = await app.request("/api/locked", { headers: localHeaders });

  expect(response.status).toBe(401);
  expect(await response.json()).toEqual({ error: "Missing key" });
});
