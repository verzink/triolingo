import type * as z from "zod";

export type PageLocation = Pick<Location, "protocol" | "host">;

export type SocketClose = { code: number; reason: string };

type Frame = string | ArrayBufferView<ArrayBuffer>;

export type Socket = {
  send(frame: Frame): void;
  close(): void;
};

export function socketUrl(
  page: PageLocation,
  path: string,
  params: Record<string, string>,
): string {
  const protocol = page.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${page.host}${path}?${new URLSearchParams(params).toString()}`;
}

export function openSocket(
  url: string,
  {
    onText,
    onBinary,
    onClose,
  }: {
    onText: (text: string) => void;
    onBinary: (data: ArrayBuffer) => void;
    onClose: (close: SocketClose) => void;
  },
): Socket {
  const socket = new WebSocket(url);
  const pending: Frame[] = [];
  const reportClose = ({ code, reason }: CloseEvent) => onClose({ code, reason });
  socket.binaryType = "arraybuffer";
  socket.addEventListener("open", () => {
    for (const frame of pending.splice(0)) {
      socket.send(frame);
    }
  });
  socket.addEventListener("message", ({ data }: MessageEvent<string | ArrayBuffer>) => {
    if (typeof data === "string") {
      onText(data);
    } else {
      onBinary(data);
    }
  });
  socket.addEventListener("close", reportClose);

  return {
    send(frame) {
      if (socket.readyState === WebSocket.CONNECTING) {
        pending.push(frame);
      } else {
        socket.send(frame);
      }
    },
    close() {
      socket.removeEventListener("close", reportClose);
      socket.close(1000);
    },
  };
}

export function parseMessage<Schema extends z.ZodType>(
  schema: Schema,
  text: string,
): z.output<Schema> | null {
  const parsed = schema.safeParse(parseJson(text));
  return parsed.success ? parsed.data : null;
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
