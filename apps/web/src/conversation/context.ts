import { createActorContext } from "@xstate/react";
import { createConversationMachine } from "./machine";
import { createVoice } from "./voice";

const voice = createVoice();

export const Conversation = createActorContext(createConversationMachine(voice.actors));
export const voiceLevels = voice.levels;
