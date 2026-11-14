import { afterEach, beforeEach, describe, expect, jest, test } from "bun:test";
import type { ServerWebSocket } from "bun";
import { allowedQuery, browserClose, relaySockets } from "./deepgram-relay";
import { expectError, get, localHeaders, testApp } from "./test-app";

const apiKey = "deepgram-test-key";

function startDeepgram() {
  const handshake = Promise.withResolvers<Request>();
  const accepted = Promise.withResolvers<void>();
  const connected = Promise.withResolvers<ServerWebSocket>();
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
    },
  });
  return {
    url: `ws://127.0.0.1:${fake.port}`,
    stop: () => fake.stop(true),
    handshake: handshake.promise,
    accept: () => accepted.resolve(),
    connected: connected.promise,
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

describe("allowedQuery", () => {
  test("keeps only the allowed parameters, repeats included", () => {
    const query = new URLSearchParams(
      "model=flux-general-en&token=secret&language_hint=en&language_hint=es",
    );

    expect(allowedQuery(query, ["model", "language_hint"]).toString()).toBe(
      "model=flux-general-en&language_hint=en&language_hint=es",
    );
  });
});

describe("browserClose", () => {
  test.each([
    [1005, 1000],
    [1006, 1014],
    [1015, 1014],
  ])("%i becomes %i, with the upstream code as the reason", (code, sent) => {
    expect(browserClose({ code, reason: "gone" })).toEqual({
      code: sent,
      reason: `upstream ${code}`,
    });
  });

  test("other codes pass through with their reason", () => {
    expect(browserClose({ code: 1011, reason: "Internal error" })).toEqual({
      code: 1011,
      reason: "Internal error",
    });
  });
});

describe("relay", () => {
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
  ])("$endpoint sends the key and only the allowed query", async ({ endpoint, path, query }) => {
    connectBrowser(`/api/deepgram/${endpoint}?${query}&keyterm=triolingo&mip_opt_out=true`);

    const request = await deepgram.handshake;
    const url = new URL(request.url);

    expect(request.headers.get("authorization")).toBe(`Token ${apiKey}`);
    expect(url.pathname).toBe(path);
    expect(url.search).toBe(`?${query}`);
  });

  test("holds browser frames until Deepgram accepts", async () => {
    const browser = connectBrowser("/api/deepgram/listen");
    const echoes = nextMessages(browser.socket, 2);
    await browser.opened;
    await deepgram.handshake;

    browser.socket.send("hello");
    browser.socket.send(new Uint8Array([1, 2, 3]));
    deepgram.accept();

    expect(await echoes).toEqual(["hello", new Uint8Array([1, 2, 3]).buffer]);
  });

  test("closes the browser with 1000 when Deepgram ends with 1005", async () => {
    deepgram.accept();
    const browser = connectBrowser("/api/deepgram/listen");
    const upstream = await deepgram.connected;

    upstream.close(1005);

    expect(await browser.closed).toEqual({ code: 1000, reason: "upstream 1005" });
  });

  test("aborts the handshake when the browser leaves first", async () => {
    const browser = connectBrowser("/api/deepgram/listen");
    await browser.opened;
    const request = await deepgram.handshake;
    const aborted = new Promise((resolve) => request.signal.addEventListener("abort", resolve));

    browser.socket.close();

    await aborted;
    expect(request.signal.aborted).toBe(true);
  });

  test("closes with 1014 if Deepgram takes over 10 s", async () => {
    jest.useFakeTimers();
    const browser = connectBrowser("/api/deepgram/speak");
    await browser.opened;
    await deepgram.handshake;

    jest.advanceTimersByTime(10_000);

    expect(await browser.closed).toEqual({ code: 1014, reason: "upstream timeout" });
  });

  test("stays open past the connect timeout once Deepgram accepts", async () => {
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

  test("closes with 1014 when Deepgram is unreachable", async () => {
    await deepgram.stop();

    const browser = connectBrowser("/api/deepgram/listen");

    expect(await browser.closed).toEqual({ code: 1014, reason: "upstream error" });
  });

  test("503 without a Deepgram key", async () => {
    const response = await get(testApp(), "/api/deepgram/speak");

    await expectError(response, 503, "Deepgram key is not configured");
  });

  test("426 without a WebSocket upgrade", async () => {
    const response = await fetch(`http://127.0.0.1:${relay.port}/api/deepgram/listen`, {
      headers: localHeaders,
    });

    expect(response.headers.get("upgrade")).toBe("websocket");
    await expectError(response, 426, "Expected a WebSocket upgrade");
  });
});
