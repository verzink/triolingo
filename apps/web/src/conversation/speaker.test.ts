import { expect, test, vi } from "vitest";
import { type createPlayer, playbackSampleRate } from "../audio/player";
import type { AuraMessage } from "./aura";
import type { SpeakerCommand, SpeakerInput } from "./machine";
import { createSpeaker, heardText } from "./speaker";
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
const warning: AuraMessage = {
  type: "Warning",
  description: "Too many Flush messages, so this one was ignored.",
};
const sentFlush = '{"type":"Flush"}';
const sentClear = '{"type":"Clear"}';
const reply = "¡Claro que sí! Me encanta la idea. ¿Vamos mañana?";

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
  const enqueued: Int16Array[] = [];
  const clearPlayer = vi.fn(() => {
    progress = { playedMs: 0, totalMs: 0 };
  });
  const close = vi.fn(async () => {});
  const create: typeof createPlayer = (options) => {
    events = options;
    return {
      level: () => 0.6,
      enqueue: (chunk) => {
        enqueued.push(chunk);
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
    enqueuedMs: () =>
      enqueued.reduce((ms, chunk) => ms + (chunk.length * 1000) / playbackSampleRate, 0),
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

test("SPEAKER_READY comes once, on the first Metadata", () => {
  const speaker = startSpeaker();
  speaker.aura().simulateOpen();
  expect(speaker.levels()).toEqual([0.6]);
  expect(speaker.sentBack).toEqual([]);

  speaker.say(metadata, metadata);
  expect(speaker.sentBack).toEqual([ready]);
});

test("the first SPEAK of a reply is flushed at once and SPEAK_END flushes the rest", () => {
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
});

test("SPEAK_END sends no second Flush for a one-sentence reply and the next reply flushes again", () => {
  const speaker = startTalking();

  speaker.send(speak("¡Hola!"));
  speaker.send(speakEnd);
  speaker.audio(400);
  speaker.player.playing();
  speaker.say(flushed);
  speaker.player.idle();
  speaker.send(speak("¿Qué tal?"));

  expect(speaker.aura().sent).toEqual([
    sentSpeak("¡Hola!"),
    sentFlush,
    sentSpeak("¿Qué tal?"),
    sentFlush,
  ]);
});

test("audio frames go to the player and PLAYBACK_STARTED comes once per reply", () => {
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

  expect(speaker.player.enqueuedMs()).toBe(1200);
  expect(speaker.sentBack).toEqual([ready, started, done, started]);
});

const lastSteps = {
  SPEAK_END: (speaker: Speaker) => speaker.send(speakEnd),
  Flushed: (speaker: Speaker) => speaker.say(flushed),
  "an idle player": (speaker: Speaker) => speaker.player.idle(),
};

type LastStep = keyof typeof lastSteps;

test.each<[LastStep, LastStep, LastStep]>([
  ["SPEAK_END", "Flushed", "an idle player"],
  ["Flushed", "an idle player", "SPEAK_END"],
  ["an idle player", "SPEAK_END", "Flushed"],
])("PLAYBACK_DONE waits for the last of %s, %s and %s", (first, second, last) => {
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

test("the player going idle between the first Flush's audio and the rest does not end the reply", () => {
  const speaker = startTalking();
  speaker.send(speak("¡Claro que sí!"));
  speaker.send(speak("Me encanta la idea."));
  speaker.send(speakEnd);

  speaker.audio(600);
  speaker.player.playing();
  speaker.say(flushed);
  speaker.player.idle();
  expect(speaker.sentBack).toEqual([ready, started]);

  speaker.audio(800);
  speaker.player.playing();
  speaker.say(flushed);
  expect(speaker.sentBack).toEqual([ready, started]);

  speaker.player.idle();
  expect(speaker.sentBack).toEqual([ready, started, done]);
});

test("SPEAK_END with nothing spoken answers PLAYBACK_DONE at once", () => {
  const speaker = startTalking();

  speaker.send(speakEnd);

  expect(speaker.sentBack).toEqual([ready, done]);
  expect(speaker.aura().sent).toEqual([]);
});

test("CLEAR answers SPEECH_CUT with the words heard so far, then clears the player and Aura", () => {
  const speaker = startTalking();
  speaker.send(speak("¡Claro que sí!"));
  speaker.send(speak("Me encanta la idea."));
  speaker.send(speak("¿Vamos mañana?"));
  speaker.audio(1200);
  speaker.player.playing();
  speaker.say(flushed);
  speaker.send(speakEnd);
  speaker.audio(1600);
  speaker.player.setProgress(2300, 2800);

  speaker.send(clear);

  expect(speaker.sentBack).toEqual([ready, started, cut("¡Claro que sí! Me encanta")]);
  expect(speaker.player.clear).toHaveBeenCalledOnce();
  expect(speaker.aura().sent.at(-1)).toBe(sentClear);
});

test("CLEAR after the last Flushed takes the speaking rate over the whole reply", () => {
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
  speaker.player.setProgress(3100, 3600);

  speaker.send(clear);

  expect(speaker.sentBack).toEqual([
    ready,
    started,
    cut("¡Claro que sí! Me encanta la idea. ¿Vamos"),
  ]);
});

test("after CLEAR the old audio and Flushed are dropped until Cleared and the next reply plays", () => {
  const speaker = startTalking();
  speaker.send(speak("¡Claro que sí!"));
  speaker.audio(400);
  speaker.player.playing();
  speaker.player.setProgress(300, 400);

  speaker.send(clear);
  speaker.send(speak("Vale."));
  speaker.send(speakEnd);
  speaker.say(warning);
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

test("two CLEARs in a row keep dropping old audio until both are Cleared", () => {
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

test("CLEAR with no reply running answers an empty SPEECH_CUT and still clears", () => {
  const speaker = startTalking();

  speaker.send(clear);

  expect(speaker.sentBack).toEqual([ready, cut("")]);
  expect(speaker.player.clear).toHaveBeenCalledOnce();
  expect(speaker.aura().sent).toEqual([sentClear]);
});

test("heardText reads the speaking rate measured at the latest Flushed", () => {
  const spoken = {
    text: reply,
    firstFlushCharacters: 14,
    receivedMs: 2800,
    charactersPerMs: 14 / 1200,
  };

  expect(heardText(spoken, { playedMs: 2300, totalMs: 2800 })).toBe("¡Claro que sí! Me encanta");
});

test("heardText takes the rate from the first Flush's text before any Flushed", () => {
  const spoken = { text: reply, firstFlushCharacters: 14, receivedMs: 800, charactersPerMs: null };

  expect(heardText(spoken, { playedMs: 600, totalMs: 800 })).toBe("¡Claro que");
});

test("heardText is empty when nothing was received or no reply is running", () => {
  const silent = { text: reply, firstFlushCharacters: 14, receivedMs: 0, charactersPerMs: null };

  expect(heardText(silent, { playedMs: 0, totalMs: 0 })).toBe("");
  expect(heardText(null, { playedMs: 0, totalMs: 0 })).toBe("");
});

test("a socket that closes before Metadata fails the speaker", () => {
  const speaker = startSpeaker();
  const socket = speaker.aura();
  socket.simulateOpen();

  socket.simulateClose(1011, "Internal server error.");

  expect(speaker.aura()).toBe(socket);
  expect(speaker.sentBack).toEqual([failed]);
});

test("a socket that drops after Metadata is replaced and the reply in flight still finishes", () => {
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

test("a dropped socket at once finishes a reply whose audio has already played", () => {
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

test("a replacement socket plays new audio even when the dropped one never answered a Clear", () => {
  const speaker = startTalking();
  speaker.send(clear);
  speaker.aura().simulateClose(1006, "");
  speaker.aura().simulateOpen();
  speaker.say(metadata);

  speaker.send(speak("¿Seguimos?"));
  speaker.audio(400);

  expect(speaker.player.enqueuedMs()).toBe(400);
});

test("a replacement socket that closes before its Metadata fails the speaker", () => {
  const speaker = startTalking();
  speaker.aura().simulateClose(1011, "Internal server error.");
  const replacement = speaker.aura();

  replacement.simulateClose(1014, "upstream timeout");

  expect(speaker.aura()).toBe(replacement);
  expect(speaker.sentBack).toEqual([ready, failed]);
});

test("stopping closes the socket and the player once, resets the level and sends nothing more", () => {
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
