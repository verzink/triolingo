import { partnerModels } from "@triolingo/shared/models";
import type { PatternNote } from "@triolingo/shared/patterns";
import type { ReplyEvent, ReplyRequest } from "@triolingo/shared/reply";
import type { Settings } from "@triolingo/shared/settings";
import type { Voice, VoiceGender } from "@triolingo/shared/voices";
import { asc, eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import type { SSEStreamingApi } from "hono/streaming";
import type { AppDeps } from "../app";
import type { Database } from "../db/client";
import * as schema from "../db/schema";
import { latestLevel } from "../learning/level";
import { recentMemories } from "../learning/memories";
import type { VoiceCatalog } from "../voices";
import { toConversationMessages } from "./messages";
import type { ConversationModel } from "./model";
import { partnerPrompt, wrapUpInstruction } from "./prompt";

type AcceptedReply = {
  sessionId: string;
  settings: Settings;
  targets: PatternNote[];
  conversation: ConversationModel;
  request: ReplyRequest;
  atMs: number;
};

type ReplyRun = AcceptedReply & { system: Promise<string>; signal: AbortSignal };

type NewTurn = typeof schema.turns.$inferInsert;

function findSessionState(db: Database, id: string) {
  return db
    .select({
      status: schema.sessions.status,
      settings: schema.sessions.settings,
      targets: schema.sessions.targets,
    })
    .from(schema.sessions)
    .where(eq(schema.sessions.id, id))
    .get();
}

function requireLiveSession(db: Database, id: string) {
  const session = findSessionState(db, id);
  if (session === undefined) {
    throw new HTTPException(404, { message: "Not found" });
  }
  if (session.status !== "live") {
    throw new HTTPException(409, { message: "Session is not live" });
  }
  return session;
}

function conversationTurns(db: Database, sessionId: string) {
  return db
    .select({
      id: schema.turns.id,
      speaker: schema.turns.speaker,
      text: schema.turns.text,
      atMs: schema.turns.atMs,
    })
    .from(schema.turns)
    .where(eq(schema.turns.sessionId, sessionId))
    .orderBy(asc(schema.turns.atMs), asc(schema.turns.id))
    .all();
}

async function voiceGender(voices: VoiceCatalog, settings: Settings): Promise<VoiceGender | null> {
  const language = settings.practiceLanguage;
  const catalog = await voices.list(language).catch((cause: unknown): Voice[] => {
    console.error(cause);
    return [];
  });
  return catalog.find((voice) => voice.id === settings.voices[language])?.gender ?? null;
}

function partnerOwesReply(settings: Settings, turns: Pick<schema.Turn, "speaker">[]): boolean {
  const lastSpoken = turns.findLast((turn) => turn.speaker !== "system");
  if (lastSpoken === undefined) {
    return settings.firstSpeaker === "partner";
  }
  return lastSpoken.speaker === "learner";
}

function latestAtMs(turns: Pick<schema.Turn, "atMs">[]): number {
  return Math.max(0, ...turns.map((turn) => turn.atMs));
}

function requestTurns({ sessionId, request, atMs }: AcceptedReply): NewTurn[] {
  const learnerTurns = request.learnerTurns.map((turn): NewTurn => ({
    ...turn,
    sessionId,
    speaker: "learner",
  }));
  if (!request.wrapUp) {
    return learnerTurns;
  }
  return [...learnerTurns, { sessionId, speaker: "system", text: wrapUpInstruction, atMs }];
}

function insertPartnerTurn(db: Database, { sessionId, atMs }: AcceptedReply, text: string): void {
  db.insert(schema.turns).values({ sessionId, speaker: "partner", text, atMs }).run();
}

function sendEvent(stream: SSEStreamingApi, event: ReplyEvent): Promise<void> {
  return stream.writeSSE({ data: JSON.stringify(event) });
}

async function relayReply(stream: SSEStreamingApi, deltas: AsyncIterable<string>): Promise<string> {
  let text = "";
  for await (const delta of deltas) {
    text += delta;
    await sendEvent(stream, { type: "delta", text: delta });
  }
  const reply = text.trim();
  if (reply === "") {
    throw new Error("Empty reply");
  }
  return reply;
}

function acceptReply(deps: AppDeps, sessionId: string, request: ReplyRequest): AcceptedReply {
  const session = requireLiveSession(deps.db, sessionId);
  const storedTurns = conversationTurns(deps.db, sessionId);
  if (request.learnerTurns.length === 0 && !partnerOwesReply(session.settings, storedTurns)) {
    throw new HTTPException(400, {
      message: "learnerTurns: Must not be empty when the partner has nothing to reply to",
    });
  }
  const { partnerModel } = session.settings;
  const conversation = deps.conversations[partnerModel];
  if (conversation === null) {
    throw new HTTPException(503, {
      message: `${partnerModels[partnerModel].name} is not available`,
    });
  }
  return {
    sessionId,
    settings: session.settings,
    targets: session.targets,
    conversation,
    request,
    atMs: latestAtMs([...storedTurns, ...request.learnerTurns]),
  };
}

function storeRequestTurns(db: Database, reply: AcceptedReply): void {
  const turns = requestTurns(reply);
  if (turns.length > 0) {
    db.insert(schema.turns).values(turns).run();
  }
}

async function loadPartnerPrompt(
  db: Database,
  voices: VoiceCatalog,
  { settings, targets }: Pick<AcceptedReply, "settings" | "targets">,
): Promise<string> {
  const memories = recentMemories(db, settings);
  const estimatedLevel = latestLevel(db, settings.practiceLanguage);
  const gender = await voiceGender(voices, settings);
  return partnerPrompt({ settings, memories, voiceGender: gender, targets, estimatedLevel });
}

async function streamReply(stream: SSEStreamingApi, db: Database, run: ReplyRun): Promise<void> {
  const { conversation, signal } = run;
  try {
    const messages = toConversationMessages(conversationTurns(db, run.sessionId), run.settings);
    const deltas = conversation.reply({ system: await run.system, messages, signal });
    const text = await relayReply(stream, deltas);
    if (!signal.aborted) {
      insertPartnerTurn(db, run, text);
      await sendEvent(stream, { type: "done" });
    }
  } catch (error) {
    if (!signal.aborted) {
      console.error(error);
      await sendEvent(stream, { type: "error", message: "The partner could not reply" });
    }
  }
}

function cutLatestReply(db: Database, sessionId: string, spokenText: string): void {
  const turns = conversationTurns(db, sessionId);
  const lastSpoken = turns.findLast((turn) => turn.speaker !== "system");
  const replyTurn = lastSpoken?.speaker === "partner" ? lastSpoken : undefined;
  if (replyTurn === undefined) {
    if (spokenText !== "") {
      db.insert(schema.turns)
        .values({
          sessionId,
          speaker: "partner",
          text: spokenText,
          atMs: latestAtMs(turns),
          interrupted: true,
        })
        .run();
    }
  } else if (spokenText === "") {
    db.delete(schema.turns).where(eq(schema.turns.id, replyTurn.id)).run();
  } else {
    db.update(schema.turns)
      .set({ text: spokenText, interrupted: true })
      .where(eq(schema.turns.id, replyTurn.id))
      .run();
  }
}

export function createReplies(deps: AppDeps) {
  const inFlightReplies = new Map<string, AbortController>();
  let latestPrompt: { sessionId: string; system: Promise<string> } | undefined;

  function sessionPrompt(
    sessionId: string,
    session: Pick<AcceptedReply, "settings" | "targets">,
  ): Promise<string> {
    if (latestPrompt?.sessionId !== sessionId) {
      latestPrompt = { sessionId, system: loadPartnerPrompt(deps.db, deps.voices, session) };
    }
    return latestPrompt.system;
  }

  function stop(sessionId: string): void {
    inFlightReplies.get(sessionId)?.abort();
    inFlightReplies.delete(sessionId);
  }

  function takeOverReply(sessionId: string): AbortController {
    stop(sessionId);
    const controller = new AbortController();
    inFlightReplies.set(sessionId, controller);
    return controller;
  }

  function releaseReply(sessionId: string, controller: AbortController): void {
    if (inFlightReplies.get(sessionId) === controller) {
      inFlightReplies.delete(sessionId);
    }
  }

  return {
    preparePrompt(sessionId: string): void {
      void sessionPrompt(sessionId, requireLiveSession(deps.db, sessionId)).catch(() => undefined);
    },
    start(sessionId: string, request: ReplyRequest) {
      const reply = acceptReply(deps, sessionId, request);
      const system = sessionPrompt(sessionId, reply);
      const controller = takeOverReply(sessionId);
      storeRequestTurns(deps.db, reply);
      return async (stream: SSEStreamingApi) => {
        stream.onAbort(() => controller.abort());
        try {
          await streamReply(stream, deps.db, { ...reply, system, signal: controller.signal });
        } finally {
          releaseReply(sessionId, controller);
        }
      };
    },
    stop,
    interrupt(sessionId: string, spokenText: string): void {
      requireLiveSession(deps.db, sessionId);
      stop(sessionId);
      cutLatestReply(deps.db, sessionId, spokenText);
    },
  };
}
