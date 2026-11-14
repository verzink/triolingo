import { describe, expect, test } from "bun:test";
import { Hono } from "hono";
import { localOnly } from "./local-only";

const app = new Hono().use(localOnly(8787, 5180)).get("/", (context) => context.text("ok"));

const crossSite = { Host: "localhost:8787", "Sec-Fetch-Site": "cross-site" };

describe("localOnly", () => {
  test.each([
    ["the server host without an Origin", { Host: "127.0.0.1:8787" }],
    ["the server origin", { Host: "localhost:8787", Origin: "http://localhost:8787" }],
    ["the web dev server origin", { Host: "localhost:5180", Origin: "http://localhost:5180" }],
    ["a link from another site", { ...crossSite, "Sec-Fetch-Dest": "document" }],
  ])("allows %s", async (_, headers) => {
    const response = await app.request("/", { headers });

    expect(response.status).toBe(200);
  });

  test.each([
    ["no Host", {}],
    ["a foreign Host", { Host: "attacker.example:8787" }],
    ["a foreign Origin", { Host: "127.0.0.1:8787", Origin: "https://attacker.example" }],
    ["a null Origin", { Host: "127.0.0.1:8787", Origin: "null" }],
    ["localhost on another port", { Host: "127.0.0.1:9999" }],
    ["the default web port when the web server is elsewhere", { Host: "127.0.0.1:5173" }],
    ["a local Origin on another port", { Host: "127.0.0.1:8787", Origin: "http://127.0.0.1:9999" }],
    ["a cross-site request without an Origin", crossSite],
    ["the app in another site's frame", { ...crossSite, "Sec-Fetch-Dest": "iframe" }],
  ])("rejects %s with a JSON 403", async (_, headers) => {
    const response = await app.request("/", { headers });

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "Forbidden" });
  });
});
