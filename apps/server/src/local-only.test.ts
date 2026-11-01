import { expect, test } from "bun:test";
import { Hono } from "hono";
import { localOnly } from "./local-only";

const app = new Hono().use(localOnly(8787, 5180)).get("/", (context) => context.text("ok"));

async function statusFor(headers: Record<string, string>): Promise<number> {
  const response = await app.request("/", { headers });
  return response.status;
}

test("localOnly allows the server host without an Origin", async () => {
  expect(await statusFor({ Host: "127.0.0.1:8787" })).toBe(200);
});

test("localOnly allows the server origin", async () => {
  expect(await statusFor({ Host: "localhost:8787", Origin: "http://localhost:8787" })).toBe(200);
});

test("localOnly allows the web dev server origin", async () => {
  expect(await statusFor({ Host: "localhost:5180", Origin: "http://localhost:5180" })).toBe(200);
});

test("localOnly rejects a foreign Host with a JSON 403", async () => {
  const response = await app.request("/", { headers: { Host: "attacker.example:8787" } });

  expect(response.status).toBe(403);
  expect(await response.json()).toEqual({ error: "Forbidden" });
});

test("localOnly rejects a request without a Host", async () => {
  expect(await statusFor({})).toBe(403);
});

test("localOnly rejects a foreign Origin", async () => {
  expect(await statusFor({ Host: "127.0.0.1:8787", Origin: "https://attacker.example" })).toBe(403);
});

test("localOnly rejects a null Origin", async () => {
  expect(await statusFor({ Host: "127.0.0.1:8787", Origin: "null" })).toBe(403);
});

test("localOnly rejects an allowed hostname on another port", async () => {
  expect(await statusFor({ Host: "127.0.0.1:9999" })).toBe(403);
  expect(await statusFor({ Host: "127.0.0.1:5173" })).toBe(403);
  expect(await statusFor({ Host: "127.0.0.1:8787", Origin: "http://127.0.0.1:9999" })).toBe(403);
});

test("localOnly rejects a cross-site request that has no Origin", async () => {
  expect(await statusFor({ Host: "127.0.0.1:8787", "Sec-Fetch-Site": "cross-site" })).toBe(403);
});

test("localOnly lets a link from another site open the app", async () => {
  expect(
    await statusFor({
      Host: "localhost:8787",
      "Sec-Fetch-Site": "cross-site",
      "Sec-Fetch-Mode": "navigate",
      "Sec-Fetch-Dest": "document",
    }),
  ).toBe(200);
});

test("localOnly rejects the app inside another site's frame", async () => {
  expect(
    await statusFor({
      Host: "localhost:8787",
      "Sec-Fetch-Site": "cross-site",
      "Sec-Fetch-Mode": "navigate",
      "Sec-Fetch-Dest": "iframe",
    }),
  ).toBe(403);
});
