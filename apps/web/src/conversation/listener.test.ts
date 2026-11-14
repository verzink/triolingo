import { describe, expect, test, vi } from "vitest";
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
const connectionFailed = { type: "LISTENER_FAILED", reason: "connection" };
const microphoneFailed = { type: "LISTENER_FAILED", reason: "microphone" };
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

describe("starting", () => {
  test("opens the chosen microphone and publishes its level", async () => {
    const listener = startListener();
    expect(listener.microphone.openMicrophone).toHaveBeenCalledWith(
      expect.objectContaining({ deviceId: "usb-mic" }),
    );

    await listener.microphone.open();

    expect(listener.levels()).toEqual([0.4]);
  });

  test.each([
    ["microphone", "Flux"],
    ["Flux", "microphone"],
  ] as const)("LISTENER_READY: %s first, then %s", async (first, second) => {
    const listener = startListener();
    const steps = {
      microphone: () => listener.microphone.open(),
      Flux: async () => listener.say(connected),
    };

    await steps[first]();
    expect(listener.sentBack).toEqual([]);

    await steps[second]();
    expect(listener.sentBack).toEqual([ready]);
  });
});

describe("recording", () => {
  test("stops streaming and sends one WAV on STOP_RECORDING", async () => {
    const listener = await startTalking();
    const first = listener.microphone.capture(1280);
    const second = listener.microphone.capture(640);
    expect(listener.flux().sent).toEqual([first, second]);

    listener.send(stopRecording);
    listener.microphone.capture(1280);
    listener.send(stopRecording);

    expect(listener.flux().sent).toEqual([first, second]);
    expect(listener.sentBack).toEqual([ready, recording(1920)]);
  });
});

describe("speech events", () => {
  test("dedupes updates within a turn, not across turns", async () => {
    const listener = await startTalking();

    listener.say(
      update(""),
      update("Quisiera"),
      update("Quisiera"),
      update(""),
      startOfTurn("Quisiera"),
      update("Quisiera un café."),
      endOfTurn("Quisiera un café."),
      update("Quisiera un café."),
      startOfTurn("Quisiera un café."),
    );

    expect(listener.sentBack).toEqual([
      ready,
      speechUpdated("Quisiera"),
      speechStarted,
      speechUpdated("Quisiera"),
      speechUpdated("Quisiera un café."),
      expect.objectContaining({ type: "TURN_ENDED" }),
      speechUpdated("Quisiera un café."),
      speechStarted,
      speechUpdated("Quisiera un café."),
    ]);
  });

  test("normalizes TURN_ENDED text and times", async () => {
    const listener = await startTalking();
    listener.microphone.capture(16000);
    listener.microphone.capture(16000);

    listener.say(
      endOfTurn(" Quisiera un café. ", [
        { word: "Quisiera", start: 1.0200001, end: 1.4 },
        { word: "café.", start: 1.5, end: 1.8399999 },
      ]),
      endOfTurn(""),
    );

    expect(listener.sentBack).toEqual([
      ready,
      {
        type: "TURN_ENDED",
        turn: {
          text: "Quisiera un café.",
          atMs: 2000,
          startMs: 1020,
          endMs: 1840,
          trigger: "model",
        },
      },
      {
        type: "TURN_ENDED",
        turn: { text: "", atMs: 2000, startMs: 2000, endMs: 2000, trigger: "model" },
      },
    ]);
  });
});

describe("failures", () => {
  test("a socket that drops after Connected is replaced", async () => {
    const listener = await startTalking();
    const dropped = listener.flux();
    const before = listener.microphone.capture(16000);

    dropped.simulateClose(1011, "Internal server error.");
    const replacement = listener.flux();
    replacement.simulateOpen();
    const after = listener.microphone.capture(8000);
    expect(replacement).not.toBe(dropped);
    expect(dropped.sent).toEqual([before]);
    expect(replacement.sent).toEqual([after]);

    listener.say(
      connected,
      update("Me gustaría"),
      endOfTurn("Me gustaría un té.", [
        { word: "Me", start: 0.12, end: 0.2 },
        { word: "té.", start: 0.4, end: 0.48 },
      ]),
    );

    expect(listener.sentBack).toEqual([
      ready,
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

  test("a socket that closes before Connected fails the connection", async () => {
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
    expect(listener.sentBack).toEqual([connectionFailed, recording(16000)]);
  });

  test("a reconnect closing before Connected fails too", async () => {
    const listener = await startTalking();
    listener.flux().simulateClose(1011, "Internal server error.");
    const replacement = listener.flux();

    replacement.simulateClose(1014, "upstream error");

    expect(listener.flux()).toBe(replacement);
    expect(listener.sentBack).toEqual([ready, connectionFailed]);
  });

  test("a microphone that fails to open closes Flux", async () => {
    const listener = startListener();

    await listener.microphone.fail();
    expect(listener.flux().closeCode).toBe(1000);

    listener.send(stopRecording);
    expect(listener.sentBack).toEqual([microphoneFailed, recording(0)]);
  });

  test("a microphone that ends mid-conversation keeps the recording", async () => {
    const listener = await startTalking();
    listener.microphone.capture(1600);

    listener.microphone.end();
    expect(listener.flux().closeCode).toBe(1000);

    listener.send(stopRecording);
    expect(listener.sentBack).toEqual([ready, microphoneFailed, recording(1600)]);
  });

  test("only the first failure is reported", async () => {
    const listener = startListener();

    listener.flux().simulateClose(1006, "");
    await listener.microphone.fail();

    expect(listener.sentBack).toEqual([connectionFailed]);
  });
});

describe("releasing the devices", () => {
  test.each<[string, (listener: Listener) => void, boolean]>([
    ["STOP_RECORDING", (listener) => listener.send(stopRecording), true],
    ["an actor stop", (listener) => listener.stop(), true],
    [
      "STOP_RECORDING before the microphone opens",
      (listener) => listener.send(stopRecording),
      false,
    ],
  ])("releases once on %s", async (_when, release, opensFirst) => {
    const listener = startListener();
    if (opensFirst) {
      await listener.microphone.open();
    }

    release(listener);
    await listener.microphone.open();
    listener.send(stopRecording);
    listener.stop();

    expect(listener.microphone.stop).toHaveBeenCalledOnce();
    expect(listener.flux().closeCode).toBe(1000);
    expect(listener.levels()).toEqual(opensFirst ? [0.4, 0] : [0]);
  });

  test("a microphone that fails after STOP_RECORDING sends nothing", async () => {
    const listener = startListener();
    listener.say(connected);

    listener.send(stopRecording);
    await listener.microphone.fail();

    expect(listener.sentBack).toEqual([recording(0)]);
  });
});
