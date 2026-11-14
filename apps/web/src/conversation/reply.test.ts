import { afterEach, describe, expect, test, vi } from "vitest";
import type { ReplyInput } from "./machine";
import { replyActor } from "./reply";
import { startActor } from "./test-actor";

const input: ReplyInput = {
  sessionId: "5e2b7c91-0d4f-4a63-b8e1-3c9a6f2d7b05",
  language: "es",
  request: { learnerTurns: [], wrapUp: false },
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

describe("replyActor", () => {
  test("sends each sentence as soon as it is complete", async () => {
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

  test.each([
    ["sends the rest, trimmed", ["¡Claro! Nos vemos", " mañana "], ["¡Claro!", "Nos vemos mañana"]],
    ["adds no empty sentence after a line break", ["¡Hasta mañana!\n"], ["¡Hasta mañana!"]],
  ])("done %s, then REPLY_DONE", async (_, deltas, sentences) => {
    respondWith(
      async () =>
        new Response(
          eventData([...deltas.map((text) => ({ type: "delta", text })), { type: "done" }]),
        ),
    );
    const { sentBack } = startActor(replyActor, input);

    await vi.waitFor(() =>
      expect(sentBack).toEqual([...sentences.map(sentence), { type: "REPLY_DONE" }]),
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
    ["a network error", () => Promise.reject(new TypeError("Failed to fetch"))],
  ])("%s sends REPLY_FAILED once", async (_failure, respond) => {
    respondWith(respond);
    const { sentBack } = startActor(replyActor, input);

    await vi.waitFor(() => expect(sentBack).toEqual([{ type: "REPLY_FAILED" }]));
  });

  test("stopping aborts the request and sends nothing more", async () => {
    const fetchSpy = streamOpenEnded([{ type: "delta", text: "¡Claro! Me encanta" }]);
    const { sentBack, stop } = startActor(replyActor, input);
    await vi.waitFor(() => expect(sentBack).toEqual([sentence("¡Claro!")]));

    stop();

    expect(fetchSpy.mock.lastCall?.[1]?.signal?.aborted).toBe(true);
    expect(sentBack).toEqual([sentence("¡Claro!")]);
  });
});
