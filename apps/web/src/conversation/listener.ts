import type { LearnerTurn } from "@triolingo/shared/reply";
import { encodeWav, recordingSampleRate } from "@triolingo/shared/wav";
import { type CallbackActorLogic, fromCallback } from "xstate";
import type { Microphone, openMicrophone } from "../audio/microphone";
import { type FluxMessage, type FluxSocket, fluxUrl, openFlux } from "./flux";
import type { ListenerCommand, ListenerEvent, ListenerInput } from "./machine";

type TurnInfo = Extract<FluxMessage, { type: "TurnInfo" }>;

export function createListener(devices: {
  openMicrophone: typeof openMicrophone;
  setLevel: (level: () => number) => void;
}): CallbackActorLogic<ListenerCommand, ListenerInput> {
  return fromCallback(({ input, sendBack, receive }) => {
    const chunks: Int16Array<ArrayBuffer>[] = [];
    let samples = 0;
    let microphone: Microphone | null = null;
    let flux: FluxSocket | null = null;
    let fluxConnected = false;
    let failed = false;
    let released = false;
    const send: (event: ListenerEvent) => void = sendBack;

    function recordedMs() {
      return Math.round((samples * 1000) / recordingSampleRate);
    }

    function fail(reason: "microphone" | "connection") {
      if (!failed) {
        failed = true;
        send({ type: "LISTENER_FAILED", reason });
      }
    }

    function connect(offsetMs: number): FluxSocket {
      let connected = false;
      const onTurnInfo = followTurns(offsetMs, recordedMs, send);
      return openFlux(fluxUrl(input.flux), {
        onMessage: (message) => {
          if (message.type === "Connected") {
            if (microphone !== null && !fluxConnected) {
              send({ type: "LISTENER_READY" });
            }
            connected = true;
            fluxConnected = true;
          } else if (message.type === "TurnInfo") {
            onTurnInfo(message);
          }
        },
        onClose: () => {
          if (connected) {
            flux = connect(recordedMs());
          } else {
            flux = null;
            fail("connection");
          }
        },
      });
    }

    function record(chunk: Int16Array<ArrayBuffer>) {
      if (!released) {
        chunks.push(chunk);
        samples += chunk.length;
        flux?.sendAudio(chunk);
      }
    }

    function microphoneOpened(opened: Microphone) {
      if (released) {
        void opened.stop();
        return;
      }
      microphone = opened;
      devices.setLevel(opened.level);
      if (fluxConnected) {
        send({ type: "LISTENER_READY" });
      }
    }

    function microphoneFailed() {
      if (!released) {
        fail("microphone");
        closeFlux();
      }
    }

    function closeFlux() {
      flux?.close();
      flux = null;
    }

    function release() {
      if (!released) {
        released = true;
        void microphone?.stop();
        closeFlux();
        devices.setLevel(() => 0);
      }
    }

    flux = connect(0);
    devices
      .openMicrophone({ deviceId: input.microphoneId, onChunk: record, onEnded: microphoneFailed })
      .then(microphoneOpened, microphoneFailed);
    receive(() => {
      if (!released) {
        send({ type: "RECORDING", recording: encodeWav(chunks, recordingSampleRate) });
        release();
      }
    });
    return release;
  });
}

function followTurns(
  offsetMs: number,
  recordedMs: () => number,
  send: (event: ListenerEvent) => void,
) {
  let shown = "";
  return (message: TurnInfo) => {
    if (message.event === "EndOfTurn") {
      shown = "";
      send({ type: "TURN_ENDED", turn: learnerTurn(message, recordedMs(), offsetMs) });
      return;
    }
    if (message.event === "StartOfTurn") {
      shown = "";
      send({ type: "SPEECH_STARTED" });
    }
    if (message.transcript !== "" && message.transcript !== shown) {
      shown = message.transcript;
      send({ type: "SPEECH_UPDATED", transcript: message.transcript });
    }
  };
}

function learnerTurn(
  { transcript, words, trigger }: TurnInfo,
  atMs: number,
  offsetMs: number,
): LearnerTurn {
  const first = words[0];
  const last = words.at(-1);
  return {
    text: transcript.trim(),
    atMs,
    startMs: first === undefined ? atMs : offsetMs + Math.round(first.start * 1000),
    endMs: last === undefined ? atMs : offsetMs + Math.round(last.end * 1000),
    trigger: trigger ?? "model",
  };
}
