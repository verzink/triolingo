import { expect, test, vi } from "vitest";
import type { Microphone, openMicrophone } from "../audio/microphone";
import type { FluxMessage } from "./flux";
import { createListener } from "./listener";
import type { ListenerInput } from "./machine";
import { startActor } from "./test-actor";
import { stubWebSocket } from "./test-socket";

const input: ListenerInput = {
  flux: { model: "flux-general-multi", languageHint: "es", eotThreshold: 0.8, eotTimeoutMs: 7000 },
  microphoneId: "usb-mic",
};

const ready = { type: "LISTENER_READY" };
const speechStarted = { type: "SPEECH_STARTED" };
const stopRecording = { type: "STOP_RECORDING" } as const;
const connected: FluxMessage = { type: "Connected" };

type Word = { word: string; start: number; end: number };

function update(transcript: string): FluxMessage {
  return { type: "TurnInfo", event: "Update", transcript, words: [] };
}

function startOfTurn(transcript: string): FluxMessage {
  return { type: "TurnInfo", event: "StartOfTurn", transcript, words: [] };
}

function endOfTurn(transcript: string, words: Word[] = []): FluxMessage {
  return { type: "TurnInfo", event: "EndOfTurn", transcript, words };
}

function speechUpdated(transcript: string) {
  return { type: "SPEECH_UPDATED", transcript };
}

function recording(samples: number) {
  return { type: "RECORDING", recording: expect.objectContaining({ size: 44 + 2 * samples }) };
}

function fakeMicrophone() {
  const opening = Promise.withResolvers<Microphone>();
  const settled = () => Promise.allSettled([opening.promise]);
  const stop = vi.fn(async () => {});
  let onChunk: ((chunk: Int16Array<ArrayBuffer>) => void) | undefined;
  let onEnded: (() => void) | undefined;
  return {
    openMicrophone: vi.fn<typeof openMicrophone>((options) => {
      onChunk = options.onChunk;
      onEnded = options.onEnded;
      return opening.promise;
    }),
    stop,
    open: () => {
      opening.resolve({ level: () => 0.4, stop });
      return settled();
    },
    fail: () => {
      opening.reject(new DOMException("Permission denied", "NotAllowedError"));
      return settled();
    },
    capture: (samples: number) => {
      const chunk = new Int16Array(samples);
      onChunk?.(chunk);
      return chunk;
    },
    end: () => onEnded?.(),
  };
}

function startListener() {
  const lastWebSocket = stubWebSocket();
  const microphone = fakeMicrophone();
  const setLevel = vi.fn<(level: () => number) => void>();
  const listener = createListener({ openMicrophone: microphone.openMicrophone, setLevel });
  return {
    ...startActor(listener, input),
    microphone,
    flux: lastWebSocket,
    say: (...messages: FluxMessage[]) => {
      for (const message of messages) {
        lastWebSocket().simulateMessage(JSON.stringify(message));
      }
    },
    levels: () => setLevel.mock.calls.map(([level]) => level()),
  };
}

type Listener = ReturnType<typeof startListener>;

async function startTalking() {
  const listener = startListener();
  await listener.microphone.open();
  listener.flux().simulateOpen();
  listener.say(connected);
  return listener;
}

test("LISTENER_READY waits for Flux to connect after the microphone opens", async () => {
  const listener = startListener();
  expect(listener.microphone.openMicrophone).toHaveBeenCalledWith({
    deviceId: "usb-mic",
    onChunk: expect.any(Function),
    onEnded: expect.any(Function),
  });

  await listener.microphone.open();
  expect(listener.levels()).toEqual([0.4]);
  expect(listener.sentBack).toEqual([]);

  listener.say(connected);
  expect(listener.sentBack).toEqual([ready]);
});

test("LISTENER_READY waits for the microphone to open after Flux connects", async () => {
  const listener = startListener();
  listener.say(connected);
  expect(listener.sentBack).toEqual([]);

  await listener.microphone.open();
  expect(listener.sentBack).toEqual([ready]);
});

test("every chunk until STOP_RECORDING goes to Flux and into the recording it sends back", async () => {
  const listener = await startTalking();
  const first = listener.microphone.capture(1280);
  const second = listener.microphone.capture(640);

  listener.send(stopRecording);
  listener.microphone.capture(1280);
  listener.send(stopRecording);

  expect(listener.flux().sent).toEqual([first, second]);
  expect(listener.sentBack).toEqual([ready, recording(1920)]);
});

test("speech events follow the transcript and skip empty and repeated ones", async () => {
  const listener = await startTalking();

  listener.say(
    update(""),
    update("Quisiera"),
    update("Quisiera"),
    update(""),
    startOfTurn("Quisiera"),
    update("Quisiera"),
    update("Quisiera un café."),
    update("Quisiera un café."),
  );

  expect(listener.sentBack).toEqual([
    ready,
    speechUpdated("Quisiera"),
    speechStarted,
    speechUpdated("Quisiera"),
    speechUpdated("Quisiera un café."),
  ]);
});

test("the next turn shows its words even when they repeat the last turn's", async () => {
  const listener = await startTalking();

  listener.say(startOfTurn("Sí."), endOfTurn("Sí."), update(""), update("Sí."), startOfTurn("Sí."));

  expect(listener.sentBack).toEqual([
    ready,
    speechStarted,
    speechUpdated("Sí."),
    expect.objectContaining({ type: "TURN_ENDED" }),
    speechUpdated("Sí."),
    speechStarted,
    speechUpdated("Sí."),
  ]);
});

test("TURN_ENDED places the turn on the recording in whole milliseconds", async () => {
  const listener = await startTalking();
  listener.microphone.capture(16000);
  listener.microphone.capture(8000);

  listener.say({
    type: "TurnInfo",
    event: "EndOfTurn",
    transcript: " Quisiera un café. ",
    words: [
      { word: "Quisiera", start: 0.3200001, end: 0.8 },
      { word: "un", start: 0.8, end: 0.96 },
      { word: "café.", start: 0.96, end: 1.4399999 },
    ],
    trigger: "manual",
  });

  expect(listener.sentBack).toEqual([
    ready,
    {
      type: "TURN_ENDED",
      turn: { text: "Quisiera un café.", atMs: 1500, startMs: 320, endMs: 1440, trigger: "manual" },
    },
  ]);
});

test("a turn without words or trigger sits at the current position as a model turn", async () => {
  const listener = await startTalking();
  listener.microphone.capture(8000);

  listener.say(endOfTurn(""));

  expect(listener.sentBack).toEqual([
    ready,
    {
      type: "TURN_ENDED",
      turn: { text: "", atMs: 500, startMs: 500, endMs: 500, trigger: "model" },
    },
  ]);
});

test("a socket that drops after Connected is replaced by one whose times start at the drop", async () => {
  const listener = await startTalking();
  const dropped = listener.flux();
  const before = listener.microphone.capture(16000);
  listener.say(update("Me gustaría"));

  dropped.simulateClose(1011, "Internal server error.");
  const replacement = listener.flux();
  replacement.simulateOpen();
  const after = listener.microphone.capture(8000);
  listener.say(
    connected,
    update("Me gustaría"),
    endOfTurn("Me gustaría un té.", [
      { word: "Me", start: 0.12, end: 0.2 },
      { word: "gustaría", start: 0.2, end: 0.36 },
      { word: "un", start: 0.36, end: 0.4 },
      { word: "té.", start: 0.4, end: 0.48 },
    ]),
  );

  expect(replacement).not.toBe(dropped);
  expect(dropped.sent).toEqual([before]);
  expect(replacement.sent).toEqual([after]);
  expect(listener.sentBack).toEqual([
    ready,
    speechUpdated("Me gustaría"),
    speechUpdated("Me gustaría"),
    {
      type: "TURN_ENDED",
      turn: {
        text: "Me gustaría un té.",
        atMs: 1500,
        startMs: 1120,
        endMs: 1480,
        trigger: "model",
      },
    },
  ]);
});

test("a socket that closes before Connected fails the connection while the recording goes on", async () => {
  const listener = startListener();
  const socket = listener.flux();
  socket.simulateOpen();
  await listener.microphone.open();
  const sent = listener.microphone.capture(8000);

  socket.simulateClose(1014, "upstream timeout");
  listener.microphone.capture(8000);
  listener.send(stopRecording);

  expect(listener.flux()).toBe(socket);
  expect(socket.sent).toEqual([sent]);
  expect(listener.sentBack).toEqual([
    { type: "LISTENER_FAILED", reason: "connection" },
    recording(16000),
  ]);
});

test("a replacement socket that closes before Connected fails the connection too", async () => {
  const listener = await startTalking();
  listener.flux().simulateClose(1011, "Internal server error.");
  const replacement = listener.flux();

  replacement.simulateClose(1014, "upstream error");

  expect(listener.flux()).toBe(replacement);
  expect(listener.sentBack).toEqual([ready, { type: "LISTENER_FAILED", reason: "connection" }]);
});

test("a microphone that fails to open closes Flux and still answers with an empty recording", async () => {
  const listener = startListener();

  await listener.microphone.fail();
  expect(listener.flux().closeCode).toBe(1000);

  listener.send(stopRecording);
  expect(listener.sentBack).toEqual([
    { type: "LISTENER_FAILED", reason: "microphone" },
    recording(0),
  ]);
});

test("a microphone that stops mid-conversation closes Flux and answers with what it recorded", async () => {
  const listener = await startTalking();
  listener.microphone.capture(1600);

  listener.microphone.end();
  expect(listener.flux().closeCode).toBe(1000);

  listener.send(stopRecording);
  expect(listener.sentBack).toEqual([
    ready,
    { type: "LISTENER_FAILED", reason: "microphone" },
    recording(1600),
  ]);
});

test("only the first failure is reported", async () => {
  const listener = startListener();

  listener.flux().simulateClose(1006, "");
  await listener.microphone.fail();

  expect(listener.sentBack).toEqual([{ type: "LISTENER_FAILED", reason: "connection" }]);
});

test.each<[string, (listener: Listener) => Promise<unknown>, number[]]>([
  [
    "on STOP_RECORDING",
    async (listener) => {
      await listener.microphone.open();
      listener.send(stopRecording);
    },
    [0.4, 0],
  ],
  [
    "when the actor stops",
    async (listener) => {
      await listener.microphone.open();
      listener.stop();
    },
    [0.4, 0],
  ],
  [
    "on STOP_RECORDING before the microphone opens",
    async (listener) => {
      listener.send(stopRecording);
      await listener.microphone.open();
    },
    [0],
  ],
  [
    "when the actor stops before the microphone opens",
    async (listener) => {
      listener.stop();
      await listener.microphone.open();
    },
    [0],
  ],
])("releases the devices once %s", async (_when, release, levels) => {
  const listener = startListener();

  await release(listener);
  listener.send(stopRecording);
  listener.stop();

  expect(listener.microphone.stop).toHaveBeenCalledOnce();
  expect(listener.flux().closeCode).toBe(1000);
  expect(listener.levels()).toEqual(levels);
});

test.each<[string, (listener: Listener) => Promise<unknown>]>([
  ["opens", (listener) => listener.microphone.open()],
  ["fails", (listener) => listener.microphone.fail()],
])("nothing more is sent when the microphone %s after STOP_RECORDING", async (_outcome, settle) => {
  const listener = startListener();
  listener.say(connected);

  listener.send(stopRecording);
  await settle(listener);

  expect(listener.sentBack).toEqual([recording(0)]);
});
