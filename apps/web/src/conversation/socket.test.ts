import { expect, test, vi } from "vitest";
import { openSocket } from "./socket";
import { stubWebSocket } from "./test-socket";

function openTestSocket() {
  const lastWebSocket = stubWebSocket();
  const onClose = vi.fn();
  const socket = openSocket("/api/deepgram/listen", {
    onText: vi.fn(),
    onBinary: vi.fn(),
    onClose,
  });
  return { socket, webSocket: lastWebSocket(), onClose };
}

test("queues frames until the socket opens", () => {
  const { socket, webSocket } = openTestSocket();

  socket.send("first");
  socket.send(Uint8Array.of(2));
  webSocket.simulateOpen();
  socket.send("third");

  expect(webSocket.sent).toEqual(["first", Uint8Array.of(2), "third"]);
});

test("reports the code and reason of a server close", () => {
  const { webSocket, onClose } = openTestSocket();
  webSocket.simulateOpen();

  webSocket.simulateClose(1014, "upstream 1006");

  expect(onClose).toHaveBeenCalledExactlyOnceWith({ code: 1014, reason: "upstream 1006" });
});

test("close() uses code 1000 and isn't reported", () => {
  const { socket, webSocket, onClose } = openTestSocket();

  socket.close();
  webSocket.simulateClose(1006, "");

  expect(webSocket.closeCode).toBe(1000);
  expect(onClose).not.toHaveBeenCalled();
});
