import { expect, test, vi } from "vitest";
import { auraUrl, openAura, parseAuraMessage } from "./aura";
import { stubWebSocket } from "./test-socket";

const metadata =
  '{"type":"Metadata","request_id":"01a117f7-9ebb-7c71-becd-579b5dea17d1","model_name":"aura-2-diana-es","model_version":"2025-10-07.3","model_uuid":"03b8904c-1dc1-4b15-b021-e5fa7af02a61","additional_model_uuids":["c053c7a8-7317-4de8-8a50-7e01c54e7ba9","04355c1e-8148-478d-9f6c-6a6c54ec3591"]}';
const flushed = '{"type":"Flushed","sequence_id":2}';
const cleared = '{"type":"Cleared","sequence_id":0}';

function openTestAura() {
  const lastWebSocket = stubWebSocket();
  const onMessage = vi.fn();
  const onAudio = vi.fn();
  const aura = openAura("/api/deepgram/speak", {
    onMessage,
    onAudio,
    onClose: vi.fn(),
  });
  return { aura, webSocket: lastWebSocket(), onMessage, onAudio };
}

test("the speak URL carries the voice, the audio format and the speed", () => {
  expect(auraUrl({ voice: "aura-2-diana-es", speed: 0.9 })).toBe(
    "/api/deepgram/speak?model=aura-2-diana-es&encoding=linear16&sample_rate=24000&speed=0.9",
  );
});

test("the speak URL leaves out the speed when the language has no speed control", () => {
  expect(auraUrl({ voice: "aura-2-agathe-fr", speed: null })).toBe(
    "/api/deepgram/speak?model=aura-2-agathe-fr&encoding=linear16&sample_rate=24000",
  );
});

test("Metadata, Flushed and Cleared parse down to their type", () => {
  expect([metadata, flushed, cleared].map(parseAuraMessage)).toEqual([
    { type: "Metadata" },
    { type: "Flushed" },
    { type: "Cleared" },
  ]);
});

test("a Warning keeps its description", () => {
  const warning =
    '{"type":"Warning","description":"Too many Flush messages, so this one was ignored."}';

  expect(parseAuraMessage(warning)).toEqual({
    type: "Warning",
    description: "Too many Flush messages, so this one was ignored.",
  });
});

test("speak, flush and clear go out as JSON text", () => {
  const { aura, webSocket } = openTestAura();
  webSocket.simulateOpen();

  aura.speak("¿Qué te gustaría pedir hoy?");
  aura.flush();
  aura.clear();

  expect(webSocket.sent).toEqual([
    '{"type":"Speak","text":"¿Qué te gustaría pedir hoy?"}',
    '{"type":"Flush"}',
    '{"type":"Clear"}',
  ]);
});

test("binary frames reach onAudio as samples and text frames reach onMessage", () => {
  const { webSocket, onMessage, onAudio } = openTestAura();
  webSocket.simulateOpen();

  webSocket.simulateMessage(metadata);
  webSocket.simulateMessage(Int16Array.of(-32768, -1, 0, 32767).buffer);
  webSocket.simulateMessage(flushed);

  expect(onAudio).toHaveBeenCalledExactlyOnceWith(Int16Array.of(-32768, -1, 0, 32767));
  expect(onMessage.mock.calls).toEqual([[{ type: "Metadata" }], [{ type: "Flushed" }]]);
});
