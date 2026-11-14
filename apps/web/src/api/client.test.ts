import { afterEach, describe, expect, test, vi } from "vitest";
import * as z from "zod";
import { ApiError, fetchJson } from "./client";

const noteSchema = z.object({ text: z.string(), pinned: z.boolean().default(false) });

afterEach(() => {
  vi.restoreAllMocks();
});

function respondWith(response: Response) {
  return vi.spyOn(globalThis, "fetch").mockResolvedValue(response);
}

describe("fetchJson", () => {
  test("returns the body parsed by the schema", async () => {
    respondWith(Response.json({ text: "Buy milk" }));

    await expect(fetchJson("/api/notes/1", noteSchema)).resolves.toEqual({
      text: "Buy milk",
      pinned: false,
    });
  });

  test("throws the server's message with the status", async () => {
    respondWith(
      Response.json({ error: "Note not found" }, { status: 404, statusText: "Not Found" }),
    );

    await expect(fetchJson("/api/notes/1", noteSchema)).rejects.toThrow(
      new ApiError(404, "Note not found"),
    );
  });

  test("falls back to the status text when the error isn't JSON", async () => {
    respondWith(new Response("upstream unavailable", { status: 502, statusText: "Bad Gateway" }));

    await expect(fetchJson("/api/notes/1", noteSchema)).rejects.toThrow(
      new ApiError(502, "Bad Gateway"),
    );
  });

  test("rejects a body that doesn't match the schema", async () => {
    respondWith(Response.json({ text: 42 }));

    await expect(fetchJson("/api/notes/1", noteSchema)).rejects.toBeInstanceOf(z.ZodError);
  });
});
