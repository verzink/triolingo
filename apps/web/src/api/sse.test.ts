import { expect, test, vi } from "vitest";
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

test("yields each event when the body arrives one byte at a time", async () => {
  const wire =
    'data: {"type":"delta","text":"¿Qué tal?"}\r\n\r\ndata: {"type":"delta","text":" Café, José."}\n\n';
  const body = bodyOf(Array.from(encoder.encode(wire), (byte) => Uint8Array.of(byte)));

  await expect(Array.fromAsync(readEventData(body))).resolves.toEqual([
    '{"type":"delta","text":"¿Qué tal?"}',
    '{"type":"delta","text":" Café, José."}',
  ]);
});

test("joins the data lines of an event and drops one space after the colon", async () => {
  const body = textBody("data: first\ndata:second\ndata:  third\n\n");

  await expect(Array.fromAsync(readEventData(body))).resolves.toEqual(["first\nsecond\n third"]);
});

test("ignores comments and fields other than data", async () => {
  const body = textBody(": keep-alive\n\nevent: reply\nid: 7\nretry: 3000\ndata: hello\n\n");

  await expect(Array.fromAsync(readEventData(body))).resolves.toEqual(["hello"]);
});

test("drops an event the body ends before finishing", async () => {
  const body = textBody("data: complete\n\ndata: cut off\n");

  await expect(Array.fromAsync(readEventData(body))).resolves.toEqual(["complete"]);
});

test("cancels the body when the caller stops reading early", async () => {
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
