import { expect, test, vi } from "vitest";
import { openSocket, socketUrl } from "./socket";
import { stubWebSocket } from "./test-socket";

function openTestSocket() {
  const lastWebSocket = stubWebSocket();
  const onClose = vi.fn();
  const socket = openSocket("ws://localhost:5173/api/deepgram/listen", {
    onText: vi.fn(),
    onBinary: vi.fn(),
    onClose,
  });
  return { socket, webSocket: lastWebSocket(), onClose };
}

test("socket URLs point at the page's own host, over wss when the page uses https", () => {
  const params = { model: "flux-general-en" };

  expect(
    socketUrl({ protocol: "http:", host: "localhost:5173" }, "/api/deepgram/listen", params),
  ).toBe("ws://localhost:5173/api/deepgram/listen?model=flux-general-en");
  expect(
    socketUrl({ protocol: "https:", host: "triolingo.example" }, "/api/deepgram/listen", params),
  ).toBe("wss://triolingo.example/api/deepgram/listen?model=flux-general-en");
});

test("frames sent while the socket connects go out in order once it opens", () => {
  const { socket, webSocket } = openTestSocket();

  socket.send("first");
  socket.send(Uint8Array.of(2));
  webSocket.simulateOpen();
  socket.send("third");

  expect(webSocket.sent).toEqual(["first", Uint8Array.of(2), "third"]);
});

test("a close from the server reaches onClose with its code and reason", () => {
  const { webSocket, onClose } = openTestSocket();
  webSocket.simulateOpen();

  webSocket.simulateClose(1014, "upstream 1006");

  expect(onClose).toHaveBeenCalledExactlyOnceWith({ code: 1014, reason: "upstream 1006" });
});

test("close() closes with 1000 even before the socket opens and doesn't call onClose", () => {
  const { socket, webSocket, onClose } = openTestSocket();

  socket.close();
  webSocket.simulateClose(1006, "");

  expect(webSocket.closeCode).toBe(1000);
  expect(onClose).not.toHaveBeenCalled();
});
