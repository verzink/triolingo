import type { LearnerTurn } from "@triolingo/shared/reply";
import type { SessionEnd, SessionStart } from "@triolingo/shared/session";
import { expect, test } from "vitest";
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
  flux: {
    model: "flux-general-multi",
    languageHint: "es",
    eotThreshold: 0.8,
    eotTimeoutMs: 7000,
  },
  tts: { voice: "aura-2-diana-es", speed: 1 },
  sessionMinutes: 10,
  firstSpeaker: "learner",
  partnerName: "Alex",
};

const partnerFirst: SessionStart = { ...session, firstSpeaker: "partner" };

const fiveMinuteSession: SessionStart = { ...session, sessionMinutes: 5 };
const fiveMinutes = { createSession: fromPromise(async () => fiveMinuteSession) };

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
  return {
    actor,
    clock,
    listener: listener.calls,
    speaker: speaker.calls,
    reply: reply.calls,
    interrupts,
    uploads,
    status: () => conversationStatus(actor.getSnapshot()),
    context: () => actor.getSnapshot().context,
    sessionCreated: () => waitFor(actor, (snapshot) => snapshot.context.session !== null),
    doneSaving: () => waitFor(actor, (snapshot) => conversationStatus(snapshot) !== "saving"),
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

function sentTurns(reply: { inputs: ReplyInput[] }): LearnerTurn[][] {
  return reply.inputs.map(({ request }) => request.learnerTurns);
}

test.each([
  ["SPEAKER_READY", "LISTENER_READY"],
  ["LISTENER_READY", "SPEAKER_READY"],
] as const)(
  "with the partner first, the first reply waits for %s and %s",
  async (first, second) => {
    const { actor, listener, speaker, reply, status, sessionCreated } = start({
      createSession: fromPromise(async () => partnerFirst),
    });
    expect(status()).toBe("starting");

    await sessionCreated();
    expect(listener.inputs).toEqual([{ flux: session.flux, microphoneId: "usb-mic" }]);
    expect(speaker.inputs).toEqual([{ tts: session.tts }]);

    actor.send({ type: first });
    expect(status()).toBe("starting");
    expect(reply.inputs).toEqual([]);

    actor.send({ type: second });
    expect(reply.inputs).toEqual([
      { sessionId: session.id, language: "es", request: { learnerTurns: [], wrapUp: false } },
    ]);
    expect(status()).toBe("thinking");
  },
);

test("the learner's turn is sent and the reply is spoken sentence by sentence", async () => {
  const { actor, clock, speaker, reply, status, context } = await startTalking();
  expect(status()).toBe("listening");

  actor.send({ type: "SPEECH_STARTED" });
  actor.send({ type: "SPEECH_UPDATED", transcript: "Quisiera un café" });
  expect(context().learnerText).toBe("Quisiera un café");
  expect(status()).toBe("listening");

  actor.send({ type: "TURN_ENDED", turn: order });
  expect(reply.inputs).toEqual([
    { sessionId: session.id, language: "es", request: { learnerTurns: [order], wrapUp: false } },
  ]);
  expect(context().learnerText).toBe(order.text);
  expect(status()).toBe("thinking");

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

test.each(["", "  "])("a turn with the text %j sends nothing and keeps listening", async (text) => {
  const { actor, reply, status } = await startTalking();
  actor.send({ type: "SPEECH_STARTED" });
  actor.send({ type: "TURN_ENDED", turn: turn(text, 2400) });
  expect(status()).toBe("listening");
  expect(reply.inputs).toEqual([]);

  actor.send({ type: "TURN_ENDED", turn: order });
  expect(sentTurns(reply)).toEqual([[order]]);
});

test("a backchannel during the reply goes out with the next turn, in order", async () => {
  const { actor, reply, status, context } = await startTalking();
  actor.send({ type: "TURN_ENDED", turn: order });
  actor.send({ type: "REPLY_SENTENCE", text: "¡Claro!" });
  actor.send({ type: "PLAYBACK_STARTED" });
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

test("a failed reply clears the voice and shows a notice until the learner speaks again", async () => {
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

test("a reply that doesn't start playing within 20 s is dropped the same way", async () => {
  const { actor, clock, speaker, reply, status, context } = await startTalking();
  actor.send({ type: "TURN_ENDED", turn: order });
  clock.increment(19_999);
  expect(status()).toBe("thinking");

  clock.increment(1);
  expect(status()).toBe("listening");
  expect(speaker.commands).toEqual([{ type: "CLEAR" }]);
  expect(reply.stopped).toBe(1);
  expect(context().notice).toBe("replyFailed");
});

test("END stops the voice and the reply and uploads the session's recording", async () => {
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

test("a failed upload can be retried with the same recording", async () => {
  const uploaded: Blob[] = [];
  const { actor, status, doneSaving } = await startTalking({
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

  actor.send({ type: "RETRY" });
  expect(status()).toBe("saving");
  await doneSaving();
  expect(status()).toBe("ended");
  expect(uploaded).toHaveLength(2);
  expect(uploaded[1]).toBe(recording);
});

test("START after a failed upload changes nothing, so the recording waits for a retry", async () => {
  const { actor, status, context, doneSaving } = await startTalking({
    endSession: fromPromise(() => Promise.reject(new Error("Network error"))),
  });
  actor.send({ type: "END" });
  actor.send({ type: "RECORDING", recording });
  await doneSaving();
  expect(status()).toBe("saveFailed");

  actor.send({ type: "START", microphoneId: null });

  expect(status()).toBe("saveFailed");
  expect(context().recording).toBe(recording);
});

test("a session that can't be created goes back to idle with a notice", async () => {
  const { actor, listener, status, context } = start({
    createSession: fromPromise(() => Promise.reject(new Error("Network error"))),
  });
  await waitFor(actor, (snapshot) => conversationStatus(snapshot) !== "starting");
  expect(status()).toBe("idle");
  expect(context().notice).toBe("startFailed");
  expect(listener.inputs).toEqual([]);
});

test.each<["microphone" | "connection", Notice]>([
  ["microphone", "microphoneFailed"],
  ["connection", "listenerFailed"],
])("a %s failure while connecting still saves the session", async (reason, notice) => {
  const { actor, listener, uploads, status, context, sessionCreated, doneSaving } = start();
  await sessionCreated();
  actor.send({ type: "LISTENER_FAILED", reason });
  expect(status()).toBe("saving");
  expect(listener.commands).toEqual([{ type: "STOP_RECORDING" }]);

  actor.send({ type: "RECORDING", recording });
  await doneSaving();
  expect(status()).toBe("ended");
  expect(uploads).toHaveLength(1);
  expect(context().notice).toBe(notice);
});

test("a voice failure while talking ends the session with a notice", async () => {
  const { actor, listener, speaker, status, context } = await startTalking();
  actor.send({ type: "SPEAKER_FAILED" });
  expect(status()).toBe("saving");
  expect(listener.commands).toEqual([{ type: "STOP_RECORDING" }]);
  expect(speaker.stopped).toBe(1);
  expect(context().notice).toBe("speakerFailed");
});

test("a speaker that throws ends the session like a failed one", async () => {
  const { actor, listener, reply, status, context } = await startTalking({
    speaker: fromCallback<SpeakerCommand, SpeakerInput>(({ receive }) => {
      receive(() => {
        throw new Error("The audio output is closed");
      });
    }),
  });
  actor.send({ type: "TURN_ENDED", turn: order });
  actor.send({ type: "REPLY_SENTENCE", text: "¡Claro!" });
  expect(status()).toBe("saving");
  expect(listener.commands).toEqual([{ type: "STOP_RECORDING" }]);
  expect(reply.stopped).toBe(1);
  expect(context().notice).toBe("speakerFailed");
});

test("a reply that throws is dropped like a failed one", async () => {
  const { actor, speaker, status, context } = await startTalking({
    reply: fromCallback<EventObject, ReplyInput>(() => {
      throw new Error("The reply request is broken");
    }),
  });
  actor.send({ type: "TURN_ENDED", turn: order });
  expect(status()).toBe("listening");
  expect(speaker.commands).toEqual([{ type: "CLEAR" }]);
  expect(context().notice).toBe("replyFailed");
});

test("a listener that throws stops the voice and goes back to idle with a notice", async () => {
  const { actor, speaker, status, context } = start({
    listener: fromCallback<ListenerCommand, ListenerInput>(() => {
      throw new Error("No audio input");
    }),
  });
  await waitFor(actor, (snapshot) => conversationStatus(snapshot) !== "starting");
  expect(status()).toBe("idle");
  expect(speaker.stopped).toBe(1);
  expect(context().notice).toBe("listenerFailed");
});

test("without a recording 5 s after ending, the session goes back to idle with a notice", async () => {
  const { actor, clock, listener, uploads, status, context } = await startTalking();
  actor.send({ type: "END" });
  clock.increment(4_999);
  expect(status()).toBe("saving");

  clock.increment(1);
  expect(status()).toBe("idle");
  expect(context().notice).toBe("saveFailed");
  expect(listener.stopped).toBe(1);
  expect(uploads).toEqual([]);
});

test("FORGET after the end goes back to idle without the last notice", async () => {
  const { actor, status, context, doneSaving } = await startTalking();
  actor.send({ type: "SPEAKER_FAILED" });
  actor.send({ type: "RECORDING", recording });
  await doneSaving();
  expect(status()).toBe("ended");
  expect(context().notice).toBe("speakerFailed");

  actor.send({ type: "FORGET" });

  expect(status()).toBe("idle");
  expect(context().notice).toBeNull();
});

test("START after the end begins a new session from a fresh context", async () => {
  const { actor, listener, status, context, sessionCreated, doneSaving } = await startTalking();
  actor.send({ type: "TURN_ENDED", turn: order });
  actor.send({ type: "REPLY_SENTENCE", text: "¡Claro!" });
  actor.send({ type: "TURN_ENDED", turn: backchannel });
  actor.send({ type: "SPEAKER_FAILED" });
  actor.send({ type: "RECORDING", recording });
  await doneSaving();
  expect(status()).toBe("ended");

  actor.send({ type: "START", microphoneId: "headset" });
  expect(status()).toBe("starting");
  expect(context()).toEqual({
    session: null,
    microphoneId: "headset",
    pending: [],
    request: { learnerTurns: [], wrapUp: false },
    wrapUp: "waiting",
    learnerText: "",
    partnerText: "",
    heardText: null,
    notice: null,
    recording: null,
    result: null,
  });

  await sessionCreated();
  expect(listener.inputs).toEqual([
    { flux: session.flux, microphoneId: "usb-mic" },
    { flux: session.flux, microphoneId: "headset" },
  ]);
});

test("turns that end while Space is held wait for its release and go out together", async () => {
  const { actor, reply, status } = await startTalking();
  actor.send({ type: "HOLD" });
  expect(status()).toBe("holding");

  actor.send({ type: "SPEECH_STARTED" });
  expect(status()).toBe("holding");
  actor.send({ type: "TURN_ENDED", turn: order });
  actor.send({ type: "SPEECH_STARTED" });
  actor.send({ type: "TURN_ENDED", turn: followUp });
  expect(status()).toBe("holding");
  expect(reply.inputs).toEqual([]);

  actor.send({ type: "RELEASE" });
  expect(sentTurns(reply)).toEqual([[order, followUp]]);
  expect(status()).toBe("thinking");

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

test("a turn that trails off gets its reply after a 2 s pause", async () => {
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
] as const)("$type during the pause lets the learner finish the turn", async (event) => {
  const { actor, clock, reply } = await startTalking();
  actor.send({ type: "TURN_ENDED", turn: trailing });
  clock.increment(1_500);
  actor.send(event);
  clock.increment(5_000);
  expect(reply.inputs).toEqual([]);

  actor.send({ type: "TURN_ENDED", turn: continuation });
  expect(sentTurns(reply)).toEqual([[trailing, continuation]]);
});

test.each([
  ["before", [{ type: "HOLD" }, { type: "TURN_ENDED", turn: trailing }]],
  ["after", [{ type: "TURN_ENDED", turn: trailing }, { type: "HOLD" }]],
] as const)("Space held %s a turn trails off keeps its reply until release", async (_, events) => {
  const { actor, clock, reply, status } = await startTalking();
  for (const event of events) {
    actor.send(event);
  }
  clock.increment(10_000);
  expect(status()).toBe("holding");
  expect(reply.inputs).toEqual([]);

  actor.send({ type: "RELEASE" });
  expect(sentTurns(reply)).toEqual([[trailing]]);
});

test("two words from the learner cut the partner off and the cut is reported before the next reply", async () => {
  const { actor, speaker, reply, interrupts, status, context } = await startTalking();
  actor.send({ type: "TURN_ENDED", turn: order });
  actor.send({ type: "REPLY_SENTENCE", text: "¡Claro!" });
  actor.send({ type: "PLAYBACK_STARTED" });
  actor.send({ type: "REPLY_SENTENCE", text: "¿De qué tamaño lo quieres?" });

  actor.send({ type: "SPEECH_STARTED" });
  actor.send({ type: "SPEECH_UPDATED", transcript: "Espera" });
  expect(status()).toBe("speaking");
  expect(context().learnerText).toBe("Espera");
  expect(reply.stopped).toBe(0);

  actor.send({ type: "SPEECH_UPDATED", transcript: "Espera, mejor" });
  expect(status()).toBe("listening");
  expect(context().learnerText).toBe("Espera, mejor");
  expect(speaker.commands).toEqual([
    { type: "SPEAK", text: "¡Claro!" },
    { type: "SPEAK", text: "¿De qué tamaño lo quieres?" },
    { type: "CLEAR" },
  ]);
  expect(reply.stopped).toBe(1);

  actor.send({ type: "SPEECH_CUT", heardText: "¡Claro! ¿De qué" });
  actor.send({ type: "TURN_ENDED", turn: correction });
  actor.send({ type: "SPEECH_UPDATED", transcript: "Y también" });
  expect(interrupts).toEqual([{ sessionId: session.id, spokenText: "¡Claro! ¿De qué" }]);
  expect(status()).toBe("thinking");
  expect(reply.inputs).toHaveLength(1);

  await waitFor(actor, () => reply.inputs.length === 2);
  expect(sentTurns(reply)).toEqual([[order], [correction]]);

  actor.send({ type: "PLAYBACK_DONE" });
  actor.send({ type: "TURN_ENDED", turn: followUp });
  expect(sentTurns(reply)).toEqual([[order], [correction], [followUp]]);
  expect(interrupts).toHaveLength(1);
});

test("playback news from the cut reply can't skip reporting the cut", async () => {
  const { actor, reply, interrupts, status } = await startTalking();
  actor.send({ type: "TURN_ENDED", turn: order });
  actor.send({ type: "REPLY_SENTENCE", text: "¡Claro!" });
  actor.send({ type: "PLAYBACK_STARTED" });
  actor.send({ type: "SPEECH_UPDATED", transcript: "Espera, mejor" });
  actor.send({ type: "SPEECH_CUT", heardText: "¡Claro!" });
  actor.send({ type: "TURN_ENDED", turn: correction });
  actor.send({ type: "PLAYBACK_DONE" });
  expect(status()).toBe("thinking");

  await waitFor(actor, () => reply.inputs.length === 2);
  expect(interrupts).toEqual([{ sessionId: session.id, spokenText: "¡Claro!" }]);
  expect(sentTurns(reply)).toEqual([[order], [correction]]);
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

  await waitFor(actor, () => reply.inputs.length === 2);
  expect(sentTurns(reply)).toEqual([[order], [correction]]);
});

test("the next reply starts even when the cut can't be reported", async () => {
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

  actor.send({ type: "PLAYBACK_DONE" });
  actor.send({ type: "TURN_ENDED", turn: followUp });
  expect(sentTurns(reply)).toEqual([[order], [correction], [followUp]]);
});

test("in a 5 minute session only the first reply asked for from 4:15 on wraps up", async () => {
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

test("at time-up the session ends right away if the learner is just listening", async () => {
  const { clock, listener, status } = await startTalking(fiveMinutes);
  clock.increment(255_000);
  clock.increment(44_999);
  expect(status()).toBe("listening");
  expect(listener.commands).toEqual([]);

  clock.increment(1);
  expect(status()).toBe("saving");
  expect(listener.commands).toEqual([{ type: "STOP_RECORDING" }]);
});

test("at time-up during a reply the session ends once the reply has been played", async () => {
  const { actor, clock, listener, status } = await startTalking(fiveMinutes);
  clock.increment(255_000);
  clock.increment(40_000);
  actor.send({ type: "TURN_ENDED", turn: order });
  actor.send({ type: "REPLY_SENTENCE", text: "¡Claro!" });
  actor.send({ type: "PLAYBACK_STARTED" });
  clock.increment(5_000);
  expect(status()).toBe("speaking");

  actor.send({ type: "REPLY_DONE" });
  actor.send({ type: "PLAYBACK_DONE" });
  expect(status()).toBe("saving");
  expect(listener.commands).toEqual([{ type: "STOP_RECORDING" }]);
});

test("at time-up a learner who is still talking finishes the turn and hears the reply", async () => {
  const { actor, clock, listener, reply, status } = await startTalking(fiveMinutes);
  clock.increment(255_000);
  clock.increment(40_000);
  actor.send({ type: "SPEECH_STARTED" });
  clock.increment(5_000);
  expect(status()).toBe("listening");
  expect(listener.commands).toEqual([]);

  actor.send({ type: "TURN_ENDED", turn: order });
  expect(sentTurns(reply)).toEqual([[order]]);
  actor.send({ type: "PLAYBACK_DONE" });
  expect(status()).toBe("saving");
  expect(listener.commands).toEqual([{ type: "STOP_RECORDING" }]);
});

test("at time-up with Space held the session ends at release", async () => {
  const { actor, clock, reply, status } = await startTalking(fiveMinutes);
  actor.send({ type: "HOLD" });
  clock.increment(255_000);
  clock.increment(45_000);
  expect(status()).toBe("holding");

  actor.send({ type: "RELEASE" });
  expect(status()).toBe("saving");
  expect(reply.inputs).toEqual([]);
});

test("a turn held at time-up still gets its reply before the session ends", async () => {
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

test("conversationStatus names every step of a session", async () => {
  let online = false;
  const { actor, status, sessionCreated, doneSaving } = create({
    endSession: fromPromise(async (): Promise<SessionEnd> => {
      if (!online) {
        throw new Error("Network error");
      }
      return { kept: true };
    }),
  });
  expect(status()).toBe("idle");

  actor.send({ type: "START", microphoneId: null });
  expect(status()).toBe("starting");
  await sessionCreated();
  actor.send({ type: "LISTENER_READY" });
  expect(status()).toBe("starting");
  actor.send({ type: "SPEAKER_READY" });
  expect(status()).toBe("listening");

  actor.send({ type: "HOLD" });
  expect(status()).toBe("holding");
  actor.send({ type: "SPEECH_STARTED" });
  expect(status()).toBe("holding");
  actor.send({ type: "RELEASE" });
  expect(status()).toBe("listening");
  actor.send({ type: "TURN_ENDED", turn: trailing });
  expect(status()).toBe("listening");
  actor.send({ type: "HOLD" });
  expect(status()).toBe("holding");
  actor.send({ type: "RELEASE" });
  expect(status()).toBe("thinking");

  actor.send({ type: "HOLD" });
  expect(status()).toBe("thinking");
  actor.send({ type: "PLAYBACK_STARTED" });
  expect(status()).toBe("speaking");
  actor.send({ type: "SPEECH_UPDATED", transcript: "Espera, mejor" });
  expect(status()).toBe("holding");
  actor.send({ type: "SPEECH_CUT", heardText: "¡Claro!" });
  actor.send({ type: "RELEASE" });
  expect(status()).toBe("listening");
  actor.send({ type: "TURN_ENDED", turn: correction });
  expect(status()).toBe("thinking");

  actor.send({ type: "END" });
  expect(status()).toBe("saving");
  actor.send({ type: "RECORDING", recording });
  expect(status()).toBe("saving");
  await doneSaving();
  expect(status()).toBe("saveFailed");

  online = true;
  actor.send({ type: "RETRY" });
  expect(status()).toBe("saving");
  await doneSaving();
  expect(status()).toBe("ended");
});
