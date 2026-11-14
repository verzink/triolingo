import { afterEach, expect, mock, spyOn, test } from "bun:test";
import type { LanguageCode } from "@triolingo/shared/languages";
import { type ReplyEvent, type ReplyRequest, replyEventSchema } from "@triolingo/shared/reply";
import type { Review } from "@triolingo/shared/review";
import { type Turn, sessionDetailSchema, sessionStartSchema } from "@triolingo/shared/session";
import { type Settings, type SpeakingLevel, defaultSettings } from "@triolingo/shared/settings";
import { encodeWav } from "@triolingo/shared/wav";
import { eq } from "drizzle-orm";
import { sampleReview } from "../analysis/test-review";
import { type Database, openDatabase } from "../db/client";
import * as schema from "../db/schema";
import { recordPatterns } from "../learning/patterns";
import { createSession } from "../sessions";
import { writeSettings } from "../settings";
import { type TestApp, localHeaders, postEnd, temporaryDataDir, testApp } from "../test-app";
import { type VoiceCatalog, createVoiceCatalog } from "../voices";
import fixture from "../voices.fixture.json";
import type { ConversationModel, ConversationRequest } from "./claude";
import {
  type PartnerMaterial,
  openingInstruction,
  partnerPrompt,
  wrapUpInstruction,
} from "./prompt";

afterEach(() => {
  mock.restore();
});

const learnerFirst: Settings = {
  ...defaultSettings,
  firstSpeaker: "learner",
  partnerName: "Marta",
};

const hiking = {
  text: "I went hiking last weekend.",
  atMs: 5200,
  startMs: 3100,
  endMs: 4900,
  trigger: "model",
} satisfies ReplyRequest["learnerTurns"][number];

const leaving = {
  text: "Thanks, I have to go now.",
  atMs: 9800,
  startMs: 8200,
  endMs: 9500,
  trigger: "manual",
} satisfies ReplyRequest["learnerTurns"][number];

function liveSession(db: Database, settings: Settings): string {
  writeSettings(db, settings);
  return createSession(db).id;
}

function fakeModel(deltas: string[]) {
  const requests: ConversationRequest[] = [];
  const model: ConversationModel = {
    async *reply(request) {
      requests.push(request);
      yield* deltas;
    },
  };
  return { model, requests };
}

function systemPrompt(
  settings: Settings,
  material: Partial<Omit<PartnerMaterial, "settings">> = {},
): string {
  return partnerPrompt({
    settings,
    memories: [],
    voiceGender: null,
    targets: [],
    estimatedLevel: null,
    ...material,
  });
}

function bunServer() {
  return { timeout: mock() };
}

function jsonPost(body: unknown): RequestInit {
  return {
    method: "POST",
    headers: { ...localHeaders, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  };
}

function postReply(app: TestApp, sessionId: string, body: unknown, server = bunServer()) {
  return app.request(`/api/sessions/${sessionId}/reply`, jsonPost(body), server);
}

function postInterrupt(app: TestApp, sessionId: string, body: unknown) {
  return app.request(`/api/sessions/${sessionId}/interrupt`, jsonPost(body));
}

async function replyEvents(response: Response): Promise<ReplyEvent[]> {
  const body = await response.text();
  return body
    .split("\n\n")
    .filter((message) => message !== "")
    .map((message) => replyEventSchema.parse(JSON.parse(message.replace(/^data: /, ""))));
}

async function transcript(app: TestApp, sessionId: string) {
  const response = await app.request(`/api/sessions/${sessionId}`, { headers: localHeaders });
  return sessionDetailSchema.parse(await response.json()).turns;
}

async function speakers(app: TestApp, sessionId: string) {
  const turns = await transcript(app, sessionId);
  return turns.map(({ speaker }) => speaker);
}

function partnerTurn(turn: Pick<Turn, "id" | "text" | "atMs" | "interrupted">): Turn {
  return { ...turn, speaker: "partner", startMs: null, endMs: null, trigger: null };
}

function whenAborted(signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
    }
    signal.addEventListener("abort", () => resolve());
  });
}

function stallingModel(delta: string) {
  const requests: ConversationRequest[] = [];
  const streaming = Promise.withResolvers<void>();
  const model: ConversationModel = {
    async *reply(request) {
      requests.push(request);
      yield delta;
      streaming.resolve();
      await whenAborted(request.signal);
    },
  };
  return { model, requests, streaming: streaming.promise };
}

function bodyReader(response: Response) {
  if (response.body === null) {
    throw new Error("The response has no body");
  }
  return response.body.getReader();
}

function insertMemories(db: Database, language: LanguageCode, texts: string[], fromMs = 0) {
  db.insert(schema.memories)
    .values(
      texts.map((text, index) => ({
        language,
        kind: "fact" as const,
        text,
        createdAt: new Date(fromMs + index * 1000),
      })),
    )
    .run();
}

function endedSession(db: Database, startedAt: number, language: LanguageCode = "en"): string {
  const id = crypto.randomUUID();
  db.insert(schema.sessions)
    .values({
      id,
      language,
      status: "ended",
      startedAt: new Date(startedAt),
      settings: defaultSettings,
    })
    .run();
  return id;
}

function recordMistakes(db: Database, startedAt: number, mistakes: Review["mistakes"]): void {
  recordPatterns(db, endedSession(db, startedAt), { ...sampleReview, mistakes });
}

function recordLevel(
  db: Database,
  startedAt: number,
  language: LanguageCode,
  speakingLevel: SpeakingLevel,
): void {
  db.insert(schema.analyses)
    .values({
      sessionId: endedSession(db, startedAt, language),
      status: "done",
      queuedAt: new Date(startedAt),
      review: { ...sampleReview, speakingLevel },
    })
    .run();
}

test("a reply streams each delta and then the stored partner turn", async () => {
  const db = openDatabase(":memory:");
  const sessionId = liveSession(db, learnerFirst);
  const { model } = fakeModel(["That sounds ", "lovely! ", "Where did you go?"]);
  const server = bunServer();

  const response = await postReply(
    testApp({ db, conversation: model }),
    sessionId,
    { learnerTurns: [hiking] },
    server,
  );

  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toBe("text/event-stream");
  expect(await replyEvents(response)).toEqual([
    { type: "delta", text: "That sounds " },
    { type: "delta", text: "lovely! " },
    { type: "delta", text: "Where did you go?" },
    { type: "done", turnId: 2, text: "That sounds lovely! Where did you go?" },
  ]);
  expect(server.timeout).toHaveBeenCalledWith(expect.any(Request), 0);
});

test("the learner turns, a wrap-up note and the partner turn are stored in order", async () => {
  const db = openDatabase(":memory:");
  const sessionId = liveSession(db, learnerFirst);
  const { model } = fakeModel([" Okay, talk soon! "]);
  const app = testApp({ db, conversation: model });

  const response = await postReply(app, sessionId, {
    learnerTurns: [hiking, { ...leaving, text: `  ${leaving.text} ` }],
    wrapUp: true,
  });

  expect((await replyEvents(response)).at(-1)).toEqual({
    type: "done",
    turnId: 4,
    text: "Okay, talk soon!",
  });
  const serverTurn = { atMs: leaving.atMs, startMs: null, endMs: null, trigger: null };
  expect(await transcript(app, sessionId)).toEqual([
    { id: 1, speaker: "learner", ...hiking, interrupted: false },
    { id: 2, speaker: "learner", ...leaving, interrupted: false },
    { id: 3, speaker: "system", text: wrapUpInstruction, ...serverTurn, interrupted: false },
    { id: 4, speaker: "partner", text: "Okay, talk soon!", ...serverTurn, interrupted: false },
  ]);
});

test("a wrap-up note reaches the model after the learner's turns", async () => {
  const db = openDatabase(":memory:");
  const sessionId = liveSession(db, learnerFirst);
  const { model, requests } = fakeModel(["Okay, talk soon!"]);

  await replyEvents(
    await postReply(testApp({ db, conversation: model }), sessionId, {
      learnerTurns: [hiking, leaving],
      wrapUp: true,
    }),
  );

  expect(requests[0]?.messages).toEqual([
    { role: "user", content: hiking.text },
    { role: "user", content: leaving.text },
    { role: "system", content: wrapUpInstruction },
  ]);
});

test("the model gets the earlier turns and a prompt from the session's settings snapshot", async () => {
  const db = openDatabase(":memory:");
  const sessionId = liveSession(db, learnerFirst);
  writeSettings(db, { ...learnerFirst, partnerName: "Sam" });
  const first = fakeModel(["Where did you go?"]);
  const second = fakeModel(["Nice, I love the coast."]);

  await replyEvents(
    await postReply(testApp({ db, conversation: first.model }), sessionId, {
      learnerTurns: [hiking],
    }),
  );
  await replyEvents(
    await postReply(testApp({ db, conversation: second.model }), sessionId, {
      learnerTurns: [{ ...leaving, text: "Along the coast." }],
    }),
  );

  expect(second.requests).toEqual([
    {
      system: systemPrompt(learnerFirst),
      messages: [
        { role: "user", content: hiking.text },
        { role: "assistant", content: "Where did you go?" },
        { role: "user", content: "Along the coast." },
      ],
      signal: expect.any(AbortSignal),
    },
  ]);
});

test("the partner opens the conversation from the opening instruction", async () => {
  const db = openDatabase(":memory:");
  const settings: Settings = { ...defaultSettings, partnerName: "Marta" };
  const sessionId = liveSession(db, settings);
  const { model, requests } = fakeModel(["Hi! How was your day?"]);
  const app = testApp({ db, conversation: model });

  const events = await replyEvents(await postReply(app, sessionId, { learnerTurns: [] }));

  expect(requests[0]?.messages).toEqual([{ role: "user", content: openingInstruction(settings) }]);
  expect(events.at(-1)).toEqual({ type: "done", turnId: 1, text: "Hi! How was your day?" });
  expect(await transcript(app, sessionId)).toEqual([
    {
      id: 1,
      speaker: "partner",
      text: "Hi! How was your day?",
      atMs: 0,
      startMs: null,
      endMs: null,
      trigger: null,
      interrupted: false,
    },
  ]);
});

test("the 20 latest memories in the session language reach the prompt only with memory on", async () => {
  const db = openDatabase(":memory:");
  const facts = Array.from({ length: 21 }, (_, index) => `Fact ${index + 1}`);
  insertMemories(db, "en", facts);
  insertMemories(db, "fr", ["Un fait récent"], 60_000);
  const withMemory = liveSession(db, learnerFirst);
  const withoutMemory = liveSession(db, { ...learnerFirst, memory: false });
  const { model, requests } = fakeModel(["Where did you go?"]);
  const app = testApp({ db, conversation: model });

  await replyEvents(await postReply(app, withMemory, { learnerTurns: [hiking] }));
  await replyEvents(await postReply(app, withoutMemory, { learnerTurns: [hiking] }));

  expect(requests.map(({ system }) => system)).toEqual([
    systemPrompt(learnerFirst, { memories: facts.slice(1).toReversed() }),
    systemPrompt({ ...learnerFirst, memory: false }),
  ]);
});

test("the prompt gets the targets stored when the conversation started, not a fresh choice, and none with practice targets off", async () => {
  const db = openDatabase(":memory:");
  recordMistakes(db, 1000, sampleReview.mistakes.slice(0, 1));
  const steered = liveSession(db, learnerFirst);
  const unsteered = liveSession(db, { ...learnerFirst, practiceTargets: false });
  recordMistakes(db, 2000, sampleReview.mistakes.slice(1));
  const { model, requests } = fakeModel(["Where did you go?"]);
  const app = testApp({ db, conversation: model });

  await replyEvents(await postReply(app, steered, { learnerTurns: [hiking] }));
  await replyEvents(await postReply(app, unsteered, { learnerTurns: [hiking] }));

  expect(requests.map(({ system }) => system)).toEqual([
    systemPrompt(learnerFirst, {
      targets: [{ id: 1, title: "Past tense for finished events", rule: "Past simple" }],
    }),
    systemPrompt({ ...learnerFirst, practiceTargets: false }),
  ]);
});

test("on auto the prompt gets the level the latest review in the practice language estimated", async () => {
  const db = openDatabase(":memory:");
  recordLevel(db, 1000, "es", "B2");
  recordLevel(db, 2000, "en", "C1");
  const settings: Settings = { ...learnerFirst, practiceLanguage: "es", level: "auto" };
  const sessionId = liveSession(db, settings);
  const { model, requests } = fakeModel(["Where did you go?"]);

  await replyEvents(
    await postReply(testApp({ db, conversation: model }), sessionId, { learnerTurns: [hiking] }),
  );

  expect(requests[0]?.system).toBe(systemPrompt(settings, { estimatedLevel: "B2" }));
});

test("the prompt carries the gender of the session's voice", async () => {
  const db = openDatabase(":memory:");
  const settings: Settings = {
    ...learnerFirst,
    voices: { ...learnerFirst.voices, en: "aura-2-draco-en" },
  };
  const sessionId = liveSession(db, settings);
  const { model, requests } = fakeModel(["Where did you go?"]);
  const voices = createVoiceCatalog(() => Promise.resolve(fixture));

  await replyEvents(
    await postReply(testApp({ db, conversation: model, voices }), sessionId, {
      learnerTurns: [hiking],
    }),
  );

  expect(requests[0]?.system).toBe(systemPrompt(settings, { voiceGender: "masculine" }));
});

test("a failed voice catalog leaves the gender out and the partner still replies", async () => {
  const consoleError = spyOn(console, "error").mockImplementation(() => undefined);
  const failure = new Error("Network is down");
  const voices: VoiceCatalog = { list: () => Promise.reject(failure) };
  const db = openDatabase(":memory:");
  const sessionId = liveSession(db, learnerFirst);
  const { model, requests } = fakeModel(["Where did you go?"]);

  const events = await replyEvents(
    await postReply(testApp({ db, conversation: model, voices }), sessionId, {
      learnerTurns: [hiking],
    }),
  );

  expect(requests[0]?.system).toBe(systemPrompt(learnerFirst));
  expect(events.at(-1)).toEqual({ type: "done", turnId: 2, text: "Where did you go?" });
  expect(consoleError).toHaveBeenCalledWith(failure);
});

test("a client that disconnects mid-reply aborts the model and no partner turn is stored", async () => {
  const db = openDatabase(":memory:");
  const sessionId = liveSession(db, learnerFirst);
  const stopped = Promise.withResolvers<void>();
  const model: ConversationModel = {
    async *reply({ signal }) {
      yield "That sounds";
      await whenAborted(signal);
      stopped.resolve();
    },
  };
  const app = testApp({ db, conversation: model });
  const reader = bodyReader(await postReply(app, sessionId, { learnerTurns: [hiking] }));

  await reader.read();
  await reader.cancel();
  await stopped.promise;
  await Bun.sleep(0);

  expect(await speakers(app, sessionId)).toEqual(["learner"]);
});

test("a model error ends the reply with an error event and no partner turn", async () => {
  const consoleError = spyOn(console, "error").mockImplementation(() => undefined);
  const failure = new Error("Overloaded");
  const model: ConversationModel = {
    async *reply() {
      yield "That sounds";
      throw failure;
    },
  };
  const db = openDatabase(":memory:");
  const sessionId = liveSession(db, learnerFirst);
  const app = testApp({ db, conversation: model });

  const events = await replyEvents(await postReply(app, sessionId, { learnerTurns: [hiking] }));

  expect(events).toEqual([
    { type: "delta", text: "That sounds" },
    { type: "error", message: "The partner could not reply" },
  ]);
  expect(consoleError).toHaveBeenCalledWith(failure);
  expect(await speakers(app, sessionId)).toEqual(["learner"]);
});

test("a reply without text ends with an error event and no partner turn", async () => {
  spyOn(console, "error").mockImplementation(() => undefined);
  const db = openDatabase(":memory:");
  const sessionId = liveSession(db, learnerFirst);
  const { model } = fakeModel([" ", "\n"]);
  const app = testApp({ db, conversation: model });

  const events = await replyEvents(await postReply(app, sessionId, { learnerTurns: [hiking] }));

  expect(events.at(-1)).toEqual({ type: "error", message: "The partner could not reply" });
  expect(await speakers(app, sessionId)).toEqual(["learner"]);
});

test("a reply for an unknown session responds with 404", async () => {
  const { model, requests } = fakeModel(["Hi!"]);

  const response = await postReply(testApp({ conversation: model }), crypto.randomUUID(), {
    learnerTurns: [hiking],
  });

  expect(response.status).toBe(404);
  expect(await response.json()).toEqual({ error: "Not found" });
  expect(requests).toEqual([]);
});

test("a reply for a session that is no longer live responds with 409", async () => {
  const db = openDatabase(":memory:");
  const sessionId = liveSession(db, learnerFirst);
  db.update(schema.sessions)
    .set({ status: "ended" })
    .where(eq(schema.sessions.id, sessionId))
    .run();
  const { model, requests } = fakeModel(["Hi!"]);
  const app = testApp({ db, conversation: model });

  const response = await postReply(app, sessionId, { learnerTurns: [hiking] });

  expect(response.status).toBe(409);
  expect(await response.json()).toEqual({ error: "Session is not live" });
  expect(requests).toEqual([]);
  expect(await transcript(app, sessionId)).toEqual([]);
});

test("a reply without an Anthropic key responds with 503 and stores nothing", async () => {
  const db = openDatabase(":memory:");
  const sessionId = liveSession(db, learnerFirst);
  const app = testApp({ db, conversation: null });

  const response = await postReply(app, sessionId, { learnerTurns: [hiking], wrapUp: true });

  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({ error: "Anthropic key is not configured" });
  expect(await transcript(app, sessionId)).toEqual([]);
});

test.each([
  [{}, "learnerTurns: Invalid input: expected array, received undefined"],
  [
    { learnerTurns: [{ ...hiking, text: "  " }] },
    "learnerTurns.0.text: Too small: expected string to have >=1 characters",
  ],
  [
    { learnerTurns: [{ ...hiking, trigger: "silence" }] },
    'learnerTurns.0.trigger: Invalid option: expected one of "model"|"manual"|"timeout"',
  ],
  [
    { learnerTurns: [{ ...hiking, atMs: 1.5 }] },
    "learnerTurns.0.atMs: Invalid input: expected int, received number",
  ],
  [
    { learnerTurns: [hiking], wrapUp: "yes" },
    "wrapUp: Invalid input: expected boolean, received string",
  ],
])("a reply with an invalid body %j responds with 400", async (body, error) => {
  const db = openDatabase(":memory:");
  const sessionId = liveSession(db, learnerFirst);
  const { model, requests } = fakeModel(["Hi!"]);
  const app = testApp({ db, conversation: model });

  const response = await postReply(app, sessionId, body);

  expect(response.status).toBe(400);
  expect(await response.json()).toEqual({ error });
  expect(requests).toEqual([]);
  expect(await transcript(app, sessionId)).toEqual([]);
});

test("an empty request responds with 400 when the partner has nothing to reply to", async () => {
  const db = openDatabase(":memory:");
  const learnerOpens = liveSession(db, learnerFirst);
  const answered = liveSession(db, learnerFirst);
  const { model, requests } = fakeModel(["Where did you go?"]);
  const app = testApp({ db, conversation: model });
  await replyEvents(await postReply(app, answered, { learnerTurns: [hiking] }));

  for (const sessionId of [learnerOpens, answered]) {
    const response = await postReply(app, sessionId, { learnerTurns: [], wrapUp: true });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: "learnerTurns: Must not be empty when the partner has nothing to reply to",
    });
  }
  expect(requests).toHaveLength(1);
  expect(await speakers(app, learnerOpens)).toEqual([]);
  expect(await speakers(app, answered)).toEqual(["learner", "partner"]);
});

test("an empty request after an error asks again for a reply to the stored turns", async () => {
  const consoleError = spyOn(console, "error").mockImplementation(() => undefined);
  const db = openDatabase(":memory:");
  const sessionId = liveSession(db, learnerFirst);
  const requests: ConversationRequest[] = [];
  const model: ConversationModel = {
    async *reply(request) {
      requests.push(request);
      if (requests.length === 1) {
        throw new Error("Overloaded");
      }
      yield "Where did you go?";
    },
  };
  const app = testApp({ db, conversation: model });

  const failed = await replyEvents(await postReply(app, sessionId, { learnerTurns: [hiking] }));
  const retried = await replyEvents(await postReply(app, sessionId, { learnerTurns: [] }));

  expect(failed).toEqual([{ type: "error", message: "The partner could not reply" }]);
  expect(retried).toEqual([
    { type: "delta", text: "Where did you go?" },
    { type: "done", turnId: 2, text: "Where did you go?" },
  ]);
  expect(requests[1]?.messages).toEqual([{ role: "user", content: hiking.text }]);
  expect(await speakers(app, sessionId)).toEqual(["learner", "partner"]);
  expect(consoleError).toHaveBeenCalledTimes(1);
});

test("a new request aborts the reply in flight and only the new partner turn is stored", async () => {
  const db = openDatabase(":memory:");
  const sessionId = liveSession(db, learnerFirst);
  const firstWaiting = Promise.withResolvers<void>();
  const requests: ConversationRequest[] = [];
  const model: ConversationModel = {
    async *reply(request) {
      requests.push(request);
      if (requests.length === 1) {
        yield "Oh, where";
        firstWaiting.resolve();
        await whenAborted(request.signal);
        throw new Error("Request was aborted.");
      } else {
        yield "Sorry, go on!";
      }
    },
  };
  const app = testApp({ db, conversation: model });

  const firstEvents = replyEvents(await postReply(app, sessionId, { learnerTurns: [hiking] }));
  await firstWaiting.promise;
  const secondEvents = replyEvents(await postReply(app, sessionId, { learnerTurns: [leaving] }));

  expect(await firstEvents).toEqual([{ type: "delta", text: "Oh, where" }]);
  expect(await secondEvents).toEqual([
    { type: "delta", text: "Sorry, go on!" },
    { type: "done", turnId: 3, text: "Sorry, go on!" },
  ]);
  expect(requests[0]?.signal.aborted).toBe(true);
  expect(requests[1]?.messages).toEqual([
    { role: "user", content: hiking.text },
    { role: "user", content: leaving.text },
  ]);
  expect(await speakers(app, sessionId)).toEqual(["learner", "learner", "partner"]);
});

test("a replaced reply that ends late leaves the newer one cancellable", async () => {
  const db = openDatabase(":memory:");
  const sessionId = liveSession(db, learnerFirst);
  const firstWaiting = Promise.withResolvers<void>();
  const secondWaiting = Promise.withResolvers<void>();
  const waiting = [firstWaiting, secondWaiting];
  const requests: ConversationRequest[] = [];
  const model: ConversationModel = {
    async *reply(request) {
      requests.push(request);
      const pending = waiting[requests.length - 1];
      if (pending === undefined) {
        yield "Sure, take your time.";
        return;
      }
      yield "Oh, where";
      pending.resolve();
      await whenAborted(request.signal);
      throw new Error("Request was aborted.");
    },
  };
  const app = testApp({ db, conversation: model });
  const pause = {
    text: "Wait, let me think.",
    atMs: 12_400,
    startMs: 11_000,
    endMs: 12_100,
    trigger: "model",
  } satisfies ReplyRequest["learnerTurns"][number];

  const firstEvents = replyEvents(await postReply(app, sessionId, { learnerTurns: [hiking] }));
  await firstWaiting.promise;
  const secondEvents = replyEvents(await postReply(app, sessionId, { learnerTurns: [leaving] }));
  await firstEvents;
  await secondWaiting.promise;
  const thirdEvents = replyEvents(await postReply(app, sessionId, { learnerTurns: [pause] }));

  expect(await secondEvents).toEqual([{ type: "delta", text: "Oh, where" }]);
  expect(await thirdEvents).toEqual([
    { type: "delta", text: "Sure, take your time." },
    { type: "done", turnId: 4, text: "Sure, take your time." },
  ]);
  expect(await speakers(app, sessionId)).toEqual(["learner", "learner", "learner", "partner"]);
});

test("the system prompt is built once per session", async () => {
  spyOn(console, "error").mockImplementation(() => undefined);
  const db = openDatabase(":memory:");
  const settings: Settings = {
    ...learnerFirst,
    voices: { ...learnerFirst.voices, en: "aura-2-draco-en" },
  };
  const sessionId = liveSession(db, settings);
  const nextSessionId = liveSession(db, settings);
  insertMemories(db, "en", ["Fact 1"]);
  const fetchCatalog = mock(() => Promise.resolve(fixture)).mockRejectedValueOnce(
    new Error("Network is down"),
  );
  const { model, requests } = fakeModel(["Where did you go?"]);
  const app = testApp({ db, conversation: model, voices: createVoiceCatalog(fetchCatalog) });

  await replyEvents(await postReply(app, sessionId, { learnerTurns: [hiking] }));
  insertMemories(db, "en", ["Fact 2"], 60_000);
  await replyEvents(await postReply(app, sessionId, { learnerTurns: [leaving] }));
  await replyEvents(await postReply(app, nextSessionId, { learnerTurns: [hiking] }));

  expect(requests.map(({ system }) => system)).toEqual([
    systemPrompt(settings, { memories: ["Fact 1"] }),
    systemPrompt(settings, { memories: ["Fact 1"] }),
    systemPrompt(settings, { memories: ["Fact 2", "Fact 1"], voiceGender: "masculine" }),
  ]);
});

test("the partner's prompt starts loading as soon as the conversation starts", async () => {
  const db = openDatabase(":memory:");
  const settings: Settings = {
    ...learnerFirst,
    voices: { ...learnerFirst.voices, en: "aura-2-draco-en" },
  };
  writeSettings(db, settings);
  const catalog = Promise.withResolvers<unknown>();
  const fetchCatalog = mock(() => catalog.promise);
  const { model, requests } = fakeModel(["Where did you go?"]);
  const app = testApp({ db, conversation: model, voices: createVoiceCatalog(fetchCatalog) });

  const started = await app.request("/api/sessions", { method: "POST", headers: localHeaders });
  const { id } = sessionStartSchema.parse(await started.json());

  expect(fetchCatalog).toHaveBeenCalledTimes(1);

  const reply = await postReply(app, id, { learnerTurns: [hiking] });
  catalog.resolve(fixture);
  await replyEvents(reply);

  expect(fetchCatalog).toHaveBeenCalledTimes(1);
  expect(requests[0]?.system).toBe(systemPrompt(settings, { voiceGender: "masculine" }));
});

test("a prompt that can't be built when the conversation starts only fails its first reply", async () => {
  const consoleError = spyOn(console, "error").mockImplementation(() => undefined);
  const db = openDatabase(":memory:");
  writeSettings(db, learnerFirst);
  db.$client.exec("DROP TABLE memories");
  const { model, requests } = fakeModel(["Where did you go?"]);
  const app = testApp({ db, conversation: model });

  const started = await app.request("/api/sessions", { method: "POST", headers: localHeaders });
  const { id } = sessionStartSchema.parse(await started.json());
  await Bun.sleep(0);
  const events = await replyEvents(await postReply(app, id, { learnerTurns: [hiking] }));

  expect(started.status).toBe(201);
  expect(events).toEqual([{ type: "error", message: "The partner could not reply" }]);
  expect(requests).toEqual([]);
  expect(consoleError).toHaveBeenCalledTimes(1);
});

test("an interrupt mid-reply aborts the model and stores only the heard part", async () => {
  const db = openDatabase(":memory:");
  const sessionId = liveSession(db, learnerFirst);
  const { model, requests, streaming } = stallingModel("That sounds lovely! Where");
  const app = testApp({ db, conversation: model });
  const events = replyEvents(await postReply(app, sessionId, { learnerTurns: [hiking] }));
  await streaming;

  const response = await postInterrupt(app, sessionId, { spokenText: "  That sounds  " });

  expect(response.status).toBe(204);
  expect(await response.text()).toBe("");
  expect(requests[0]?.signal.aborted).toBe(true);
  expect(await events).toEqual([{ type: "delta", text: "That sounds lovely! Where" }]);
  expect(await transcript(app, sessionId)).toEqual([
    { id: 1, speaker: "learner", ...hiking, interrupted: false },
    partnerTurn({ id: 2, text: "That sounds", atMs: hiking.atMs, interrupted: true }),
  ]);
});

test("an interrupt after a finished reply cuts its partner turn to the heard part", async () => {
  const db = openDatabase(":memory:");
  const sessionId = liveSession(db, learnerFirst);
  const { model } = fakeModel(["That sounds lovely! ", "Where did you go?"]);
  const app = testApp({ db, conversation: model });
  const events = await replyEvents(await postReply(app, sessionId, { learnerTurns: [hiking] }));

  await postInterrupt(app, sessionId, { spokenText: "That sounds lovely!" });

  expect(events.at(-1)).toEqual({
    type: "done",
    turnId: 2,
    text: "That sounds lovely! Where did you go?",
  });
  expect(await transcript(app, sessionId)).toEqual([
    { id: 1, speaker: "learner", ...hiking, interrupted: false },
    partnerTurn({ id: 2, text: "That sounds lovely!", atMs: hiking.atMs, interrupted: true }),
  ]);
});

test("an interrupt with nothing heard deletes a finished reply's partner turn", async () => {
  const db = openDatabase(":memory:");
  const sessionId = liveSession(db, learnerFirst);
  const { model } = fakeModel(["That sounds lovely!"]);
  const app = testApp({ db, conversation: model });
  await replyEvents(await postReply(app, sessionId, { learnerTurns: [hiking, leaving] }));

  await postInterrupt(app, sessionId, { spokenText: "  " });

  expect(await speakers(app, sessionId)).toEqual(["learner", "learner"]);
});

test("an interrupt with nothing heard mid-reply stores no partner turn", async () => {
  const db = openDatabase(":memory:");
  const sessionId = liveSession(db, learnerFirst);
  const { model, streaming } = stallingModel("That sounds");
  const app = testApp({ db, conversation: model });
  const events = replyEvents(await postReply(app, sessionId, { learnerTurns: [hiking, leaving] }));
  await streaming;

  await postInterrupt(app, sessionId, { spokenText: "" });
  await events;

  expect(await speakers(app, sessionId)).toEqual(["learner", "learner"]);
});

test("an interrupt leaves the partner turns of earlier replies as they were", async () => {
  const db = openDatabase(":memory:");
  const sessionId = liveSession(db, learnerFirst);
  const finished = fakeModel(["Where did you go?"]);
  await replyEvents(
    await postReply(testApp({ db, conversation: finished.model }), sessionId, {
      learnerTurns: [hiking],
    }),
  );
  const { model, streaming } = stallingModel("Sure, talk to you");
  const app = testApp({ db, conversation: model });
  const events = replyEvents(await postReply(app, sessionId, { learnerTurns: [leaving] }));
  await streaming;

  await postInterrupt(app, sessionId, { spokenText: "Sure" });
  await events;

  expect(await transcript(app, sessionId)).toEqual([
    { id: 1, speaker: "learner", ...hiking, interrupted: false },
    partnerTurn({ id: 2, text: "Where did you go?", atMs: hiking.atMs, interrupted: false }),
    { id: 3, speaker: "learner", ...leaving, interrupted: false },
    partnerTurn({ id: 4, text: "Sure", atMs: leaving.atMs, interrupted: true }),
  ]);
});

test("the next reply gives the model the heard part as the partner's message", async () => {
  const db = openDatabase(":memory:");
  const sessionId = liveSession(db, learnerFirst);
  const { model, requests } = fakeModel(["That sounds lovely! Where did you go?"]);
  const app = testApp({ db, conversation: model });
  await replyEvents(await postReply(app, sessionId, { learnerTurns: [hiking] }));
  await postInterrupt(app, sessionId, { spokenText: "That sounds lovely!" });

  await replyEvents(await postReply(app, sessionId, { learnerTurns: [leaving] }));

  expect(requests[1]?.messages).toEqual([
    { role: "user", content: hiking.text },
    { role: "assistant", content: "That sounds lovely!" },
    { role: "user", content: leaving.text },
  ]);
});

test.each(["That sounds", ""])("repeating the interrupt %j changes nothing", async (spokenText) => {
  const db = openDatabase(":memory:");
  const sessionId = liveSession(db, learnerFirst);
  const { model, streaming } = stallingModel("That sounds lovely!");
  const app = testApp({ db, conversation: model });
  const events = replyEvents(await postReply(app, sessionId, { learnerTurns: [hiking] }));
  await streaming;
  await postInterrupt(app, sessionId, { spokenText });
  await events;
  const interrupted = await transcript(app, sessionId);

  const response = await postInterrupt(app, sessionId, { spokenText });

  expect(response.status).toBe(204);
  expect(await transcript(app, sessionId)).toEqual(interrupted);
});

test("an interrupt for an unknown session responds with 404", async () => {
  const response = await postInterrupt(testApp(), crypto.randomUUID(), { spokenText: "Sure" });

  expect(response.status).toBe(404);
  expect(await response.json()).toEqual({ error: "Not found" });
});

test("an interrupt for a session that is no longer live responds with 409", async () => {
  const db = openDatabase(":memory:");
  const sessionId = liveSession(db, learnerFirst);
  const { model } = fakeModel(["That sounds lovely!"]);
  const app = testApp({ db, conversation: model });
  await replyEvents(await postReply(app, sessionId, { learnerTurns: [hiking] }));
  db.update(schema.sessions)
    .set({ status: "ended" })
    .where(eq(schema.sessions.id, sessionId))
    .run();

  const response = await postInterrupt(app, sessionId, { spokenText: "" });

  expect(response.status).toBe(409);
  expect(await response.json()).toEqual({ error: "Session is not live" });
  expect(await speakers(app, sessionId)).toEqual(["learner", "partner"]);
});

test("an interrupt without spokenText responds with 400", async () => {
  const db = openDatabase(":memory:");
  const sessionId = liveSession(db, learnerFirst);
  const { model } = fakeModel(["That sounds lovely!"]);
  const app = testApp({ db, conversation: model });
  await replyEvents(await postReply(app, sessionId, { learnerTurns: [hiking] }));

  const response = await postInterrupt(app, sessionId, {});

  expect(response.status).toBe(400);
  expect(await response.json()).toEqual({
    error: "spokenText: Invalid input: expected string, received undefined",
  });
  expect(await speakers(app, sessionId)).toEqual(["learner", "partner"]);
});

test("an end while a reply is streaming aborts the model and no partner turn is stored", async () => {
  await using dataDir = await temporaryDataDir();
  const db = openDatabase(":memory:");
  const sessionId = liveSession(db, learnerFirst);
  const recording = await encodeWav([Int16Array.of(0, 1200, -1200)], 16_000).bytes();
  const { model, requests, streaming } = stallingModel("That sounds lovely! Where");
  const app = testApp({ db, conversation: model, dataDir: dataDir.path });
  const events = replyEvents(await postReply(app, sessionId, { learnerTurns: [hiking] }));
  await streaming;

  const response = await postEnd(app, sessionId, recording);

  expect(await response.json()).toEqual({ kept: true });
  expect(requests[0]?.signal.aborted).toBe(true);
  expect(await events).toEqual([{ type: "delta", text: "That sounds lovely! Where" }]);
  expect(await speakers(app, sessionId)).toEqual(["learner"]);
});

test("deleting a session while its reply is streaming aborts the model", async () => {
  const db = openDatabase(":memory:");
  const sessionId = liveSession(db, learnerFirst);
  const { model, requests, streaming } = stallingModel("That sounds lovely! Where");
  const app = testApp({ db, conversation: model });
  const events = replyEvents(await postReply(app, sessionId, { learnerTurns: [hiking] }));
  await streaming;

  const response = await app.request(`/api/sessions/${sessionId}`, {
    method: "DELETE",
    headers: localHeaders,
  });

  expect(response.status).toBe(204);
  expect(requests[0]?.signal.aborted).toBe(true);
  expect(await events).toEqual([{ type: "delta", text: "That sounds lovely! Where" }]);
});
