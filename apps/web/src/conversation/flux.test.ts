import { expect, test, vi } from "vitest";
import { fluxUrl, openFlux, parseFluxMessage } from "./flux";
import recordedTurn from "./flux.fixture.jsonl?raw";
import { stubWebSocket } from "./test-socket";

const recordedMessages = recordedTurn.trim().split("\n");

const connected =
  '{"type":"Connected","request_id":"01a117f2-9ada-7261-a8f8-7105f35745b3","sequence_id":0}';

const configureSuccess =
  '{"type":"ConfigureSuccess","request_id":"01a117f3-c424-7240-b0f9-66181e452083","thresholds":{"eot_threshold":0.8,"eager_eot_threshold":null,"eot_timeout_ms":1000},"keyterms":[],"profanity_filter":false,"redact_usage":false,"numerals":false,"sequence_id":2}';

const warning =
  '{"type":"Warning","request_id":"01a117f4-2a8c-73c3-87e2-810bd103b975","code":"FORCE_END_TURN_NO_ACTIVE_TURN","description":"Received ForceEndTurn while no turn was active; the request was ignored.","sequence_id":2}';

test("the listen URL carries the model, the audio format and the end-of-turn settings", () => {
  const flux = {
    model: "flux-general-multi",
    languageHint: "es",
    eotThreshold: 0.8,
    eotTimeoutMs: 7000,
  } as const;

  expect(fluxUrl(flux)).toBe(
    "/api/deepgram/listen?model=flux-general-multi&encoding=linear16&sample_rate=16000&eot_threshold=0.8&eot_timeout_ms=7000&language_hint=es",
  );
});

test("the listen URL leaves out the language hint for English", () => {
  const flux = {
    model: "flux-general-en",
    languageHint: null,
    eotThreshold: 0.7,
    eotTimeoutMs: 5000,
  } as const;

  expect(fluxUrl(flux)).toBe(
    "/api/deepgram/listen?model=flux-general-en&encoding=linear16&sample_rate=16000&eot_threshold=0.7&eot_timeout_ms=5000",
  );
});

test("every message of a recorded turn parses", () => {
  const events = recordedMessages.map((text) => {
    const message = parseFluxMessage(text);
    return message?.type === "TurnInfo" ? message.event : message?.type;
  });

  expect(events).toEqual([
    "Connected",
    "Update",
    "Update",
    "StartOfTurn",
    "Update",
    "Update",
    "EndOfTurn",
    "Update",
  ]);
});

test("an EndOfTurn keeps its transcript, word timings and trigger and drops the rest", () => {
  expect(recordedMessages.map(parseFluxMessage)).toContainEqual({
    type: "TurnInfo",
    event: "EndOfTurn",
    transcript: "When I was a child, I always wanted to.",
    words: [
      { word: "When", start: 0.48, end: 0.64 },
      { word: "I", start: 0.56, end: 0.88 },
      { word: "was", start: 0.88, end: 1.04 },
      { word: "a", start: 1.04, end: 1.2 },
      { word: "child,", start: 1.2, end: 1.6 },
      { word: "I", start: 1.6, end: 2.08 },
      { word: "always", start: 2.08, end: 2.4 },
      { word: "wanted", start: 2.4, end: 2.8 },
      { word: "to.", start: 2.8, end: 3.2 },
    ],
    trigger: "model",
  });
});

test("an EndOfTurn whose trigger is new to us still ends the turn", () => {
  const endOfTurn =
    '{"type":"TurnInfo","event":"EndOfTurn","turn_index":1,"audio_window_start":3.2,"audio_window_end":4.4,"transcript":"Yes.","words":[{"word":"Yes.","confidence":0.98,"start":3.6,"end":3.92}],"end_of_turn_confidence":0.9,"trigger":"vad"}';

  expect(parseFluxMessage(endOfTurn)).toEqual({
    type: "TurnInfo",
    event: "EndOfTurn",
    transcript: "Yes.",
    words: [{ word: "Yes.", start: 3.6, end: 3.92 }],
  });
});

test("a fatal Error keeps its description", () => {
  const error =
    '{"type":"Error","sequence_id":7,"code":"INTERNAL_SERVER_ERROR","description":"Internal server error."}';

  expect(parseFluxMessage(error)).toEqual({ type: "Error", description: "Internal server error." });
});

test.each([
  ["a ConfigureSuccess", configureSuccess],
  ["a Warning", warning],
  [
    "a TurnResumed",
    '{"type":"TurnInfo","event":"TurnResumed","turn_index":0,"audio_window_start":0,"audio_window_end":1.2,"transcript":"Hi I need to cancel my subscription please","words":[],"end_of_turn_confidence":0.1}',
  ],
  ["malformed JSON", '{"type":"Connected"'],
])("%s gives null", (_kind, text) => {
  expect(parseFluxMessage(text)).toBeNull();
});

test("audio goes out as binary frames and only messages that parse reach onMessage", () => {
  const lastWebSocket = stubWebSocket();
  const onMessage = vi.fn();
  const flux = openFlux("/api/deepgram/listen", { onMessage, onClose: vi.fn() });
  const webSocket = lastWebSocket();
  const chunk = Int16Array.of(0, 1200, -1200);

  webSocket.simulateOpen();
  flux.sendAudio(chunk);
  webSocket.simulateMessage(connected);
  webSocket.simulateMessage(configureSuccess);

  expect(webSocket.sent).toEqual([chunk]);
  expect(onMessage).toHaveBeenCalledExactlyOnceWith({ type: "Connected" });
});
