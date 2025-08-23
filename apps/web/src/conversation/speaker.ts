import { type CallbackActorLogic, fromCallback } from "xstate";
import { type createPlayer, playbackSampleRate } from "../audio/player";
import { type AuraSocket, auraUrl, openAura } from "./aura";
import type { SpeakerCommand, SpeakerEvent, SpeakerInput } from "./machine";
import { spokenText } from "./spoken";

type SpokenReply = {
  text: string;
  firstFlushCharacters: number;
  receivedMs: number;
  charactersPerMs: number | null;
};

type Reply = SpokenReply & {
  unanswered: number[];
  unflushed: boolean;
  ended: boolean;
  started: boolean;
  playing: boolean;
};

export function createSpeaker(devices: {
  createPlayer: typeof createPlayer;
  setLevel: (level: () => number) => void;
}): CallbackActorLogic<SpeakerCommand, SpeakerInput> {
  return fromCallback(({ input, sendBack, receive }) => {
    let reply: Reply | null = null;
    let clearing = 0;
    let ready = false;
    const send: (event: SpeakerEvent) => void = sendBack;
    const player = devices.createPlayer({ onPlaying: startedPlaying, onIdle: wentIdle });
    devices.setLevel(player.level);
    let aura = connect();

    function connect(): AuraSocket {
      let connected = false;
      return openAura(auraUrl(input.tts), {
        onMessage: (message) => {
          if (message.type === "Metadata") {
            connected = true;
            if (!ready) {
              ready = true;
              send({ type: "SPEAKER_READY" });
            }
          } else if (message.type === "Flushed") {
            flushed();
          } else if (message.type === "Cleared") {
            clearing = Math.max(0, clearing - 1);
          }
        },
        onAudio: play,
        onClose: () => {
          if (connected) {
            reconnect();
          } else {
            send({ type: "SPEAKER_FAILED" });
          }
        },
      });
    }

    function reconnect() {
      aura = connect();
      clearing = 0;
      if (reply !== null) {
        reply.unanswered = [];
        reply.unflushed = false;
      }
      finishIfPlayed();
    }

    function speak(text: string) {
      aura.speak(text);
      if (reply === null) {
        reply = {
          text,
          firstFlushCharacters: text.length,
          receivedMs: 0,
          charactersPerMs: null,
          unanswered: [],
          unflushed: true,
          ended: false,
          started: false,
          playing: false,
        };
        flush();
      } else {
        reply.text = `${reply.text} ${text}`;
        reply.unflushed = true;
      }
    }

    function flush() {
      if (reply?.unflushed === true) {
        aura.flush();
        reply.unanswered.push(reply.text.length);
        reply.unflushed = false;
      }
    }

    function endSpeaking() {
      if (reply === null) {
        send({ type: "PLAYBACK_DONE" });
        return;
      }
      flush();
      reply.ended = true;
      finishIfPlayed();
    }

    function clear() {
      send({ type: "SPEECH_CUT", heardText: heardText(reply, player.progress()) });
      reply = null;
      player.clear();
      aura.clear();
      clearing += 1;
    }

    function play(chunk: Int16Array<ArrayBuffer>) {
      if (reply !== null && clearing === 0) {
        reply.receivedMs += (chunk.length * 1000) / playbackSampleRate;
        player.enqueue(chunk);
      }
    }

    function flushed() {
      if (reply === null || clearing > 0) {
        return;
      }
      const characters = reply.unanswered.shift();
      if (characters !== undefined) {
        reply.charactersPerMs = characters / reply.receivedMs;
        finishIfPlayed();
      }
    }

    function startedPlaying() {
      if (reply === null) {
        return;
      }
      reply.playing = true;
      if (!reply.started) {
        reply.started = true;
        send({ type: "PLAYBACK_STARTED" });
      }
    }

    function wentIdle() {
      if (reply !== null) {
        reply.playing = false;
        finishIfPlayed();
      }
    }

    function finishIfPlayed() {
      if (reply !== null && reply.ended && reply.unanswered.length === 0 && !reply.playing) {
        reply = null;
        send({ type: "PLAYBACK_DONE" });
      }
    }

    receive((command) => {
      if (command.type === "SPEAK") {
        speak(command.text);
      } else if (command.type === "SPEAK_END") {
        endSpeaking();
      } else {
        clear();
      }
    });
    return () => {
      aura.close();
      void player.close();
      devices.setLevel(() => 0);
    };
  });
}

export function heardText(
  reply: SpokenReply | null,
  { playedMs, totalMs }: { playedMs: number; totalMs: number },
): string {
  if (reply === null || reply.receivedMs === 0) {
    return "";
  }
  const charactersPerMs = reply.charactersPerMs ?? reply.firstFlushCharacters / reply.receivedMs;
  const heardMs = reply.receivedMs - (totalMs - playedMs);
  return spokenText(reply.text, (heardMs * charactersPerMs) / reply.text.length);
}
