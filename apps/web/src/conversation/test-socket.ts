import { vi } from "vitest";

export class FakeWebSocket extends EventTarget {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;

  readyState = FakeWebSocket.CONNECTING;
  binaryType: BinaryType = "blob";
  readonly sent: (string | ArrayBufferView)[] = [];
  closeCode: number | undefined;

  send(frame: string | ArrayBufferView) {
    if (this.readyState === FakeWebSocket.CONNECTING) {
      throw new DOMException("Still in CONNECTING state.", "InvalidStateError");
    }
    this.sent.push(frame);
  }

  close(code?: number) {
    this.closeCode = code;
    this.readyState = FakeWebSocket.CLOSING;
  }

  simulateOpen() {
    this.readyState = FakeWebSocket.OPEN;
    this.dispatchEvent(new Event("open"));
  }

  simulateMessage(data: string | ArrayBuffer) {
    const delivered =
      typeof data === "string" || this.binaryType === "arraybuffer" ? data : new Blob([data]);
    this.dispatchEvent(new MessageEvent("message", { data: delivered }));
  }

  simulateClose(code: number, reason: string) {
    this.readyState = FakeWebSocket.CLOSED;
    this.dispatchEvent(new CloseEvent("close", { code, reason }));
  }
}

export function stubWebSocket(): () => FakeWebSocket {
  const opened: FakeWebSocket[] = [];
  vi.stubGlobal(
    "WebSocket",
    class extends FakeWebSocket {
      constructor() {
        super();
        opened.push(this);
      }
    },
  );
  return () => {
    const socket = opened.at(-1);
    if (socket === undefined) {
      throw new Error("No WebSocket has been opened");
    }
    return socket;
  };
}
