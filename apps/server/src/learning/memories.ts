import type { Review } from "@triolingo/shared/review";
import type { Settings } from "@triolingo/shared/settings";
import { and, desc, eq, isNull, ne, or } from "drizzle-orm";
import type { Database } from "../db/client";
import * as schema from "../db/schema";

type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

const memoryLimit = 20;

const knownFactLimit = 25;

function findConversation(db: Database | Transaction, sessionId: string) {
  return db
    .select({
      language: schema.sessions.language,
      startedAt: schema.sessions.startedAt,
      settings: schema.sessions.settings,
    })
    .from(schema.sessions)
    .where(eq(schema.sessions.id, sessionId))
    .get();
}

function memoriesOf({ learnerFacts, conversationGist }: Review) {
  const facts = learnerFacts.map((fact) => ({ kind: "fact" as const, text: fact.trim() }));
  const gist = { kind: "gist" as const, text: conversationGist.trim() };
  return [...facts, gist].filter(({ text }) => text !== "");
}

export function recentMemories(db: Database, settings: Settings): string[] {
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

export function saveMemories(db: Database, sessionId: string, review: Review): void {
  db.transaction((tx) => {
    const conversation = findConversation(tx, sessionId);
    if (conversation === undefined) {
      return;
    }
    tx.delete(schema.memories).where(eq(schema.memories.sessionId, sessionId)).run();
    if (!conversation.settings.memory) {
      return;
    }
    const { language, startedAt } = conversation;
    for (const memory of memoriesOf(review)) {
      tx.insert(schema.memories)
        .values({ ...memory, sessionId, language, createdAt: startedAt })
        .run();
    }
  });
}

export function knownFacts(db: Database, sessionId: string): string[] {
  const conversation = findConversation(db, sessionId);
  if (conversation === undefined || !conversation.settings.memory) {
    return [];
  }
  return db
    .select({ text: schema.memories.text })
    .from(schema.memories)
    .where(
      and(
        eq(schema.memories.language, conversation.language),
        eq(schema.memories.kind, "fact"),
        or(isNull(schema.memories.sessionId), ne(schema.memories.sessionId, sessionId)),
      ),
    )
    .orderBy(desc(schema.memories.createdAt), desc(schema.memories.id))
    .limit(knownFactLimit)
    .all()
    .map(({ text }) => text)
    .toReversed();
}
