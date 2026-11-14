import { afterEach, beforeEach, expect, jest, test } from "bun:test";
import type { ServerWebSocket } from "bun";
import { allowedQuery, browserClose, relaySockets } from "./deepgram-relay";
import { localHeaders, testApp } from "./test-app";

const apiKey = "deepgram-test-key";

function startDeepgram() {
  const handshake = Promise.withResolvers<Request>();
  const accepted = Promise.withResolvers<void>();
  const connected = Promise.withResolvers<ServerWebSocket>();
  const closed = Promise.withResolvers<number>();
  const fake = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(request, server) {
      handshake.resolve(request);
      await accepted.promise;
      return server.upgrade(request) ? undefined : new Response(null, { status: 400 });
    },
    websocket: {
      open(socket) {
        connected.resolve(socket);
      },
      message(socket, frame) {
        socket.send(frame);
      },
      close(_socket, code) {
        closed.resolve(code);
      },
    },
  });
  return {
    url: `ws://127.0.0.1:${fake.port}`,
    stop: () => fake.stop(true),
    handshake: handshake.promise,
    accept: () => accepted.resolve(),
    connected: connected.promise,
    closed: closed.promise,
  };
}

function startRelay(deepgramUrl: string) {
  return Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch: testApp({ deepgram: { apiKey, url: deepgramUrl } }).fetch,
    websocket: relaySockets,
  });
}

let deepgram: ReturnType<typeof startDeepgram>;
let relay: ReturnType<typeof startRelay>;

beforeEach(() => {
  deepgram = startDeepgram();
  relay = startRelay(deepgram.url);
});

afterEach(async () => {
  jest.useRealTimers();
  await Promise.all([relay.stop(true), deepgram.stop()]);
});

function connectBrowser(path: string) {
  const socket = new WebSocket(`ws://127.0.0.1:${relay.port}${path}`, {
    headers: { ...localHeaders, Origin: `http://${localHeaders.Host}` },
  });
  socket.binaryType = "arraybuffer";
  return {
    socket,
    opened: new Promise((resolve) => socket.addEventListener("open", resolve)),
    closed: new Promise<{ code: number; reason: string }>((resolve) =>
      socket.addEventListener("close", ({ code, reason }) => resolve({ code, reason })),
    ),
  };
}

function nextMessages(socket: WebSocket, count: number): Promise<unknown[]> {
  const messages: unknown[] = [];
  return new Promise((resolve) => {
    socket.addEventListener("message", (event) => {
      messages.push(event.data);
      if (messages.length === count) {
        resolve(messages);
      }
    });
  });
}

test("the query keeps only the allowed parameters, repeated ones included", () => {
  const query = new URLSearchParams(
    "model=flux-general-en&token=secret&language_hint=en&language_hint=es",
  );

  expect(allowedQuery(query, ["model", "language_hint"]).toString()).toBe(
    "model=flux-general-en&language_hint=en&language_hint=es",
  );
});

test("close codes that can't be sent become 1000 and 1014 with the upstream code as the reason", () => {
  expect(browserClose({ code: 1005, reason: "" })).toEqual({ code: 1000, reason: "upstream 1005" });
  expect(browserClose({ code: 1006, reason: "Connection ended" })).toEqual({
    code: 1014,
    reason: "upstream 1006",
  });
  expect(browserClose({ code: 1015, reason: "" })).toEqual({ code: 1014, reason: "upstream 1015" });
});

test("other close codes pass through with their reason", () => {
  expect(browserClose({ code: 1011, reason: "Internal error" })).toEqual({
    code: 1011,
    reason: "Internal error",
  });
});

test.each([
  {
    endpoint: "listen",
    path: "/v2/listen",
    query:
      "model=flux-general-en&encoding=linear16&sample_rate=16000&eot_threshold=0.7&eot_timeout_ms=5000&language_hint=en",
  },
  {
    endpoint: "speak",
    path: "/v1/speak",
    query: "model=aura-2-thalia-en&encoding=linear16&sample_rate=24000&speed=1.1",
  },
])(
  "the $endpoint relay calls Deepgram with the key and only the allowed query",
  async ({ endpoint, path, query }) => {
    connectBrowser(`/api/deepgram/${endpoint}?${query}&keyterm=triolingo&mip_opt_out=true`);

    const request = await deepgram.handshake;
    const url = new URL(request.url);

    expect(request.headers.get("authorization")).toBe(`Token ${apiKey}`);
    expect(url.pathname).toBe(path);
    expect(url.search).toBe(`?${query}`);
  },
);

test("frames sent before Deepgram accepts reach it in order once it does", async () => {
  const browser = connectBrowser("/api/deepgram/listen");
  const echoes = nextMessages(browser.socket, 2);
  await browser.opened;
  await deepgram.handshake;

  browser.socket.send("hello");
  browser.socket.send(new Uint8Array([1, 2, 3]));
  deepgram.accept();

  expect(await echoes).toEqual(["hello", new Uint8Array([1, 2, 3]).buffer]);
});

test("frames from Deepgram reach the browser unchanged", async () => {
  deepgram.accept();
  const browser = connectBrowser("/api/deepgram/speak");
  const received = nextMessages(browser.socket, 2);
  const upstream = await deepgram.connected;

  upstream.send('{"type":"Metadata"}');
  upstream.send(new Uint8Array([4, 5, 6]));

  expect(await received).toEqual(['{"type":"Metadata"}', new Uint8Array([4, 5, 6]).buffer]);
});

test("Deepgram closing without a status closes the browser with 1000", async () => {
  deepgram.accept();
  const browser = connectBrowser("/api/deepgram/listen");
  const upstream = await deepgram.connected;

  upstream.close(1005);

  expect(await browser.closed).toEqual({ code: 1000, reason: "upstream 1005" });
});

test("a browser closing before Deepgram accepts aborts the handshake", async () => {
  const browser = connectBrowser("/api/deepgram/listen");
  await browser.opened;
  const request = await deepgram.handshake;
  const aborted = new Promise((resolve) => request.signal.addEventListener("abort", resolve));

  browser.socket.close();

  await aborted;
  expect(request.signal.aborted).toBe(true);
});

test("closing the browser closes the Deepgram socket", async () => {
  deepgram.accept();
  const browser = connectBrowser("/api/deepgram/speak");
  const echo = nextMessages(browser.socket, 1);
  await browser.opened;
  browser.socket.send("hello");
  await echo;

  browser.socket.close();

  expect(await deepgram.closed).toBe(1000);
});

test("the browser closes with 1014 when Deepgram doesn't accept within 10 seconds", async () => {
  jest.useFakeTimers();
  const browser = connectBrowser("/api/deepgram/speak");
  await browser.opened;
  await deepgram.handshake;

  jest.advanceTimersByTime(10_000);

  expect(await browser.closed).toEqual({ code: 1014, reason: "upstream timeout" });
});

test("the relay stays open past the connect timeout once Deepgram accepts", async () => {
  jest.useFakeTimers();
  deepgram.accept();
  const browser = connectBrowser("/api/deepgram/speak");
  const echo = nextMessages(browser.socket, 1);
  await browser.opened;
  browser.socket.send("hello");
  await echo;

  jest.advanceTimersByTime(10_000);
  const later = nextMessages(browser.socket, 1);
  browser.socket.send("still here");

  expect(await Promise.race([later, browser.closed])).toEqual(["still here"]);
});

test("the browser closes with 1014 when Deepgram can't be reached", async () => {
  await deepgram.stop();

  const browser = connectBrowser("/api/deepgram/listen");

  expect(await browser.closed).toEqual({ code: 1014, reason: "upstream error" });
});

test("the relay rejects a foreign origin before upgrading", async () => {
  const app = testApp({ deepgram: { apiKey, url: deepgram.url } });

  const response = await app.request("/api/deepgram/listen", {
    headers: { ...localHeaders, Origin: "http://attacker.example" },
  });

  expect(response.status).toBe(403);
  expect(await response.json()).toEqual({ error: "Forbidden" });
});

test("the relay answers 503 when no Deepgram key is configured", async () => {
  const response = await testApp().request("/api/deepgram/speak", { headers: localHeaders });

  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({ error: "Deepgram key is not configured" });
});

test("a relay request without a WebSocket upgrade gets 426", async () => {
  const response = await fetch(`http://127.0.0.1:${relay.port}/api/deepgram/listen`, {
    headers: localHeaders,
  });

  expect(response.status).toBe(426);
  expect(response.headers.get("upgrade")).toBe("websocket");
  expect(await response.json()).toEqual({ error: "Expected a WebSocket upgrade" });
});
