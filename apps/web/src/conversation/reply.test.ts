import { afterEach, expect, test, vi } from "vitest";
import type { ReplyInput } from "./machine";
import { replyActor } from "./reply";
import { startActor } from "./test-actor";

const input: ReplyInput = {
  sessionId: "5e2b7c91-0d4f-4a63-b8e1-3c9a6f2d7b05",
  language: "es",
  request: {
    learnerTurns: [
      { text: "Ayer fui a la playa.", atMs: 4100, startMs: 2300, endMs: 3900, trigger: "model" },
    ],
    wrapUp: false,
  },
};

afterEach(() => {
  vi.restoreAllMocks();
});

function eventData(events: unknown[]): string {
  return events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join("");
}

function respondWith(respond: () => Promise<Response>) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(respond);
}

function streamOpenEnded(events: unknown[]) {
  const body = new ReadableStream<Uint8Array>({
    start: (controller) => controller.enqueue(new TextEncoder().encode(eventData(events))),
  });
  return respondWith(async () => new Response(body));
}

function sentence(text: string) {
  return { type: "REPLY_SENTENCE", text };
}

test("sends each sentence as soon as it is complete, even when it spans deltas", async () => {
  const fetchSpy = streamOpenEnded([
    { type: "delta", text: "¡Qué bien! ¿Fuiste" },
    { type: "delta", text: " con amigos? Cuén" },
    { type: "delta", text: "tame más" },
  ]);
  const { sentBack } = startActor(replyActor, input);

  await vi.waitFor(() =>
    expect(sentBack).toEqual([sentence("¡Qué bien!"), sentence("¿Fuiste con amigos?")]),
  );
  expect(fetchSpy).toHaveBeenCalledWith(
    `/api/sessions/${input.sessionId}/reply`,
    expect.objectContaining({ body: JSON.stringify(input.request) }),
  );
});

test("done sends the rest of the reply, trimmed, and then REPLY_DONE", async () => {
  respondWith(
    async () =>
      new Response(
        eventData([
          { type: "delta", text: "¡Claro! Nos vemos" },
          { type: "delta", text: " mañana " },
          { type: "done", turnId: 4, text: "¡Claro! Nos vemos mañana" },
        ]),
      ),
  );
  const { sentBack } = startActor(replyActor, input);

  await vi.waitFor(() =>
    expect(sentBack).toEqual([
      sentence("¡Claro!"),
      sentence("Nos vemos mañana"),
      { type: "REPLY_DONE" },
    ]),
  );
});

test("done sends no empty sentence when the reply ended on a line break", async () => {
  respondWith(
    async () =>
      new Response(
        eventData([
          { type: "delta", text: "¡Hasta mañana!\n" },
          { type: "done", turnId: 4, text: "¡Hasta mañana!" },
        ]),
      ),
  );
  const { sentBack } = startActor(replyActor, input);

  await vi.waitFor(() =>
    expect(sentBack).toEqual([sentence("¡Hasta mañana!"), { type: "REPLY_DONE" }]),
  );
});

test.each<[string, () => Promise<Response>]>([
  [
    "an error event",
    async () =>
      new Response(
        eventData([
          { type: "delta", text: "Pues" },
          { type: "error", message: "The partner could not reply" },
        ]),
      ),
  ],
  [
    "a stream that ends without done",
    async () => new Response(eventData([{ type: "delta", text: "Pues" }])),
  ],
  ["an error status", async () => Response.json({ error: "Session is not live" }, { status: 409 })],
  ["a network error", () => Promise.reject(new TypeError("Failed to fetch"))],
  ["a malformed event", async () => new Response(eventData([{ type: "delta" }]))],
])("%s sends REPLY_FAILED once", async (_failure, respond) => {
  respondWith(respond);
  const { sentBack } = startActor(replyActor, input);

  await vi.waitFor(() => expect(sentBack).toEqual([{ type: "REPLY_FAILED" }]));
});

test("stopping the actor aborts the request and sends nothing more", async () => {
  const fetchSpy = streamOpenEnded([{ type: "delta", text: "¡Claro! Me encanta" }]);
  const { sentBack, stop } = startActor(replyActor, input);
  await vi.waitFor(() => expect(sentBack).toEqual([sentence("¡Claro!")]));

  stop();

  expect(fetchSpy.mock.lastCall?.[1]?.signal?.aborted).toBe(true);
  expect(sentBack).toEqual([sentence("¡Claro!")]);
});
