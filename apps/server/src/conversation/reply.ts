import type { ReplyEvent, ReplyRequest } from "@triolingo/shared/reply";
import type { Turn } from "@triolingo/shared/session";
import type { Settings } from "@triolingo/shared/settings";
import type { Voice, VoiceGender } from "@triolingo/shared/voices";
import type { Server } from "bun";
import { asc, desc, eq } from "drizzle-orm";
import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import { type SSEStreamingApi, streamSSE } from "hono/streaming";
import type { AppDeps } from "../app";
import type { Database } from "../db/client";
import * as schema from "../db/schema";
import type { VoiceCatalog } from "../voices";
import type { ConversationModel, ConversationRequest } from "./claude";
import { toClaudeMessages } from "./messages";
import { partnerPrompt, wrapUpInstruction } from "./prompt";

export type BunServerEnv = { Bindings: Pick<Server<unknown>, "timeout"> };

type NewTurn = typeof schema.turns.$inferInsert;

type PendingReply = {
  sessionId: string;
  settings: Settings;
  conversation: ConversationModel;
  atMs: number;
};

const memoryLimit = 20;

function findSessionState(db: Database, id: string) {
  return db
    .select({ status: schema.sessions.status, settings: schema.sessions.settings })
    .from(schema.sessions)
    .where(eq(schema.sessions.id, id))
    .get();
}

function conversationTurns(db: Database, sessionId: string) {
  return db
    .select({ speaker: schema.turns.speaker, text: schema.turns.text })
    .from(schema.turns)
    .where(eq(schema.turns.sessionId, sessionId))
    .orderBy(asc(schema.turns.atMs), asc(schema.turns.id))
    .all();
}

function recentMemories(db: Database, settings: Settings): string[] {
  if (!settings.memory) {
    return [];
  }
  return db
    .select({ text: schema.memories.text })
    .from(schema.memories)
    .where(eq(schema.memories.language, settings.practiceLanguage))
    .orderBy(desc(schema.memories.createdAt), desc(schema.memories.id))
    .limit(memoryLimit)
    .all()
    .map(({ text }) => text);
}

async function voiceGender(voices: VoiceCatalog, settings: Settings): Promise<VoiceGender | null> {
  const language = settings.practiceLanguage;
  const catalog = await voices.list(language).catch((cause: unknown): Voice[] => {
    console.error(cause);
    return [];
  });
  return catalog.find((voice) => voice.id === settings.voices[language])?.gender ?? null;
}

function partnerSpeaksFirst(settings: Settings, turns: Pick<Turn, "speaker">[]): boolean {
  return settings.firstSpeaker === "partner" && turns.every((turn) => turn.speaker === "system");
}

function replyAtMs(request: ReplyRequest): number {
  return Math.max(0, ...request.learnerTurns.map((turn) => turn.atMs));
}

function requestTurns(sessionId: string, request: ReplyRequest, atMs: number): NewTurn[] {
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

function insertTurns(db: Database, turns: NewTurn[]): void {
  if (turns.length > 0) {
    db.insert(schema.turns).values(turns).run();
  }
}

function insertPartnerTurn(db: Database, { sessionId, atMs }: PendingReply, text: string): number {
  return db
    .insert(schema.turns)
    .values({ sessionId, speaker: "partner", text, atMs })
    .returning({ id: schema.turns.id })
    .get().id;
}

function sendEvent(stream: SSEStreamingApi, event: ReplyEvent): Promise<void> {
  return stream.writeSSE({ data: JSON.stringify(event) });
}

async function conversationRequest(
  deps: AppDeps,
  { sessionId, settings }: PendingReply,
  signal: AbortSignal,
): Promise<ConversationRequest> {
  const messages = toClaudeMessages(conversationTurns(deps.db, sessionId), settings);
  const memories = recentMemories(deps.db, settings);
  const gender = await voiceGender(deps.voices, settings);
  return { system: partnerPrompt(settings, memories, gender), messages, signal };
}

async function relayReply(stream: SSEStreamingApi, deltas: AsyncIterable<string>): Promise<string> {
  let text = "";
  for await (const delta of deltas) {
    text += delta;
    await sendEvent(stream, { type: "delta", text: delta });
  }
  const reply = text.trim();
  if (reply === "") {
    throw new Error("The reply has no text");
  }
  return reply;
}

async function streamReply(stream: SSEStreamingApi, deps: AppDeps, pending: PendingReply) {
  const controller = new AbortController();
  stream.onAbort(() => controller.abort());
  try {
    const request = await conversationRequest(deps, pending, controller.signal);
    const text = await relayReply(stream, pending.conversation.reply(request));
    if (!controller.signal.aborted) {
      const turnId = insertPartnerTurn(deps.db, pending, text);
      await sendEvent(stream, { type: "done", turnId, text });
    }
  } catch (error) {
    if (!controller.signal.aborted) {
      console.error(error);
      await sendEvent(stream, { type: "error", message: "The partner could not reply" });
    }
  }
}

export function partnerReply(
  context: Context<BunServerEnv>,
  deps: AppDeps,
  sessionId: string,
  request: ReplyRequest,
) {
  const session = findSessionState(deps.db, sessionId);
  if (session === undefined) {
    return context.notFound();
  }
  if (session.status !== "live") {
    throw new HTTPException(409, { message: "Session is not live" });
  }
  if (
    request.learnerTurns.length === 0 &&
    !partnerSpeaksFirst(session.settings, conversationTurns(deps.db, sessionId))
  ) {
    throw new HTTPException(400, {
      message: "learnerTurns: Must not be empty unless the partner speaks first",
    });
  }
  const { conversation } = deps;
  if (conversation === null) {
    throw new HTTPException(503, { message: "Anthropic key is not configured" });
  }
  const atMs = replyAtMs(request);
  insertTurns(deps.db, requestTurns(sessionId, request, atMs));
  context.env.timeout(context.req.raw, 0);
  return streamSSE(context, (stream) =>
    streamReply(stream, deps, { sessionId, settings: session.settings, conversation, atMs }),
  );
}
