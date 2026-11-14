import { describe, expect, test, vi } from "vitest";
import { type createPlayer, playbackSampleRate } from "../audio/player";
import type { AuraMessage } from "./aura";
import type { SpeakerCommand, SpeakerInput } from "./machine";
import { createSpeaker } from "./speaker";
import { startActor } from "./test-actor";
import { stubWebSocket } from "./test-socket";

const input: SpeakerInput = { tts: { voice: "aura-2-diana-es", speed: 0.9 } };

const ready = { type: "SPEAKER_READY" };
const started = { type: "PLAYBACK_STARTED" };
const done = { type: "PLAYBACK_DONE" };
const failed = { type: "SPEAKER_FAILED" };
const speakEnd = { type: "SPEAK_END" } as const;
const clear = { type: "CLEAR" } as const;
const metadata: AuraMessage = { type: "Metadata" };
const flushed: AuraMessage = { type: "Flushed" };
const cleared: AuraMessage = { type: "Cleared" };
const sentFlush = '{"type":"Flush"}';
const sentClear = '{"type":"Clear"}';

function speak(text: string): SpeakerCommand {
  return { type: "SPEAK", text };
}

function sentSpeak(text: string) {
  return JSON.stringify({ type: "Speak", text });
}

function cut(text: string) {
  return { type: "SPEECH_CUT", heardText: text };
}

function fakePlayer() {
  let events: Parameters<typeof createPlayer>[0] | undefined;
  let progress = { playedMs: 0, totalMs: 0 };
  let enqueuedMs = 0;
  const clearPlayer = vi.fn();
  const close = vi.fn(async () => {});
  const create: typeof createPlayer = (options) => {
    events = options;
    return {
      level: () => 0.6,
      enqueue: (chunk) => {
        enqueuedMs += (chunk.length * 1000) / playbackSampleRate;
      },
      clear: clearPlayer,
      progress: () => progress,
      close,
    };
  };
  return {
    create,
    clear: clearPlayer,
    close,
    playing: () => events?.onPlaying(),
    idle: () => events?.onIdle(),
    setProgress: (playedMs: number, totalMs: number) => {
      progress = { playedMs, totalMs };
    },
    enqueuedMs: () => enqueuedMs,
  };
}

function startSpeaker() {
  const lastWebSocket = stubWebSocket();
  const player = fakePlayer();
  const setLevel = vi.fn<(level: () => number) => void>();
  const speaker = createSpeaker({ createPlayer: player.create, setLevel });
  return {
    ...startActor(speaker, input),
    player,
    aura: lastWebSocket,
    say: (...messages: AuraMessage[]) => {
      for (const message of messages) {
        lastWebSocket().simulateMessage(JSON.stringify(message));
      }
    },
    audio: (ms: number) => {
      for (let sent = 0; sent < ms; sent += 40) {
        lastWebSocket().simulateMessage(new Int16Array(960).buffer);
      }
    },
    levels: () => setLevel.mock.calls.map(([level]) => level()),
  };
}

type Speaker = ReturnType<typeof startSpeaker>;

function startTalking() {
  const speaker = startSpeaker();
  speaker.aura().simulateOpen();
  speaker.say(metadata);
  return speaker;
}

describe("starting", () => {
  test("SPEAKER_READY comes once, on the first Metadata", () => {
    const speaker = startSpeaker();
    expect(speaker.levels()).toEqual([0.6]);
    speaker.aura().simulateOpen();
    expect(speaker.sentBack).toEqual([]);

    speaker.say(metadata, metadata);

    expect(speaker.sentBack).toEqual([ready]);
  });
});

describe("flushing", () => {
  test("flushes the first sentence at once, the rest on SPEAK_END", () => {
    const speaker = startTalking();

    speaker.send(speak("¡Claro que sí!"));
    speaker.send(speak("Me encanta la idea."));
    speaker.send(speak("¿Vamos mañana?"));
    speaker.send(speakEnd);
    expect(speaker.aura().sent).toEqual([
      sentSpeak("¡Claro que sí!"),
      sentFlush,
      sentSpeak("Me encanta la idea."),
      sentSpeak("¿Vamos mañana?"),
      sentFlush,
    ]);

    speaker.audio(400);
    speaker.player.playing();
    speaker.say(flushed, flushed);
    speaker.player.idle();
    speaker.send(speak("¡Hola!"));
    speaker.send(speakEnd);

    expect(speaker.aura().sent.slice(5)).toEqual([sentSpeak("¡Hola!"), sentFlush]);
  });
});

describe("playback", () => {
  test("PLAYBACK_STARTED comes once per reply", () => {
    const speaker = startTalking();

    speaker.send(speak("¡Hola!"));
    speaker.audio(400);
    speaker.player.playing();
    speaker.player.idle();
    speaker.send(speak("¿Qué tal?"));
    speaker.send(speakEnd);
    speaker.audio(600);
    speaker.player.playing();
    speaker.say(flushed, flushed);
    speaker.player.idle();
    speaker.send(speak("Muy bien."));
    speaker.audio(200);
    speaker.player.playing();

    expect(speaker.sentBack).toEqual([ready, started, done, started]);
  });

  const lastSteps = {
    SPEAK_END: (speaker: Speaker) => speaker.send(speakEnd),
    Flushed: (speaker: Speaker) => speaker.say(flushed),
    idle: (speaker: Speaker) => speaker.player.idle(),
  };

  type LastStep = keyof typeof lastSteps;

  test.each<[LastStep, LastStep, LastStep]>([
    ["SPEAK_END", "Flushed", "idle"],
    ["Flushed", "idle", "SPEAK_END"],
    ["idle", "SPEAK_END", "Flushed"],
  ])("PLAYBACK_DONE waits for the last of %s, %s, %s", (first, second, last) => {
    const speaker = startTalking();
    speaker.send(speak("¡Hola!"));
    speaker.audio(400);
    speaker.player.playing();

    lastSteps[first](speaker);
    lastSteps[second](speaker);
    expect(speaker.sentBack).toEqual([ready, started]);

    lastSteps[last](speaker);
    expect(speaker.sentBack).toEqual([ready, started, done]);
  });

  test("SPEAK_END with nothing spoken is done at once", () => {
    const speaker = startTalking();

    speaker.send(speakEnd);

    expect(speaker.sentBack).toEqual([ready, done]);
    expect(speaker.aura().sent).toEqual([]);
  });
});

describe("CLEAR", () => {
  test("after the last Flushed the rate covers the whole reply", () => {
    const speaker = startTalking();
    speaker.send(speak("¡Claro que sí!"));
    speaker.send(speak("Me encanta la idea."));
    speaker.send(speak("¿Vamos mañana?"));
    speaker.send(speakEnd);
    speaker.audio(1200);
    speaker.player.playing();
    speaker.say(flushed);
    speaker.audio(2400);
    speaker.say(flushed);
    speaker.player.setProgress(2000, 3600);

    speaker.send(clear);

    expect(speaker.sentBack).toEqual([ready, started, cut("¡Claro que sí! Me encanta")]);
  });

  test("drops stale audio until Cleared", () => {
    const speaker = startTalking();
    speaker.send(speak("¡Claro que sí!"));
    speaker.audio(400);
    speaker.player.playing();
    speaker.player.setProgress(300, 400);

    speaker.send(clear);
    expect(speaker.player.clear).toHaveBeenCalledOnce();
    speaker.send(speak("Vale."));
    speaker.send(speakEnd);
    speaker.audio(200);
    speaker.say(flushed, cleared);
    speaker.audio(600);
    speaker.player.playing();
    speaker.player.idle();
    expect(speaker.sentBack).toEqual([ready, started, cut("¡Claro que"), started]);

    speaker.say(flushed);
    expect(speaker.sentBack).toEqual([ready, started, cut("¡Claro que"), started, done]);
    expect(speaker.player.enqueuedMs()).toBe(1000);
    expect(speaker.aura().sent).toEqual([
      sentSpeak("¡Claro que sí!"),
      sentFlush,
      sentClear,
      sentSpeak("Vale."),
      sentFlush,
    ]);
  });

  test("two in a row drop audio until both are Cleared", () => {
    const speaker = startTalking();
    speaker.send(speak("¡Claro que sí!"));
    speaker.send(clear);
    speaker.send(speak("Bueno."));
    speaker.send(clear);
    speaker.send(speak("¿Y tú?"));

    speaker.say(cleared);
    speaker.audio(400);
    speaker.say(cleared);
    speaker.audio(200);

    expect(speaker.player.enqueuedMs()).toBe(200);
  });

  test("an empty cut is still reported and cleared", () => {
    const speaker = startTalking();

    speaker.send(clear);
    expect(speaker.sentBack).toEqual([ready, cut("")]);
    expect(speaker.player.clear).toHaveBeenCalledOnce();
    expect(speaker.aura().sent).toEqual([sentClear]);

    speaker.send(speak("¡Claro que sí!"));
    speaker.send(clear);
    expect(speaker.sentBack).toEqual([ready, cut(""), cut("")]);
  });
});

describe("a closing socket", () => {
  test.each([
    ["the first socket", false],
    ["a replacement", true],
  ])("%s that closes before Metadata fails the speaker", (_, replaced) => {
    const speaker = startSpeaker();
    speaker.aura().simulateOpen();
    if (replaced) {
      speaker.say(metadata);
      speaker.aura().simulateClose(1011, "Internal server error.");
    }
    const socket = speaker.aura();

    socket.simulateClose(1014, "upstream timeout");

    expect(speaker.aura()).toBe(socket);
    expect(speaker.sentBack).toEqual(replaced ? [ready, failed] : [failed]);
  });

  test("after Metadata, a drop is replaced and the reply finishes", () => {
    const speaker = startTalking();
    const dropped = speaker.aura();
    speaker.send(speak("¡Claro que sí!"));
    speaker.audio(600);
    speaker.player.playing();
    speaker.send(speak("Me encanta la idea."));

    dropped.simulateClose(1011, "Internal server error.");
    const replacement = speaker.aura();
    replacement.simulateOpen();
    speaker.say(metadata);
    speaker.send(speakEnd);
    expect(speaker.sentBack).toEqual([ready, started]);

    speaker.player.idle();
    speaker.send(speak("¿Y tú?"));

    expect(replacement).not.toBe(dropped);
    expect(speaker.sentBack).toEqual([ready, started, done]);
    expect(replacement.sent).toEqual([sentSpeak("¿Y tú?"), sentFlush]);
  });

  test("finishes a reply that has already played", () => {
    const speaker = startTalking();
    speaker.send(speak("¡Hola!"));
    speaker.send(speakEnd);
    speaker.audio(400);
    speaker.player.playing();
    speaker.player.idle();
    expect(speaker.sentBack).toEqual([ready, started]);

    speaker.aura().simulateClose(1006, "");

    expect(speaker.sentBack).toEqual([ready, started, done]);
  });

  test("the replacement plays even if a Clear was never answered", () => {
    const speaker = startTalking();
    speaker.send(clear);
    speaker.aura().simulateClose(1006, "");
    speaker.aura().simulateOpen();
    speaker.say(metadata);

    speaker.send(speak("¿Seguimos?"));
    speaker.audio(400);

    expect(speaker.player.enqueuedMs()).toBe(400);
  });
});

test("stopping releases the devices and sends nothing more", () => {
  const speaker = startTalking();
  speaker.send(speak("¡Hola!"));
  speaker.send(speakEnd);
  speaker.audio(400);
  speaker.player.playing();

  speaker.stop();
  speaker.say(flushed);
  speaker.player.idle();

  expect(speaker.aura().closeCode).toBe(1000);
  expect(speaker.player.close).toHaveBeenCalledOnce();
  expect(speaker.levels()).toEqual([0.6, 0]);
  expect(speaker.sentBack).toEqual([ready, started]);
});
