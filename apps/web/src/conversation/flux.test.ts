import { describe, expect, test, vi } from "vitest";
import { fluxUrl, openFlux, parseFluxMessage } from "./flux";
import recordedTurn from "./flux.fixture.jsonl?raw";
import { stubWebSocket } from "./test-socket";

const recordedMessages = recordedTurn.trim().split("\n");

const connected =
  '{"type":"Connected","request_id":"01a117f2-9ada-7261-a8f8-7105f35745b3","sequence_id":0}';

const configureSuccess =
  '{"type":"ConfigureSuccess","request_id":"01a117f3-c424-7240-b0f9-66181e452083","thresholds":{"eot_threshold":0.8,"eager_eot_threshold":null,"eot_timeout_ms":1000},"keyterms":[],"profanity_filter":false,"redact_usage":false,"numerals":false,"sequence_id":2}';

function openTestFlux() {
  const lastWebSocket = stubWebSocket();
  const onMessage = vi.fn();
  const flux = openFlux("/api/deepgram/listen", { onMessage, onClose: vi.fn() });
  return { flux, webSocket: lastWebSocket(), onMessage };
}

describe("fluxUrl", () => {
  const flux = {
    model: "flux-general-multi",
    languageHint: "es",
    eotThreshold: 0.8,
    eotTimeoutMs: 7000,
  } as const;

  test("carries the model, audio format and end-of-turn settings", () => {
    expect(fluxUrl(flux)).toBe(
      "/api/deepgram/listen?model=flux-general-multi&encoding=linear16&sample_rate=16000&eot_threshold=0.8&eot_timeout_ms=7000&language_hint=es",
    );
  });

  test("leaves out the language hint for English", () => {
    expect(fluxUrl({ ...flux, languageHint: null })).not.toContain("language_hint");
  });
});

describe("parseFluxMessage", () => {
  test("parses a recorded turn", () => {
    const messages = recordedMessages.map(parseFluxMessage);
    const events = messages.map((message) =>
      message?.type === "TurnInfo" ? message.event : message?.type,
    );
    const endOfTurn = messages.find(
      (message) => message?.type === "TurnInfo" && message.event === "EndOfTurn",
    );

    expect(events.join(" ")).toBe(
      "Connected Update Update StartOfTurn Update Update EndOfTurn Update",
    );
    expect(endOfTurn).toMatchObject({
      transcript: "When I was a child, I always wanted to.",
      trigger: "model",
    });
    expect(endOfTurn).toHaveProperty("words.length", 9);
    expect(endOfTurn).toHaveProperty("words.0", { word: "When", start: 0.48, end: 0.64 });
    expect(endOfTurn).toHaveProperty("words.8", { word: "to.", start: 2.8, end: 3.2 });
  });

  test("an unknown trigger doesn't stop an EndOfTurn from parsing", () => {
    const endOfTurn =
      '{"type":"TurnInfo","event":"EndOfTurn","transcript":"Yes.","words":[{"word":"Yes.","confidence":0.98,"start":3.6,"end":3.92}],"trigger":"vad"}';

    expect(parseFluxMessage(endOfTurn)).toEqual({
      type: "TurnInfo",
      event: "EndOfTurn",
      transcript: "Yes.",
      words: [{ word: "Yes.", start: 3.6, end: 3.92 }],
    });
  });

  test.each([
    ["a ConfigureSuccess", configureSuccess],
    ["a TurnResumed", '{"type":"TurnInfo","event":"TurnResumed","transcript":"Hi","words":[]}'],
    ["malformed JSON", '{"type":"Connected"'],
  ])("returns null for %s", (_kind, text) => {
    expect(parseFluxMessage(text)).toBeNull();
  });
});

test("openFlux sends audio, passes on parsed messages", () => {
  const { flux, webSocket, onMessage } = openTestFlux();
  const chunk = Int16Array.of(0, 1200, -1200);
  webSocket.simulateOpen();

  flux.sendAudio(chunk);
  webSocket.simulateMessage(connected);
  webSocket.simulateMessage(configureSuccess);

  expect(webSocket.sent).toEqual([chunk]);
  expect(onMessage).toHaveBeenCalledExactlyOnceWith({ type: "Connected" });
});
