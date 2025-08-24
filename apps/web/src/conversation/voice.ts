import { fromPromise } from "xstate";
import { createSession, endSession, interruptReply } from "../api/sessions";
import type { AudioLevels } from "../audio/level";
import { openMicrophone } from "../audio/microphone";
import { createPlayer } from "../audio/player";
import { createListener } from "./listener";
import type { ConversationActors } from "./machine";
import { replyActor } from "./reply";
import { createSpeaker } from "./speaker";

const interruptTimeoutMs = 2000;
const silence = () => 0;

export function createVoice(): { actors: ConversationActors; levels: AudioLevels } {
  let microphoneLevel = silence;
  let partnerLevel = silence;
  return {
    actors: {
      createSession: fromPromise(({ signal }) => createSession(signal)),
      listener: createListener({
        openMicrophone,
        setLevel: (level) => {
          microphoneLevel = level;
        },
      }),
      speaker: createSpeaker({
        createPlayer,
        setLevel: (level) => {
          partnerLevel = level;
        },
      }),
      reply: replyActor,
      interrupt: fromPromise(({ input, signal }) =>
        interruptReply(
          input.sessionId,
          input.spokenText,
          AbortSignal.any([signal, AbortSignal.timeout(interruptTimeoutMs)]),
        ),
      ),
      endSession: fromPromise(({ input, signal }) =>
        endSession(input.sessionId, input.recording, signal),
      ),
    },
    levels: {
      microphone: () => microphoneLevel(),
      partner: () => partnerLevel(),
    },
  };
}
