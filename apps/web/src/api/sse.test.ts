import { describe, expect, test, vi } from "vitest";
import { readEventData } from "./sse";

const encoder = new TextEncoder();

function bodyOf(chunks: Uint8Array[]): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(chunk);
      }
      controller.close();
    },
  });
}

function textBody(text: string): ReadableStream<Uint8Array> {
  return bodyOf([encoder.encode(text)]);
}

describe("readEventData", () => {
  test("reads events delivered one byte at a time", async () => {
    const wire =
      'data: {"type":"delta","text":"¿Qué tal?"}\r\n\r\ndata: {"type":"delta","text":" Café, José."}\n\n';
    const body = bodyOf(Array.from(encoder.encode(wire), (byte) => Uint8Array.of(byte)));

    await expect(Array.fromAsync(readEventData(body))).resolves.toEqual([
      '{"type":"delta","text":"¿Qué tal?"}',
      '{"type":"delta","text":" Café, José."}',
    ]);
  });

  test.each([
    ["joins data lines, trimming one space", "data: a\ndata:b\ndata:  c\n\n", ["a\nb\n c"]],
    ["skips comments and other fields", ": ping\n\nevent: x\nid: 7\ndata: hello\n\n", ["hello"]],
    ["drops a cut-off event", "data: complete\n\ndata: cut off\n", ["complete"]],
  ])("%s", async (_, wire, events) => {
    await expect(Array.fromAsync(readEventData(textBody(wire)))).resolves.toEqual(events);
  });

  test("cancels the body when the reader stops early", async () => {
    const cancel = vi.fn();
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode("data: first\n\ndata: second\n\n"));
      },
      cancel,
    });
    const events = readEventData(body);

    await expect(events.next()).resolves.toEqual({ done: false, value: "first" });
    await events.return(undefined);

    expect(cancel).toHaveBeenCalledOnce();
  });
});
