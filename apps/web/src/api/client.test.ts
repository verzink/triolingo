import { afterEach, expect, test, vi } from "vitest";
import * as z from "zod";
import { ApiError, fetchJson } from "./client";

const noteSchema = z.object({ text: z.string(), pinned: z.boolean().default(false) });

afterEach(() => {
  vi.restoreAllMocks();
});

function respondWith(response: Response) {
  return vi.spyOn(globalThis, "fetch").mockResolvedValue(response);
}

test("requests the path and returns the body parsed by the schema", async () => {
  const fetchSpy = respondWith(Response.json({ text: "Buy milk" }));
  const { signal } = new AbortController();

  await expect(fetchJson("/api/notes/1", noteSchema, { signal })).resolves.toEqual({
    text: "Buy milk",
    pinned: false,
  });
  expect(fetchSpy).toHaveBeenCalledWith("/api/notes/1", { signal });
});

test("throws the server's error message along with the status", async () => {
  respondWith(Response.json({ error: "Note not found" }, { status: 404, statusText: "Not Found" }));

  await expect(fetchJson("/api/notes/1", noteSchema)).rejects.toThrow(
    new ApiError(404, "Note not found"),
  );
});

test("falls back to the status text when the error body is not JSON", async () => {
  respondWith(new Response("upstream unavailable", { status: 502, statusText: "Bad Gateway" }));

  await expect(fetchJson("/api/notes/1", noteSchema)).rejects.toThrow(
    new ApiError(502, "Bad Gateway"),
  );
});

test("throws when the body does not match the schema", async () => {
  respondWith(Response.json({ text: 42 }));

  await expect(fetchJson("/api/notes/1", noteSchema)).rejects.toBeInstanceOf(z.ZodError);
});
