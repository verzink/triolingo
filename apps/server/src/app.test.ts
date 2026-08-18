import { afterEach, expect, mock, spyOn, test } from "bun:test";
import { HTTPException } from "hono/http-exception";
import { writeSparseModel } from "./pronunciation/test-model";
import { localHeaders, temporaryDataDir, testApp } from "./test-app";

afterEach(() => {
  mock.restore();
});

test("GET /api/health reports which keys are configured without their values", async () => {
  const response = await testApp().request("/api/health", {
    headers: localHeaders,
  });

  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({
    status: "ok",
    keys: { anthropic: true, deepgram: false },
    pronunciationModel: false,
  });
});

test("GET /api/health reports an installed pronunciation model", async () => {
  await using dataDir = await temporaryDataDir();
  await writeSparseModel(dataDir.path);

  const response = await testApp({ dataDir: dataDir.path }).request("/api/health", {
    headers: localHeaders,
  });

  expect(await response.json()).toMatchObject({ pronunciationModel: true });
});

test("the app trusts requests from the configured web port", async () => {
  const response = await testApp().request("/api/health", {
    headers: { Host: "localhost:5180", Origin: "http://localhost:5180" },
  });

  expect(response.status).toBe(200);
});

test("the app rejects requests from a foreign host", async () => {
  const response = await testApp().request("/api/health", {
    headers: { Host: "attacker.example:8787" },
  });

  expect(response.status).toBe(403);
  expect(await response.json()).toEqual({ error: "Forbidden" });
});

test("an unknown API path responds with a JSON 404", async () => {
  const response = await testApp().request("/api/missing", {
    headers: localHeaders,
  });

  expect(response.status).toBe(404);
  expect(await response.json()).toEqual({ error: "Not found" });
});

test("a route that throws responds with a JSON 500 and logs the error", async () => {
  const consoleError = spyOn(console, "error").mockImplementation(() => undefined);
  const failure = new Error("Route failed");
  const app = testApp();
  app.get("/api/broken", () => {
    throw failure;
  });

  const response = await app.request("/api/broken", { headers: localHeaders });

  expect(response.status).toBe(500);
  expect(await response.json()).toEqual({ error: "Something went wrong" });
  expect(consoleError).toHaveBeenCalledWith(failure);
});

test("an HTTPException responds with its status and message as JSON", async () => {
  const app = testApp();
  app.get("/api/locked", () => {
    throw new HTTPException(401, { message: "Missing key" });
  });

  const response = await app.request("/api/locked", { headers: localHeaders });

  expect(response.status).toBe(401);
  expect(await response.json()).toEqual({ error: "Missing key" });
});
