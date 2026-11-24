import { afterEach, beforeEach, describe, expect, mock, spyOn, test } from "bun:test";
import { type ReplyEvent, type ReplyRequest, replyEventSchema } from "@triolingo/shared/reply";
import { sessionStartSchema } from "@triolingo/shared/session";
import { type Settings, defaultSettings } from "@triolingo/shared/settings";
import { asc, eq } from "drizzle-orm";
import { sampleReview } from "../analysis/test-review";
import type { Database } from "../db/client";
import * as schema from "../db/schema";
import { addAnalysis, addSession, testDb } from "../db/test-db";
import { saveMemories } from "../learning/memories";
import { recordPatterns } from "../learning/patterns";
import { createSession } from "../sessions";
import { writeSettings } from "../settings";
import {
  type TestApp,
  allAvailable,
  expectError,
  jsonRequest,
  localHeaders,
  postEnd,
  shortRecording,
  temporaryDataDir,
  testApp,
} from "../test-app";
import { createVoiceCatalog } from "../voices";
import fixture from "../voices.fixture.json";
import type { ConversationModel, ConversationRequest } from "./model";
import {
  type PartnerMaterial,
  openingInstruction,
  partnerPrompt,
  wrapUpInstruction,
} from "./prompt";

type AppOptions = NonNullable<Parameters<typeof testApp>[0]>;

const learnerFirst: Settings = {
  ...defaultSettings,
  partnerModel: "claude-sonnet-5-5",
  firstSpeaker: "learner",
  partnerName: "Marta",
};

const dracoVoice: Settings = {
  ...learnerFirst,
  voices: { ...learnerFirst.voices, en: "aura-2-draco-en" },
};

type LearnerTurn = ReplyRequest["learnerTurns"][number];

function spoken(text: string, atMs: number, trigger: LearnerTurn["trigger"]): LearnerTurn {
  return { text, atMs, startMs: atMs - 2100, endMs: atMs - 300, trigger };
}

const hiking = spoken("I went hiking last weekend.", 5200, "model");
const leaving = spoken("Thanks, I have to go now.", 9800, "manual");

let db: Database;

beforeEach(() => {
  db = testDb();
});

afterEach(() => {
  mock.restore();
});

function liveSession(settings: Settings): string {
  writeSettings(db, settings);
  return createSession(db, allAvailable).id;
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

function stallingUntilReplaced(stalls: number) {
  const requests: ConversationRequest[] = [];
  const stalled = Array.from({ length: stalls }, () => Promise.withResolvers<void>());
  const model: ConversationModel = {
    async *reply(request) {
      requests.push(request);
      const waiting = stalled[requests.length - 1];
      if (waiting === undefined) {
        yield "Sorry, go on!";
        return;
      }
      yield "Oh, where";
      waiting.resolve();
      await whenAborted(request.signal);
      throw new Error("Request was aborted.");
    },
  };
  return { model, requests, stalled: stalled.map(({ promise }) => promise) };
}

function liveApp(
  model: ConversationModel,
  { settings = learnerFirst, ...options }: AppOptions & { settings?: Settings } = {},
) {
  const sessionId = liveSession(settings);
  return {
    sessionId,
    app: testApp({ db, conversations: { "claude-sonnet-5-5": model }, ...options }),
  };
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

function postReply(app: TestApp, sessionId: string, body: unknown, server = bunServer()) {
  return app.request(`/api/sessions/${sessionId}/reply`, jsonRequest("POST", body), server);
}

function postInterrupt(app: TestApp, sessionId: string, body: unknown) {
  return app.request(`/api/sessions/${sessionId}/interrupt`, jsonRequest("POST", body));
}

async function replyEvents(response: Response): Promise<ReplyEvent[]> {
  const body = await response.text();
  return body
    .split("\n\n")
    .filter((message) => message !== "")
    .map((message) => replyEventSchema.parse(JSON.parse(message.replace(/^data: /, ""))));
}

async function readReply(app: TestApp, sessionId: string, body: unknown) {
  return replyEvents(await postReply(app, sessionId, body));
}

function transcript(sessionId: string) {
  return db
    .select()
    .from(schema.turns)
    .where(eq(schema.turns.sessionId, sessionId))
    .orderBy(asc(schema.turns.atMs), asc(schema.turns.id))
    .all();
}

type StoredTurn = Omit<ReturnType<typeof transcript>[number], "sessionId">;

function speakers(sessionId: string) {
  return transcript(sessionId).map(({ speaker }) => speaker);
}

function learnerTurn(id: number, turn: LearnerTurn): StoredTurn {
  return { id, speaker: "learner", ...turn, interrupted: false };
}

function partnerTurn(turn: Pick<StoredTurn, "id" | "text" | "atMs" | "interrupted">): StoredTurn {
  return { ...turn, speaker: "partner", startMs: null, endMs: null, trigger: null };
}

function remember(text: string, atMs: number) {
  db.insert(schema.memories)
    .values({ language: "en", kind: "fact", text, createdAt: new Date(atMs) })
    .run();
}

function endSession(sessionId: string) {
  db.update(schema.sessions)
    .set({ status: "ended" })
    .where(eq(schema.sessions.id, sessionId))
    .run();
}

describe("POST /api/sessions/:id/reply", () => {
  test("streams each delta, then done", async () => {
    const { model } = fakeModel(["That sounds ", "lovely! ", "Where did you go?"]);
    const { app, sessionId } = liveApp(model);
    const server = bunServer();

    const response = await postReply(app, sessionId, { learnerTurns: [hiking] }, server);

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("text/event-stream");
    expect(server.timeout).toHaveBeenCalledWith(expect.any(Request), 0);
    expect(await replyEvents(response)).toEqual([
      { type: "delta", text: "That sounds " },
      { type: "delta", text: "lovely! " },
      { type: "delta", text: "Where did you go?" },
      { type: "done" },
    ]);
  });

  test("stores trimmed turns in order and ends with the wrap-up note", async () => {
    const { model, requests } = fakeModel([" Okay, talk soon! "]);
    const { app, sessionId } = liveApp(model);

    const events = await readReply(app, sessionId, {
      learnerTurns: [hiking, { ...leaving, text: `  ${leaving.text} ` }],
      wrapUp: true,
    });

    expect(events.at(-1)).toEqual({ type: "done" });
    const serverTurn = { atMs: leaving.atMs, startMs: null, endMs: null, trigger: null };
    expect(transcript(sessionId)).toMatchObject([
      learnerTurn(1, hiking),
      learnerTurn(2, leaving),
      { id: 3, speaker: "system", text: wrapUpInstruction, ...serverTurn, interrupted: false },
      { id: 4, speaker: "partner", text: "Okay, talk soon!", ...serverTurn, interrupted: false },
    ]);
    expect(requests[0]?.messages).toEqual([
      { role: "user", content: hiking.text },
      { role: "user", content: leaving.text },
      { role: "system", content: wrapUpInstruction },
    ]);
  });

  test("the partner opens an empty conversation", async () => {
    const marta: Settings = { ...learnerFirst, firstSpeaker: "partner" };
    const { model, requests } = fakeModel(["Hi! How was your day?"]);
    const { app, sessionId } = liveApp(model, { settings: marta });

    const events = await readReply(app, sessionId, { learnerTurns: [] });

    expect(events.at(-1)).toEqual({ type: "done" });
    expect(requests[0]?.messages).toEqual([{ role: "user", content: openingInstruction(marta) }]);
    expect(transcript(sessionId)).toMatchObject([
      partnerTurn({ id: 1, text: "Hi! How was your day?", atMs: 0, interrupted: false }),
    ]);
  });

  test("keeps asking the session's model after the setting changes", async () => {
    const sonnet = fakeModel(["Hi!"]);
    const astra = fakeModel(["Nice! ", "Where did you go?"]);
    const sessionId = liveSession({ ...learnerFirst, partnerModel: "gpt-6-astra" });
    writeSettings(db, learnerFirst);
    const app = testApp({
      db,
      conversations: { "claude-sonnet-5-5": sonnet.model, "gpt-6-astra": astra.model },
    });

    const events = await readReply(app, sessionId, { learnerTurns: [hiking] });

    expect(events).toEqual([
      { type: "delta", text: "Nice! " },
      { type: "delta", text: "Where did you go?" },
      { type: "done" },
    ]);
    expect(astra.requests).toHaveLength(1);
    expect(sonnet.requests).toEqual([]);
  });

  describe("system prompt", () => {
    test("carries memories, level, voice and the session's targets", async () => {
      const earlier = addSession(db);
      saveMemories(db, earlier, sampleReview);
      addAnalysis(db, earlier, { review: { ...sampleReview, speakingLevel: "B2" } });
      recordPatterns(db, earlier, { ...sampleReview, mistakes: sampleReview.mistakes.slice(0, 1) });
      const voices = createVoiceCatalog(() => Promise.resolve(fixture));
      const { model, requests } = fakeModel(["Where did you go?"]);
      const { app, sessionId } = liveApp(model, { settings: dracoVoice, voices });
      recordPatterns(db, addSession(db), {
        ...sampleReview,
        mistakes: sampleReview.mistakes.slice(1),
      });

      await readReply(app, sessionId, { learnerTurns: [hiking] });

      expect(requests[0]?.system).toBe(
        systemPrompt(dracoVoice, {
          memories: [sampleReview.conversationGist, ...sampleReview.learnerFacts],
          estimatedLevel: "B2",
          voiceGender: "masculine",
          targets: [{ id: 1, title: "Past tense for finished events", rule: "Past simple" }],
        }),
      );
    });

    test("is built once per session and survives a failing voice catalog", async () => {
      const logged = spyOn(console, "error").mockImplementation(() => undefined);
      const failure = new Error("Network is down");
      const sessionId = liveSession(dracoVoice);
      const nextSessionId = liveSession(dracoVoice);
      remember("Fact 1", 0);
      writeSettings(db, { ...dracoVoice, partnerName: "Sam" });
      const fetchCatalog = mock(() => Promise.resolve(fixture)).mockRejectedValueOnce(failure);
      const { model, requests } = fakeModel(["Where did you go?"]);
      const app = testApp({
        db,
        conversations: { "claude-sonnet-5-5": model },
        voices: createVoiceCatalog(fetchCatalog),
      });

      await readReply(app, sessionId, { learnerTurns: [hiking] });
      remember("Fact 2", 60_000);
      await readReply(app, sessionId, { learnerTurns: [leaving] });
      await readReply(app, nextSessionId, { learnerTurns: [hiking] });

      expect(requests.map(({ system }) => system)).toEqual([
        systemPrompt(dracoVoice, { memories: ["Fact 1"] }),
        systemPrompt(dracoVoice, { memories: ["Fact 1"] }),
        systemPrompt(dracoVoice, { memories: ["Fact 2", "Fact 1"], voiceGender: "masculine" }),
      ]);
      expect(requests[1]?.messages).toEqual([
        { role: "user", content: hiking.text },
        { role: "assistant", content: "Where did you go?" },
        { role: "user", content: leaving.text },
      ]);
      expect(logged).toHaveBeenCalledWith(failure);
    });

    test("starts loading as soon as the session starts", async () => {
      writeSettings(db, dracoVoice);
      const catalog = Promise.withResolvers<unknown>();
      const fetchCatalog = mock(() => catalog.promise);
      const { model, requests } = fakeModel(["Where did you go?"]);
      const app = testApp({
        db,
        conversations: { "claude-sonnet-5-5": model },
        voices: createVoiceCatalog(fetchCatalog),
      });

      const started = await app.request("/api/sessions", { method: "POST", headers: localHeaders });
      const { id } = sessionStartSchema.parse(await started.json());

      expect(fetchCatalog).toHaveBeenCalledTimes(1);

      const reply = await postReply(app, id, { learnerTurns: [hiking] });
      catalog.resolve(fixture);
      await replyEvents(reply);

      expect(fetchCatalog).toHaveBeenCalledTimes(1);
      expect(requests[0]?.system).toBe(systemPrompt(dracoVoice, { voiceGender: "masculine" }));
    });

    test("failing to build at session start only fails the first reply", async () => {
      const logged = spyOn(console, "error").mockImplementation(() => undefined);
      writeSettings(db, learnerFirst);
      db.$client.exec("DROP TABLE memories");
      const { model, requests } = fakeModel(["Where did you go?"]);
      const app = testApp({ db, conversations: { "claude-sonnet-5-5": model } });

      const started = await app.request("/api/sessions", { method: "POST", headers: localHeaders });
      const { id } = sessionStartSchema.parse(await started.json());
      await Bun.sleep(0);
      const events = await readReply(app, id, { learnerTurns: [hiking] });

      expect(started.status).toBe(201);
      expect(events).toEqual([{ type: "error", message: "The partner could not reply" }]);
      expect(requests).toEqual([]);
      expect(logged).toHaveBeenCalledTimes(1);
    });
  });

  describe("failures", () => {
    test("a client that disconnects aborts the model", async () => {
      const stopped = Promise.withResolvers<void>();
      const model: ConversationModel = {
        async *reply({ signal }) {
          yield "That sounds";
          await whenAborted(signal);
          stopped.resolve();
        },
      };
      const { app, sessionId } = liveApp(model);
      const response = await postReply(app, sessionId, { learnerTurns: [hiking] });
      const reader = response.body?.getReader();

      await reader?.read();
      await reader?.cancel();
      await stopped.promise;
      await Bun.sleep(0);

      expect(speakers(sessionId)).toEqual(["learner"]);
    });

    test("an empty reply ends with an error event and no partner turn", async () => {
      spyOn(console, "error").mockImplementation(() => undefined);
      const { model } = fakeModel([" ", "\n"]);
      const { app, sessionId } = liveApp(model);

      const events = await readReply(app, sessionId, { learnerTurns: [hiking] });

      expect(events.at(-1)).toEqual({ type: "error", message: "The partner could not reply" });
      expect(speakers(sessionId)).toEqual(["learner"]);
    });

    test("404 for an unknown session", async () => {
      const { model, requests } = fakeModel(["Hi!"]);

      const response = await postReply(
        testApp({ conversations: { "claude-sonnet-5-5": model } }),
        crypto.randomUUID(),
        {
          learnerTurns: [hiking],
        },
      );

      await expectError(response, 404, "Not found");
      expect(requests).toEqual([]);
    });

    test("409 for a session that isn't live", async () => {
      const { model, requests } = fakeModel(["Hi!"]);
      const { app, sessionId } = liveApp(model);
      endSession(sessionId);

      const response = await postReply(app, sessionId, { learnerTurns: [hiking] });

      await expectError(response, 409, "Session is not live");
      expect(requests).toEqual([]);
      expect(transcript(sessionId)).toEqual([]);
    });

    test("503 when the session's model isn't available", async () => {
      const sessionId = liveSession({ ...learnerFirst, partnerModel: "gpt-6-astra" });
      const app = testApp({ db, conversations: { "claude-sonnet-5-5": fakeModel(["Hi!"]).model } });

      const response = await postReply(app, sessionId, { learnerTurns: [hiking], wrapUp: true });

      await expectError(response, 503, "GPT-6.2 Astra is not available");
      expect(transcript(sessionId)).toEqual([]);
    });

    test.each([
      ["no learnerTurns", {}],
      ["a blank turn", { learnerTurns: [{ ...hiking, text: "  " }] }],
      ["an unknown trigger", { learnerTurns: [{ ...hiking, trigger: "silence" }] }],
      ["a fractional atMs", { learnerTurns: [{ ...hiking, atMs: 1.5 }] }],
      ["a non-boolean wrapUp", { learnerTurns: [hiking], wrapUp: "yes" }],
    ])("400 for %s", async (_, body) => {
      const { model, requests } = fakeModel(["Hi!"]);
      const { app, sessionId } = liveApp(model);

      const response = await postReply(app, sessionId, body);

      expect(response.status).toBe(400);
      expect(requests).toEqual([]);
      expect(transcript(sessionId)).toEqual([]);
    });
  });

  describe("an empty request", () => {
    test.each([
      ["before the learner has spoken", false],
      ["once the partner has replied", true],
    ])("400 %s", async (_, replied) => {
      const { model, requests } = fakeModel(["Where did you go?"]);
      const { app, sessionId } = liveApp(model);
      if (replied) {
        await readReply(app, sessionId, { learnerTurns: [hiking] });
      }
      const stored = transcript(sessionId);

      const response = await postReply(app, sessionId, { learnerTurns: [], wrapUp: true });

      await expectError(
        response,
        400,
        "learnerTurns: Must not be empty when the partner has nothing to reply to",
      );
      expect(requests).toHaveLength(replied ? 1 : 0);
      expect(transcript(sessionId)).toEqual(stored);
    });

    test("after an error, asks again for a reply to the stored turns", async () => {
      const logged = spyOn(console, "error").mockImplementation(() => undefined);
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
      const { app, sessionId } = liveApp(model);

      const failed = await readReply(app, sessionId, { learnerTurns: [hiking] });
      const retried = await readReply(app, sessionId, { learnerTurns: [] });

      expect(failed).toEqual([{ type: "error", message: "The partner could not reply" }]);
      expect(retried).toEqual([{ type: "delta", text: "Where did you go?" }, { type: "done" }]);
      expect(requests[1]?.messages).toEqual([{ role: "user", content: hiking.text }]);
      expect(speakers(sessionId)).toEqual(["learner", "partner"]);
      expect(logged).toHaveBeenCalledTimes(1);
    });
  });

  test("a new request aborts the reply in flight, even one that ends late", async () => {
    const { model, requests, stalled } = stallingUntilReplaced(2);
    const { app, sessionId } = liveApp(model);

    const firstEvents = readReply(app, sessionId, { learnerTurns: [hiking] });
    await stalled[0];
    const secondEvents = readReply(app, sessionId, { learnerTurns: [leaving] });
    const first = await firstEvents;
    await stalled[1];
    const thirdEvents = readReply(app, sessionId, { learnerTurns: [hiking] });

    expect(first).toEqual([{ type: "delta", text: "Oh, where" }]);
    expect(await secondEvents).toEqual([{ type: "delta", text: "Oh, where" }]);
    expect(await thirdEvents).toEqual([{ type: "delta", text: "Sorry, go on!" }, { type: "done" }]);
    expect(requests[0]?.signal.aborted).toBe(true);
    expect(requests[1]?.messages).toEqual([
      { role: "user", content: hiking.text },
      { role: "user", content: leaving.text },
    ]);
    expect(speakers(sessionId)).toEqual(["learner", "learner", "learner", "partner"]);
  });
});

describe("POST /api/sessions/:id/interrupt", () => {
  const heard = (text: string) => [
    learnerTurn(1, hiking),
    partnerTurn({ id: 2, text, atMs: hiking.atMs, interrupted: true }),
  ];

  test.each([
    ["  That sounds  ", heard("That sounds")],
    ["", [learnerTurn(1, hiking)]],
  ])("mid-reply, aborts the model and keeps %j of it", async (spokenText, stored) => {
    const { model, requests, streaming } = stallingModel("That sounds lovely! Where");
    const { app, sessionId } = liveApp(model);
    const events = readReply(app, sessionId, { learnerTurns: [hiking] });
    await streaming;

    const response = await postInterrupt(app, sessionId, { spokenText });

    expect(response.status).toBe(204);
    expect(requests[0]?.signal.aborted).toBe(true);
    expect(await events).toEqual([{ type: "delta", text: "That sounds lovely! Where" }]);
    expect(transcript(sessionId)).toMatchObject(stored);
  });

  test.each([
    ["That sounds lovely!", heard("That sounds lovely!")],
    ["  ", [learnerTurn(1, hiking)]],
  ])("after the reply, keeps %j of it", async (spokenText, stored) => {
    const { model } = fakeModel(["That sounds lovely! ", "Where did you go?"]);
    const { app, sessionId } = liveApp(model);
    await readReply(app, sessionId, { learnerTurns: [hiking] });

    await postInterrupt(app, sessionId, { spokenText });

    expect(transcript(sessionId)).toMatchObject(stored);
  });

  test("leaves the partner turns of earlier replies alone", async () => {
    const { app, sessionId } = liveApp(fakeModel(["Where did you go?"]).model);
    await readReply(app, sessionId, { learnerTurns: [hiking] });
    const { model, streaming } = stallingModel("Sure, talk to you");
    const stalling = testApp({ db, conversations: { "claude-sonnet-5-5": model } });
    const events = readReply(stalling, sessionId, { learnerTurns: [leaving] });
    await streaming;

    await postInterrupt(stalling, sessionId, { spokenText: "Sure" });
    await events;

    expect(transcript(sessionId)).toMatchObject([
      learnerTurn(1, hiking),
      partnerTurn({ id: 2, text: "Where did you go?", atMs: hiking.atMs, interrupted: false }),
      learnerTurn(3, leaving),
      partnerTurn({ id: 4, text: "Sure", atMs: leaving.atMs, interrupted: true }),
    ]);
  });

  test.each(["That sounds", ""])("repeating the interrupt %j is a no-op", async (spokenText) => {
    const { model, streaming } = stallingModel("That sounds lovely!");
    const { app, sessionId } = liveApp(model);
    const events = readReply(app, sessionId, { learnerTurns: [hiking] });
    await streaming;
    await postInterrupt(app, sessionId, { spokenText });
    await events;
    const interrupted = transcript(sessionId);

    const response = await postInterrupt(app, sessionId, { spokenText });

    expect(response.status).toBe(204);
    expect(transcript(sessionId)).toEqual(interrupted);
  });

  test("404 for an unknown session", async () => {
    const response = await postInterrupt(testApp(), crypto.randomUUID(), { spokenText: "Sure" });

    await expectError(response, 404, "Not found");
  });

  test("409 for a session that isn't live", async () => {
    const { app, sessionId } = liveApp(fakeModel(["That sounds lovely!"]).model);
    await readReply(app, sessionId, { learnerTurns: [hiking] });
    endSession(sessionId);

    const response = await postInterrupt(app, sessionId, { spokenText: "" });

    await expectError(response, 409, "Session is not live");
    expect(speakers(sessionId)).toEqual(["learner", "partner"]);
  });

  test("400 without spokenText", async () => {
    const { app, sessionId } = liveApp(fakeModel(["That sounds lovely!"]).model);
    await readReply(app, sessionId, { learnerTurns: [hiking] });

    const response = await postInterrupt(app, sessionId, {});

    await expectError(
      response,
      400,
      "spokenText: Invalid input: expected string, received undefined",
    );
    expect(speakers(sessionId)).toEqual(["learner", "partner"]);
  });
});

describe("POST /api/sessions/:id/end", () => {
  test("aborts a reply that is still streaming", async () => {
    await using dataDir = await temporaryDataDir();
    const { model, requests, streaming } = stallingModel("That sounds lovely! Where");
    const { app, sessionId } = liveApp(model, { dataDir: dataDir.path });
    const events = readReply(app, sessionId, { learnerTurns: [hiking] });
    await streaming;

    const response = await postEnd(app, sessionId, shortRecording);

    expect(await response.json()).toEqual({ kept: true });
    expect(requests[0]?.signal.aborted).toBe(true);
    expect(await events).toEqual([{ type: "delta", text: "That sounds lovely! Where" }]);
    expect(speakers(sessionId)).toEqual(["learner"]);
  });
});
