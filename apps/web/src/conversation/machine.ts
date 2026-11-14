import type { LanguageCode } from "@triolingo/shared/languages";
import type { LearnerTurn, ReplyRequest } from "@triolingo/shared/reply";
import type { SessionEnd, SessionStart } from "@triolingo/shared/session";
import {
  and,
  assertEvent,
  assign,
  type CallbackActorLogic,
  type EventObject,
  type PromiseActorLogic,
  sendTo,
  setup,
  type SnapshotFrom,
  stateIn,
} from "xstate";
import { soundsUnfinished } from "./unfinished";

export type ListenerInput = { flux: SessionStart["flux"]; microphoneId: string | null };
export type SpeakerInput = { tts: SessionStart["tts"] };
export type ReplyInput = { sessionId: string; language: LanguageCode; request: ReplyRequest };

export type ListenerCommand = { type: "STOP_RECORDING" };
export type SpeakerCommand =
  | { type: "SPEAK"; text: string }
  | { type: "SPEAK_END" }
  | { type: "CLEAR" };

export type ConversationActors = {
  createSession: PromiseActorLogic<SessionStart>;
  listener: CallbackActorLogic<ListenerCommand, ListenerInput>;
  speaker: CallbackActorLogic<SpeakerCommand, SpeakerInput>;
  reply: CallbackActorLogic<EventObject, ReplyInput>;
  interrupt: PromiseActorLogic<void, { sessionId: string; spokenText: string }>;
  endSession: PromiseActorLogic<SessionEnd, { sessionId: string; recording: Blob }>;
};

export type ListenerEvent =
  | { type: "LISTENER_READY" }
  | { type: "SPEECH_STARTED" }
  | { type: "SPEECH_UPDATED"; transcript: string }
  | { type: "TURN_ENDED"; turn: LearnerTurn }
  | { type: "LISTENER_FAILED"; reason: "microphone" | "connection" }
  | { type: "RECORDING"; recording: Blob };

export type SpeakerEvent =
  | { type: "SPEAKER_READY" }
  | { type: "PLAYBACK_STARTED" }
  | { type: "PLAYBACK_DONE" }
  | { type: "SPEECH_CUT"; heardText: string }
  | { type: "SPEAKER_FAILED" };

export type PartnerReplyEvent =
  | { type: "REPLY_SENTENCE"; text: string }
  | { type: "REPLY_DONE" }
  | { type: "REPLY_FAILED" };

type UserEvent =
  | { type: "START"; microphoneId: string | null }
  | { type: "END" }
  | { type: "HOLD" }
  | { type: "RELEASE" }
  | { type: "RETRY" }
  | { type: "FORGET" };

type ConversationEvent = UserEvent | ListenerEvent | SpeakerEvent | PartnerReplyEvent;

export type Notice =
  | "startFailed"
  | "microphoneFailed"
  | "listenerFailed"
  | "speakerFailed"
  | "replyFailed"
  | "saveFailed";

const conversationStatuses = [
  "idle",
  "starting",
  "thinking",
  "speaking",
  "holding",
  "listening",
  "saving",
  "saveFailed",
  "ended",
] as const;

export type ConversationStatus = (typeof conversationStatuses)[number];

type ConversationContext = {
  session: SessionStart | null;
  microphoneId: string | null;
  pending: LearnerTurn[];
  request: ReplyRequest;
  wrapUp: "waiting" | "due" | "sent";
  learnerText: string;
  partnerText: string;
  heardText: string | null;
  notice: Notice | null;
  recording: Blob | null;
  result: SessionEnd | null;
};

const types: {
  context?: ConversationContext;
  events?: ConversationEvent;
  tags?: ConversationStatus;
} = {};

const initialContext: ConversationContext = {
  session: null,
  microphoneId: null,
  pending: [],
  request: { learnerTurns: [], wrapUp: false },
  wrapUp: "waiting",
  learnerText: "",
  partnerText: "",
  heardText: null,
  notice: null,
  recording: null,
  result: null,
};

// How long before the end the partner is asked to start wrapping up.
const wrapUpTime = 45_000;

function required<T>(value: T | null): T {
  if (value === null) {
    throw new Error("Context value is not set");
  }
  return value;
}

function withTurn(pending: LearnerTurn[], turn: LearnerTurn): LearnerTurn[] {
  return turn.text.trim() === "" ? pending : [...pending, turn];
}

const endOfTurn = [
  { guard: "held", target: "listening", actions: "addTurn" },
  { guard: "nothingPending", target: "listening", actions: "addTurn" },
  { guard: "lastTurnUnfinished", target: "lingering", actions: "addTurn" },
  { target: "partnerTurn", actions: "addTurn" },
] as const;

const learnerSpeech = {
  SPEECH_STARTED: { target: "userSpeaking", actions: ["clearLearnerText", "clearNotice"] },
  SPEECH_UPDATED: { target: "userSpeaking", actions: "showTranscript" },
  TURN_ENDED: endOfTurn,
} as const;

const dropReply = {
  target: "#turn.listening",
  actions: ["clearSpeech", { type: "notify", params: "replyFailed" }],
} as const;

const speakerFailure = {
  target: "ending",
  actions: { type: "notify", params: "speakerFailed" },
} as const;

export function createConversationMachine(actors: ConversationActors) {
  return setup({
    types,
    actors,
    guards: {
      partnerSpeaksFirst: ({ context }) => context.session?.firstSpeaker === "partner",
      held: stateIn("#hold.held"),
      turnsPending: ({ context }) => context.pending.length > 0,
      nothingPending: ({ context, event }) => {
        assertEvent(event, "TURN_ENDED");
        return withTurn(context.pending, event.turn).length === 0;
      },
      lastTurnUnfinished: ({ context, event }) => {
        assertEvent(event, "TURN_ENDED");
        const last = withTurn(context.pending, event.turn).at(-1);
        return (
          last !== undefined &&
          soundsUnfinished(last.text, required(context.session).practiceLanguage)
        );
      },
      bargesIn: ({ event }) => {
        assertEvent(event, "SPEECH_UPDATED");
        return event.transcript.trim().split(/\s+/).length >= 2;
      },
      cutUnreported: ({ context }) => context.heardText !== null,
      timeToEnd: and([
        stateIn("#clock.timeUp"),
        stateIn("#turn.listening"),
        stateIn("#hold.released"),
      ]),
    },
    actions: {
      reset: assign(({ event }) => {
        assertEvent(event, "START");
        return { ...initialContext, microphoneId: event.microphoneId };
      }),
      storeSession: assign((_, session: SessionStart) => ({ session })),
      notify: assign((_, notice: Notice) => ({ notice })),
      clearNotice: assign({ notice: null }),
      clearLearnerText: assign({ learnerText: "" }),
      showTranscript: assign(({ event }) => {
        assertEvent(event, "SPEECH_UPDATED");
        return { learnerText: event.transcript };
      }),
      addTurn: assign(({ context, event }) => {
        assertEvent(event, "TURN_ENDED");
        return { pending: withTurn(context.pending, event.turn), learnerText: event.turn.text };
      }),
      prepareReply: assign(({ context }) => {
        const due = context.wrapUp === "due";
        return {
          request: { learnerTurns: context.pending, wrapUp: due },
          wrapUp: due ? "sent" : context.wrapUp,
          pending: [],
          partnerText: "",
        };
      }),
      speak: sendTo("speaker", ({ event }) => {
        assertEvent(event, "REPLY_SENTENCE");
        return { type: "SPEAK", text: event.text } satisfies SpeakerCommand;
      }),
      showSentence: assign(({ context, event }) => {
        assertEvent(event, "REPLY_SENTENCE");
        return { partnerText: `${context.partnerText} ${event.text}`.trimStart() };
      }),
      finishSpeaking: sendTo("speaker", { type: "SPEAK_END" } satisfies SpeakerCommand),
      clearSpeech: sendTo("speaker", { type: "CLEAR" } satisfies SpeakerCommand),
      storeHeardText: assign(({ event }) => {
        assertEvent(event, "SPEECH_CUT");
        return { heardText: event.heardText };
      }),
      clearHeardText: assign({ heardText: null }),
      markWrapUpDue: assign({ wrapUp: "due" }),
      stopRecording: sendTo("listener", { type: "STOP_RECORDING" } satisfies ListenerCommand),
      storeRecording: assign(({ event }) => {
        assertEvent(event, "RECORDING");
        return { recording: event.recording };
      }),
      storeResult: assign((_, result: SessionEnd) => ({ result })),
    },
    delays: {
      lingerTime: 2_000,
      replyTimeout: 20_000,
      recordingTimeout: 5_000,
      untilWrapUp: ({ context }) => required(context.session).sessionMinutes * 60_000 - wrapUpTime,
      wrapUpTime,
    },
  }).createMachine({
    id: "conversation",
    context: initialContext,
    initial: "idle",
    states: {
      idle: {
        tags: "idle",
        on: { START: "preparing" },
      },
      preparing: {
        tags: "starting",
        entry: "reset",
        invoke: {
          src: "createSession",
          onDone: {
            target: "session",
            actions: { type: "storeSession", params: ({ event }) => event.output },
          },
          onError: { target: "idle", actions: { type: "notify", params: "startFailed" } },
        },
      },
      session: {
        invoke: {
          src: "listener",
          id: "listener",
          input: ({ context }) => ({
            flux: required(context.session).flux,
            microphoneId: context.microphoneId,
          }),
          onError: { target: "idle", actions: { type: "notify", params: "listenerFailed" } },
        },
        initial: "voice",
        states: {
          voice: {
            invoke: {
              src: "speaker",
              id: "speaker",
              input: ({ context }) => ({ tts: required(context.session).tts }),
              onError: speakerFailure,
            },
            on: {
              LISTENER_FAILED: {
                target: "ending",
                actions: {
                  type: "notify",
                  params: ({ event }) =>
                    event.reason === "microphone" ? "microphoneFailed" : "listenerFailed",
                },
              },
              SPEAKER_FAILED: speakerFailure,
              END: "ending",
            },
            initial: "connecting",
            states: {
              connecting: {
                tags: "starting",
                type: "parallel",
                states: {
                  listener: {
                    initial: "waiting",
                    states: {
                      waiting: { on: { LISTENER_READY: "ready" } },
                      ready: { type: "final" },
                    },
                  },
                  speaker: {
                    initial: "waiting",
                    states: {
                      waiting: { on: { SPEAKER_READY: "ready" } },
                      ready: { type: "final" },
                    },
                  },
                },
                onDone: "talk",
              },
              talk: {
                type: "parallel",
                always: { guard: "timeToEnd", target: "#conversation.session.ending" },
                on: { SPEECH_CUT: { actions: "storeHeardText" } },
                states: {
                  turn: {
                    id: "turn",
                    initial: "opening",
                    on: {
                      SPEECH_STARTED: { actions: ["clearLearnerText", "clearNotice"] },
                      SPEECH_UPDATED: { actions: "showTranscript" },
                    },
                    states: {
                      opening: {
                        always: [
                          { guard: "partnerSpeaksFirst", target: "partnerTurn" },
                          { target: "listening" },
                        ],
                      },
                      listening: {
                        tags: "listening",
                        on: {
                          ...learnerSpeech,
                          RELEASE: { guard: "turnsPending", target: "partnerTurn" },
                        },
                      },
                      userSpeaking: {
                        tags: "listening",
                        on: { TURN_ENDED: endOfTurn },
                      },
                      lingering: {
                        tags: "listening",
                        on: { ...learnerSpeech, HOLD: "listening" },
                        after: { lingerTime: "partnerTurn" },
                      },
                      partnerTurn: {
                        on: { TURN_ENDED: { actions: "addTurn" } },
                        initial: "opening",
                        states: {
                          opening: {
                            always: [
                              { guard: "cutUnreported", target: "reporting" },
                              { target: "replying" },
                            ],
                          },
                          reporting: {
                            tags: "thinking",
                            exit: "clearHeardText",
                            invoke: {
                              src: "interrupt",
                              input: ({ context }) => ({
                                sessionId: required(context.session).id,
                                spokenText: required(context.heardText),
                              }),
                              onDone: "replying",
                              onError: "replying",
                            },
                          },
                          replying: {
                            entry: "prepareReply",
                            invoke: {
                              src: "reply",
                              input: ({ context }) => {
                                const session = required(context.session);
                                return {
                                  sessionId: session.id,
                                  language: session.practiceLanguage,
                                  request: context.request,
                                };
                              },
                              onError: dropReply,
                            },
                            on: {
                              REPLY_SENTENCE: { actions: ["speak", "showSentence"] },
                              REPLY_DONE: { actions: "finishSpeaking" },
                              PLAYBACK_DONE: "#turn.listening",
                              REPLY_FAILED: dropReply,
                              SPEECH_UPDATED: {
                                guard: "bargesIn",
                                target: "#turn.userSpeaking",
                                actions: ["clearSpeech", "showTranscript"],
                              },
                            },
                            initial: "thinking",
                            states: {
                              thinking: {
                                tags: "thinking",
                                on: { PLAYBACK_STARTED: "speaking" },
                                after: { replyTimeout: dropReply },
                              },
                              speaking: {
                                tags: "speaking",
                              },
                            },
                          },
                        },
                      },
                    },
                  },
                  hold: {
                    id: "hold",
                    initial: "released",
                    states: {
                      released: { on: { HOLD: "held" } },
                      held: { tags: "holding", on: { RELEASE: "released" } },
                    },
                  },
                  clock: {
                    id: "clock",
                    initial: "running",
                    states: {
                      running: { after: { untilWrapUp: "wrappingUp" } },
                      wrappingUp: { entry: "markWrapUpDue", after: { wrapUpTime: "timeUp" } },
                      timeUp: {},
                    },
                  },
                },
              },
            },
          },
          ending: {
            tags: "saving",
            entry: "stopRecording",
            on: {
              RECORDING: { target: "#conversation.uploading", actions: "storeRecording" },
            },
            after: {
              recordingTimeout: {
                target: "#conversation.idle",
                actions: { type: "notify", params: "saveFailed" },
              },
            },
          },
        },
      },
      uploading: {
        tags: "saving",
        invoke: {
          src: "endSession",
          input: ({ context }) => ({
            sessionId: required(context.session).id,
            recording: required(context.recording),
          }),
          onDone: {
            target: "ended",
            actions: { type: "storeResult", params: ({ event }) => event.output },
          },
          onError: "uploadFailed",
        },
      },
      uploadFailed: {
        tags: "saveFailed",
        on: { RETRY: "uploading" },
      },
      ended: {
        tags: "ended",
        on: { START: "preparing", FORGET: { target: "idle", actions: "clearNotice" } },
      },
    },
  });
}

export function conversationStatus(
  snapshot: SnapshotFrom<ReturnType<typeof createConversationMachine>>,
): ConversationStatus {
  return conversationStatuses.find((status) => snapshot.hasTag(status)) ?? "idle";
}
