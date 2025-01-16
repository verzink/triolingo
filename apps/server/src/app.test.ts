import { expect, test } from "bun:test";
import { healthSchema } from "@triolingo/shared/health";
import { app } from "./app";

test("GET /api/health responds 200 with a valid health payload", async () => {
  const response = await app.request("/api/health");

  expect(response.status).toBe(200);
  expect(healthSchema.safeParse(await response.json()).success).toBe(true);
});

test("an unknown /api path responds 404", async () => {
  const response = await app.request("/api/unknown");

  expect(response.status).toBe(404);
});
