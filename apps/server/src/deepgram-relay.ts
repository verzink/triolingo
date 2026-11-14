import type { Server, WebSocketHandler } from "bun";
import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";

export const deepgramUrl = "wss://api.deepgram.com";

const endpoints = {
  listen: {
    path: "/v2/listen",
    params: [
      "model",
      "encoding",
      "sample_rate",
      "eot_threshold",
      "eot_timeout_ms",
      "language_hint",
    ],
  },
  speak: {
    path: "/v1/speak",
    params: ["model", "encoding", "sample_rate", "speed"],
  },
} as const;

// 1005, 1006 and 1015 are reserved and can't go in a close frame.
// See docs/adr/0001-deepgram-through-a-local-relay.md.
const replacementCodes = new Map([
  [1005, 1000],
  [1006, 1014],
  [1015, 1014],
]);

type Close = { code: number; reason: string };

type RelayConnection = {
  url: URL;
  apiKey: string;
  pending: (string | Buffer)[];
  upstream?: WebSocket;
};

export function allowedQuery(query: URLSearchParams, names: readonly string[]): URLSearchParams {
  return new URLSearchParams([...query].filter(([name]) => names.includes(name)));
}

export function browserClose({ code, reason }: Close): Close {
  const replacement = replacementCodes.get(code);
  return replacement === undefined
    ? { code, reason }
    : { code: replacement, reason: `upstream ${code}` };
}

export const relaySockets: WebSocketHandler<RelayConnection> = {
  open(browser) {
    const { url, apiKey, pending } = browser.data;
    const upstream = new WebSocket(url, { headers: { Authorization: `Token ${apiKey}` } });
    const connectTimer = setTimeout(() => browser.close(1014, "upstream timeout"), 10_000);
    upstream.binaryType = "arraybuffer";
    upstream.addEventListener("open", () => {
      clearTimeout(connectTimer);
      for (const frame of pending.splice(0)) {
        upstream.send(frame);
      }
    });
    upstream.addEventListener("message", ({ data }) => {
      if (typeof data === "string" || data instanceof ArrayBuffer) {
        browser.send(data);
      }
    });
    upstream.addEventListener("error", () => browser.close(1014, "upstream error"));
    upstream.addEventListener("close", (event) => {
      clearTimeout(connectTimer);
      const { code, reason } = browserClose(event);
      browser.close(code, reason);
    });
    browser.data.upstream = upstream;
  },
  message(browser, frame) {
    const { upstream, pending } = browser.data;
    if (upstream?.readyState === WebSocket.OPEN) {
      upstream.send(frame);
    } else {
      pending.push(frame);
    }
  },
  close(browser) {
    browser.data.upstream?.close();
  },
};

export function createDeepgramRelay(apiKey: string | null, baseUrl: string) {
  return (endpoint: keyof typeof endpoints) =>
    (context: Context<{ Bindings: Server<RelayConnection> }>) => {
      if (apiKey === null) {
        throw new HTTPException(503, { message: "Deepgram key is not configured" });
      }
      const { path, params } = endpoints[endpoint];
      const url = new URL(path, baseUrl);
      url.search = allowedQuery(new URL(context.req.url).searchParams, params).toString();
      if (!context.env.upgrade(context.req.raw, { data: { url, apiKey, pending: [] } })) {
        return context.json({ error: "Expected a WebSocket upgrade" }, 426, {
          Upgrade: "websocket",
        });
      }
      return context.body(null);
    };
}
