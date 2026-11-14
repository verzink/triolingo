import type { LearnerTurn } from "@triolingo/shared/reply";
import type { SessionStart } from "@triolingo/shared/session";
import { describe, expect, test } from "vitest";
import {
  createActor,
  type EventObject,
  fromCallback,
  fromPromise,
  SimulatedClock,
  waitFor,
} from "xstate";
import {
  type ConversationActors,
  type ConversationStatus,
  conversationStatus,
  createConversationMachine,
  type ListenerCommand,
  type ListenerInput,
  type Notice,
  type ReplyInput,
  type SpeakerCommand,
  type SpeakerInput,
} from "./machine";

const session: SessionStart = {
  id: "3b0f6c2e-9d4a-4e71-8c5b-2f7a1d9e6b40",
  practiceLanguage: "es",
  flux: { model: "flux-general-multi", languageHint: "es", eotThreshold: 0.8, eotTimeoutMs: 7000 },
  tts: { voice: "aura-2-diana-es", speed: 1 },
  sessionMinutes: 10,
  firstSpeaker: "learner",
  partnerName: "Alex",
};

const partnerFirst: SessionStart = { ...session, firstSpeaker: "partner" };

const fiveMinutes = {
  createSession: fromPromise(async (): Promise<SessionStart> => ({
    ...session,
    sessionMinutes: 5,
  })),
};

const recording = new Blob([new Uint8Array(44)], { type: "audio/wav" });

function turn(text: string, endMs: number): LearnerTurn {
  return { text, atMs: endMs, startMs: endMs - 1500, endMs, trigger: "model" };
}

const order = turn("Quisiera un café con leche.", 4200);
const backchannel = turn("Ajá.", 7600);
const followUp = turn("Y también un cruasán, por favor.", 11800);
const trailing = turn("Quisiera un café y", 4200);
const continuation = turn("un cruasán, por favor.", 6400);
const correction = turn("Espera, mejor un té.", 9800);

function fakeCallback<TCommand extends EventObject, TInput>() {
  const calls: { inputs: TInput[]; commands: TCommand[]; stopped: number } = {
    inputs: [],
    commands: [],
    stopped: 0,
  };
  const logic = fromCallback<TCommand, TInput>(({ input, receive }) => {
    calls.inputs.push(input);
    receive((command) => {
      calls.commands.push(command);
    });
    return () => {
      calls.stopped += 1;
    };
  });
  return { calls, logic };
}

function create(actors: Partial<ConversationActors> = {}) {
  const listener = fakeCallback<ListenerCommand, ListenerInput>();
  const speaker = fakeCallback<SpeakerCommand, SpeakerInput>();
  const reply = fakeCallback<EventObject, ReplyInput>();
  const interrupts: { sessionId: string; spokenText: string }[] = [];
  const uploads: { sessionId: string; recording: Blob }[] = [];
  const clock = new SimulatedClock();
  const actor = createActor(
    createConversationMachine({
      createSession: fromPromise(async () => session),
      listener: listener.logic,
      speaker: speaker.logic,
      reply: reply.logic,
      interrupt: fromPromise(async ({ input }) => {
        interrupts.push(input);
      }),
      endSession: fromPromise(async ({ input }) => {
        uploads.push(input);
        return { kept: true };
      }),
      ...actors,
    }),
    { clock },
  ).start();
  const leave = (status: ConversationStatus) =>
    waitFor(actor, (snapshot) => conversationStatus(snapshot) !== status);
  return {
    actor,
    clock,
    listener: listener.calls,
    speaker: speaker.calls,
    reply: reply.calls,
    interrupts,
    uploads,
    initial: actor.getSnapshot().context,
    status: () => conversationStatus(actor.getSnapshot()),
    context: () => actor.getSnapshot().context,
    sessionCreated: () => waitFor(actor, (snapshot) => snapshot.context.session !== null),
    doneStarting: () => leave("starting"),
    doneSaving: () => leave("saving"),
  };
}

function start(actors?: Partial<ConversationActors>) {
  const conversation = create(actors);
  conversation.actor.send({ type: "START", microphoneId: "usb-mic" });
  return conversation;
}

async function startTalking(actors?: Partial<ConversationActors>) {
  const conversation = start(actors);
  await conversation.sessionCreated();
  conversation.actor.send({ type: "LISTENER_READY" });
  conversation.actor.send({ type: "SPEAKER_READY" });
  return conversation;
}

async function startSpeaking(actors?: Partial<ConversationActors>) {
  const conversation = await startTalking(actors);
  conversation.actor.send({ type: "TURN_ENDED", turn: order });
  conversation.actor.send({ type: "REPLY_SENTENCE", text: "¡Claro!" });
  conversation.actor.send({ type: "PLAYBACK_STARTED" });
  return conversation;
}

function sentTurns(reply: { inputs: ReplyInput[] }): LearnerTurn[][] {
  return reply.inputs.map(({ request }) => request.learnerTurns);
}

describe("starting", () => {
  test("listens once both devices are ready", async () => {
    const { actor, listener, speaker, reply, status, sessionCreated } = start();
    expect(status()).toBe("starting");

    await sessionCreated();
    expect(listener.inputs).toEqual([{ flux: session.flux, microphoneId: "usb-mic" }]);
    expect(speaker.inputs).toEqual([{ tts: session.tts }]);

    actor.send({ type: "LISTENER_READY" });
    actor.send({ type: "SPEAKER_READY" });
    expect(status()).toBe("listening");
    expect(reply.inputs).toEqual([]);
  });

  test("partner-first asks for a reply once both devices are ready", async () => {
    const { actor, reply, status, sessionCreated } = start({
      createSession: fromPromise(async () => partnerFirst),
    });
    await sessionCreated();

    actor.send({ type: "SPEAKER_READY" });
    expect(status()).toBe("starting");
    expect(reply.inputs).toEqual([]);

    actor.send({ type: "LISTENER_READY" });
    expect(sentTurns(reply)).toEqual([[]]);
    expect(status()).toBe("thinking");
  });

  test("back to idle when the session can't be created", async () => {
    const { listener, status, context, doneStarting } = start({
      createSession: fromPromise(() => Promise.reject(new Error("Network error"))),
    });

    await doneStarting();

    expect(status()).toBe("idle");
    expect(context().notice).toBe("startFailed");
    expect(listener.inputs).toEqual([]);
  });

  test("a throwing listener stops the voice and goes back to idle", async () => {
    const { speaker, status, context, doneStarting } = start({
      listener: fromCallback<ListenerCommand, ListenerInput>(() => {
        throw new Error("No audio input");
      }),
    });

    await doneStarting();

    expect(status()).toBe("idle");
    expect(speaker.stopped).toBe(1);
    expect(context().notice).toBe("listenerFailed");
  });

  test.each<["microphone" | "connection", Notice]>([
    ["microphone", "microphoneFailed"],
    ["connection", "listenerFailed"],
  ])("%s failure while connecting ends the session with a notice", async (reason, notice) => {
    const { actor, listener, status, context, sessionCreated } = start();
    await sessionCreated();

    actor.send({ type: "LISTENER_FAILED", reason });

    expect(status()).toBe("saving");
    expect(listener.commands).toEqual([{ type: "STOP_RECORDING" }]);
    expect(context().notice).toBe(notice);
  });
});

describe("replies", () => {
  test("sends a finished turn to the reply, skipping blank ones", async () => {
    const { actor, reply, status, context } = await startTalking();
    actor.send({ type: "SPEECH_STARTED" });
    actor.send({ type: "SPEECH_UPDATED", transcript: "Quisiera un café" });
    expect(context().learnerText).toBe("Quisiera un café");
    expect(status()).toBe("listening");

    actor.send({ type: "TURN_ENDED", turn: turn("  ", 2400) });
    expect(status()).toBe("listening");
    expect(reply.inputs).toEqual([]);

    actor.send({ type: "TURN_ENDED", turn: order });
    expect(reply.inputs).toEqual([
      { sessionId: session.id, language: "es", request: { learnerTurns: [order], wrapUp: false } },
    ]);
    expect(context().learnerText).toBe(order.text);
    expect(status()).toBe("thinking");
  });

  test("speaks the reply sentence by sentence", async () => {
    const { actor, clock, speaker, status, context } = await startTalking();
    actor.send({ type: "TURN_ENDED", turn: order });

    actor.send({ type: "REPLY_SENTENCE", text: "¡Claro!" });
    actor.send({ type: "PLAYBACK_STARTED" });
    expect(status()).toBe("speaking");
    actor.send({ type: "REPLY_SENTENCE", text: "¿De qué tamaño lo quieres?" });
    expect(context().partnerText).toBe("¡Claro! ¿De qué tamaño lo quieres?");
    actor.send({ type: "REPLY_DONE" });
    expect(speaker.commands).toEqual([
      { type: "SPEAK", text: "¡Claro!" },
      { type: "SPEAK", text: "¿De qué tamaño lo quieres?" },
      { type: "SPEAK_END" },
    ]);

    clock.increment(30_000);
    expect(status()).toBe("speaking");
    actor.send({ type: "PLAYBACK_DONE" });
    expect(status()).toBe("listening");
  });

  test("a backchannel during the reply goes out with the next turn", async () => {
    const { actor, reply, status, context } = await startSpeaking();
    actor.send({ type: "SPEECH_STARTED" });
    expect(context().learnerText).toBe("");
    actor.send({ type: "SPEECH_UPDATED", transcript: "Ajá" });
    expect(context().learnerText).toBe("Ajá");
    actor.send({ type: "TURN_ENDED", turn: backchannel });
    expect(status()).toBe("speaking");
    expect(reply.inputs).toHaveLength(1);

    actor.send({ type: "REPLY_DONE" });
    actor.send({ type: "PLAYBACK_DONE" });
    actor.send({ type: "TURN_ENDED", turn: followUp });

    expect(sentTurns(reply)).toEqual([[order], [backchannel, followUp]]);
    expect(context().partnerText).toBe("");
  });

  describe("when the reply fails", () => {
    test("REPLY_FAILED clears the voice and shows a notice", async () => {
      const { actor, speaker, reply, status, context } = await startTalking();
      actor.send({ type: "TURN_ENDED", turn: order });
      actor.send({ type: "REPLY_SENTENCE", text: "¡Claro!" });

      actor.send({ type: "REPLY_FAILED" });

      expect(status()).toBe("listening");
      expect(speaker.commands).toEqual([{ type: "SPEAK", text: "¡Claro!" }, { type: "CLEAR" }]);
      expect(reply.stopped).toBe(1);
      expect(context().notice).toBe("replyFailed");

      actor.send({ type: "SPEECH_STARTED" });
      expect(context()).toMatchObject({ notice: null, learnerText: "" });
    });

    test("a reply that doesn't start playing in 20 s is dropped", async () => {
      const { actor, clock, reply, status, context } = await startTalking();
      actor.send({ type: "TURN_ENDED", turn: order });
      clock.increment(19_999);
      expect(status()).toBe("thinking");

      clock.increment(1);

      expect(status()).toBe("listening");
      expect(reply.stopped).toBe(1);
      expect(context().notice).toBe("replyFailed");
    });

    test("a throwing reply is dropped too", async () => {
      const { actor, status, context } = await startTalking({
        reply: fromCallback<EventObject, ReplyInput>(() => {
          throw new Error("Bad reply request");
        }),
      });

      actor.send({ type: "TURN_ENDED", turn: order });

      expect(status()).toBe("listening");
      expect(context().notice).toBe("replyFailed");
    });
  });
});

describe("cutting the partner off", () => {
  test("takes two words, not one", async () => {
    const { actor, speaker, reply, status } = await startSpeaking();
    actor.send({ type: "SPEECH_STARTED" });

    actor.send({ type: "SPEECH_UPDATED", transcript: "Espera" });
    expect(status()).toBe("speaking");
    expect(reply.stopped).toBe(0);

    actor.send({ type: "SPEECH_UPDATED", transcript: "Espera, mejor" });
    expect(status()).toBe("listening");
    expect(speaker.commands.at(-1)).toEqual({ type: "CLEAR" });
    expect(reply.stopped).toBe(1);
  });

  test("the cut is reported once, before the next reply", async () => {
    const { actor, reply, interrupts, status } = await startSpeaking();
    actor.send({ type: "SPEECH_UPDATED", transcript: "Espera, mejor" });

    actor.send({ type: "SPEECH_CUT", heardText: "¡Claro! ¿De qué" });
    actor.send({ type: "TURN_ENDED", turn: correction });
    actor.send({ type: "PLAYBACK_DONE" });
    actor.send({ type: "SPEECH_UPDATED", transcript: "Y también" });
    expect(status()).toBe("thinking");
    expect(interrupts).toEqual([{ sessionId: session.id, spokenText: "¡Claro! ¿De qué" }]);
    expect(reply.inputs).toHaveLength(1);

    await waitFor(actor, () => reply.inputs.length === 2);
    actor.send({ type: "PLAYBACK_DONE" });
    actor.send({ type: "TURN_ENDED", turn: followUp });

    expect(sentTurns(reply)).toEqual([[order], [correction], [followUp]]);
    expect(interrupts).toHaveLength(1);
  });

  test("a cut before any audio is reported as empty", async () => {
    const { actor, speaker, reply, interrupts, status } = await startTalking();
    actor.send({ type: "TURN_ENDED", turn: order });

    actor.send({ type: "SPEECH_UPDATED", transcript: "Espera, mejor" });
    expect(status()).toBe("listening");
    expect(speaker.commands).toEqual([{ type: "CLEAR" }]);
    expect(reply.stopped).toBe(1);

    actor.send({ type: "SPEECH_CUT", heardText: "" });
    actor.send({ type: "TURN_ENDED", turn: correction });
    expect(interrupts).toEqual([{ sessionId: session.id, spokenText: "" }]);
  });

  test("the next reply goes out even if the report fails", async () => {
    const { actor, reply } = await startTalking({
      interrupt: fromPromise(() => Promise.reject(new Error("Network error"))),
    });
    actor.send({ type: "TURN_ENDED", turn: order });
    actor.send({ type: "REPLY_FAILED" });
    actor.send({ type: "SPEECH_CUT", heardText: "" });
    actor.send({ type: "TURN_ENDED", turn: correction });
    expect(reply.inputs).toHaveLength(1);

    await waitFor(actor, () => reply.inputs.length === 2);

    expect(sentTurns(reply)).toEqual([[order], [correction]]);
  });
});

describe("holding Space", () => {
  test("turns that end during a hold go out together on release", async () => {
    const { actor, reply, status } = await startTalking();
    actor.send({ type: "HOLD" });
    expect(status()).toBe("holding");

    actor.send({ type: "SPEECH_STARTED" });
    actor.send({ type: "TURN_ENDED", turn: order });
    actor.send({ type: "SPEECH_STARTED" });
    actor.send({ type: "TURN_ENDED", turn: followUp });
    expect(status()).toBe("holding");
    expect(reply.inputs).toEqual([]);

    actor.send({ type: "RELEASE" });
    expect(sentTurns(reply)).toEqual([[order, followUp]]);
    expect(status()).toBe("thinking");
  });

  test("a hold during the reply shows once playback is done", async () => {
    const { actor, reply, status } = await startTalking();
    actor.send({ type: "TURN_ENDED", turn: order });

    actor.send({ type: "HOLD" });
    expect(status()).toBe("thinking");
    actor.send({ type: "PLAYBACK_STARTED" });
    expect(status()).toBe("speaking");
    actor.send({ type: "PLAYBACK_DONE" });
    expect(status()).toBe("holding");

    actor.send({ type: "RELEASE" });
    expect(status()).toBe("listening");
    expect(reply.inputs).toHaveLength(1);
  });
});

describe("a turn that trails off", () => {
  test("gets its reply after a 2 s pause", async () => {
    const { actor, clock, reply, status } = await startTalking();
    actor.send({ type: "TURN_ENDED", turn: trailing });
    expect(status()).toBe("listening");
    clock.increment(1_999);
    expect(reply.inputs).toEqual([]);

    clock.increment(1);

    expect(sentTurns(reply)).toEqual([[trailing]]);
    expect(status()).toBe("thinking");
  });

  test.each([
    { type: "SPEECH_STARTED" },
    { type: "SPEECH_UPDATED", transcript: "un cruasán" },
  ] as const)("$type in the pause lets the learner finish the turn", async (event) => {
    const { actor, clock, reply } = await startTalking();
    actor.send({ type: "TURN_ENDED", turn: trailing });
    clock.increment(1_500);
    actor.send(event);
    clock.increment(5_000);
    expect(reply.inputs).toEqual([]);

    actor.send({ type: "TURN_ENDED", turn: continuation });
    expect(sentTurns(reply)).toEqual([[trailing, continuation]]);
  });

  test("HOLD after it trails off keeps the reply until RELEASE", async () => {
    const { actor, clock, reply, status } = await startTalking();
    actor.send({ type: "TURN_ENDED", turn: trailing });
    actor.send({ type: "HOLD" });
    clock.increment(10_000);
    expect(status()).toBe("holding");
    expect(reply.inputs).toEqual([]);

    actor.send({ type: "RELEASE" });
    expect(sentTurns(reply)).toEqual([[trailing]]);
  });
});

describe("ending", () => {
  test("END winds down and uploads the recording", async () => {
    const { actor, listener, speaker, reply, uploads, status, context, doneSaving } =
      await startTalking();
    actor.send({ type: "TURN_ENDED", turn: order });

    actor.send({ type: "END" });
    expect(status()).toBe("saving");
    expect(listener.commands).toEqual([{ type: "STOP_RECORDING" }]);
    expect(speaker.stopped).toBe(1);
    expect(reply.stopped).toBe(1);
    expect(listener.stopped).toBe(0);

    actor.send({ type: "RECORDING", recording });
    await doneSaving();
    expect(status()).toBe("ended");
    expect(uploads).toEqual([{ sessionId: session.id, recording }]);
    expect(uploads[0]?.recording).toBe(recording);
    expect(context().result).toEqual({ kept: true });
    expect(listener.stopped).toBe(1);
  });

  test("gives up after 5 s without a recording", async () => {
    const { actor, clock, listener, status, context } = await startTalking();
    actor.send({ type: "END" });
    clock.increment(4_999);
    expect(status()).toBe("saving");

    clock.increment(1);

    expect(status()).toBe("idle");
    expect(context().notice).toBe("saveFailed");
    expect(listener.stopped).toBe(1);
  });

  test("a failed upload is retried with the same recording", async () => {
    const uploaded: Blob[] = [];
    const { actor, status, context, doneSaving } = await startTalking({
      endSession: fromPromise(async ({ input }) => {
        uploaded.push(input.recording);
        if (uploaded.length === 1) {
          throw new Error("Network error");
        }
        return { kept: true };
      }),
    });
    actor.send({ type: "END" });
    actor.send({ type: "RECORDING", recording });
    await doneSaving();
    expect(status()).toBe("saveFailed");

    actor.send({ type: "START", microphoneId: null });
    expect(status()).toBe("saveFailed");
    expect(context().recording).toBe(recording);

    actor.send({ type: "RETRY" });
    expect(status()).toBe("saving");
    await doneSaving();
    expect(status()).toBe("ended");
    expect(uploaded).toHaveLength(2);
    expect(uploaded[1]).toBe(recording);
  });

  test("a throwing speaker ends the session with a notice", async () => {
    const { actor, status, context } = await startTalking({
      speaker: fromCallback<SpeakerCommand, SpeakerInput>(({ receive }) => {
        receive(() => {
          throw new Error("Audio output closed");
        });
      }),
    });
    actor.send({ type: "TURN_ENDED", turn: order });

    actor.send({ type: "REPLY_SENTENCE", text: "¡Claro!" });

    expect(status()).toBe("saving");
    expect(context().notice).toBe("speakerFailed");
  });

  test("FORGET clears the notice and goes back to idle", async () => {
    const { actor, status, context, doneSaving } = await startTalking();
    actor.send({ type: "SPEAKER_FAILED" });
    actor.send({ type: "RECORDING", recording });
    await doneSaving();
    expect(context().notice).toBe("speakerFailed");

    actor.send({ type: "FORGET" });

    expect(status()).toBe("idle");
    expect(context().notice).toBeNull();
  });

  test("START after the end begins again from a fresh context", async () => {
    const { actor, listener, initial, status, context, sessionCreated, doneSaving } =
      await startTalking();
    actor.send({ type: "TURN_ENDED", turn: order });
    actor.send({ type: "REPLY_SENTENCE", text: "¡Claro!" });
    actor.send({ type: "TURN_ENDED", turn: backchannel });
    actor.send({ type: "SPEAKER_FAILED" });
    actor.send({ type: "RECORDING", recording });
    await doneSaving();
    expect(status()).toBe("ended");

    actor.send({ type: "START", microphoneId: "headset" });
    expect(status()).toBe("starting");
    expect(context()).toEqual({ ...initial, microphoneId: "headset" });

    await sessionCreated();
    expect(listener.inputs).toEqual([
      { flux: session.flux, microphoneId: "usb-mic" },
      { flux: session.flux, microphoneId: "headset" },
    ]);
  });
});

// Wrap-up at 4:15, time up at 5:00. Each test moves the clock to 4:15 first because
// SimulatedClock only fires timers that already exist.
describe("in a 5-minute session", () => {
  test("only the first reply after 4:15 asks to wrap up", async () => {
    const { actor, clock, reply } = await startTalking(fiveMinutes);
    clock.increment(254_999);
    actor.send({ type: "TURN_ENDED", turn: order });
    actor.send({ type: "PLAYBACK_DONE" });
    clock.increment(1);
    actor.send({ type: "TURN_ENDED", turn: followUp });
    actor.send({ type: "PLAYBACK_DONE" });
    actor.send({ type: "TURN_ENDED", turn: correction });

    expect(reply.inputs.map(({ request }) => request.wrapUp)).toEqual([false, true, false]);
  });

  test("time up ends the session at once when listening", async () => {
    const { clock, listener, status } = await startTalking(fiveMinutes);
    clock.increment(255_000);
    clock.increment(44_999);
    expect(status()).toBe("listening");
    expect(listener.commands).toEqual([]);

    clock.increment(1);

    expect(status()).toBe("saving");
    expect(listener.commands).toEqual([{ type: "STOP_RECORDING" }]);
  });

  test("time up waits out the learner's turn and the reply", async () => {
    const { actor, clock, listener, reply, status } = await startTalking(fiveMinutes);
    clock.increment(255_000);
    clock.increment(40_000);
    actor.send({ type: "SPEECH_STARTED" });
    clock.increment(5_000);
    expect(status()).toBe("listening");

    actor.send({ type: "TURN_ENDED", turn: order });
    actor.send({ type: "REPLY_SENTENCE", text: "¡Claro!" });
    actor.send({ type: "PLAYBACK_STARTED" });
    actor.send({ type: "REPLY_DONE" });
    expect(sentTurns(reply)).toEqual([[order]]);
    expect(status()).toBe("speaking");
    expect(listener.commands).toEqual([]);

    actor.send({ type: "PLAYBACK_DONE" });

    expect(status()).toBe("saving");
    expect(listener.commands).toEqual([{ type: "STOP_RECORDING" }]);
  });

  test("time up during a hold ends the session at release", async () => {
    const { actor, clock, reply, status } = await startTalking(fiveMinutes);
    actor.send({ type: "HOLD" });
    clock.increment(255_000);
    clock.increment(45_000);
    expect(status()).toBe("holding");

    actor.send({ type: "RELEASE" });

    expect(status()).toBe("saving");
    expect(reply.inputs).toEqual([]);
  });

  test("a turn held at time up still gets its reply", async () => {
    const { actor, clock, reply, status } = await startTalking(fiveMinutes);
    actor.send({ type: "HOLD" });
    actor.send({ type: "TURN_ENDED", turn: order });
    clock.increment(255_000);
    clock.increment(45_000);

    actor.send({ type: "RELEASE" });
    expect(sentTurns(reply)).toEqual([[order]]);
    expect(status()).toBe("thinking");

    actor.send({ type: "PLAYBACK_STARTED" });
    actor.send({ type: "PLAYBACK_DONE" });
    expect(status()).toBe("saving");
  });
});
