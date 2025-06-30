import type { ReplyEvent, ReplyRequest } from "@triolingo/shared/reply";
import { afterEach, expect, test, vi } from "vitest";
import * as z from "zod";
import { ApiError } from "./client";
import { streamReply } from "./reply";

const sessionId = "6f1d2c3b-8a4e-4b7f-9c2d-1e5a7b9c0d3f";

const request: ReplyRequest = {
  learnerTurns: [
    { text: "Fui a la playa ayer.", atMs: 5200, startMs: 3100, endMs: 4900, trigger: "model" },
  ],
  wrapUp: false,
};

afterEach(() => {
  vi.restoreAllMocks();
});

function respondWith(response: Response) {
  return vi.spyOn(globalThis, "fetch").mockResolvedValue(response);
}

function eventStream(events: unknown[]): Response {
  return new Response(events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(""));
}

function readReply(signal = new AbortController().signal) {
  return Array.fromAsync(streamReply(sessionId, request, signal));
}

test("posts the request as JSON and yields the parsed events in order", async () => {
  const events: ReplyEvent[] = [
    { type: "delta", text: "¡Qué bien!" },
    { type: "delta", text: " ¿Con quién?" },
    { type: "done", turnId: 12, text: "¡Qué bien! ¿Con quién?" },
  ];
  const fetchSpy = respondWith(eventStream(events));
  const { signal } = new AbortController();

  await expect(readReply(signal)).resolves.toEqual(events);
  expect(fetchSpy).toHaveBeenCalledWith(`/api/sessions/${sessionId}/reply`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request),
    signal,
  });
});

test("throws the server's error message along with the status", async () => {
  respondWith(
    Response.json({ error: "Session is not live" }, { status: 409, statusText: "Conflict" }),
  );

  await expect(readReply()).rejects.toThrow(new ApiError(409, "Session is not live"));
});

test("throws when an event does not match the schema", async () => {
  respondWith(eventStream([{ type: "done", text: "¡Qué bien!" }]));

  await expect(readReply()).rejects.toBeInstanceOf(z.ZodError);
});
