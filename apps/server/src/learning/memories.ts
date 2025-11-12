import type { Settings } from "@triolingo/shared/settings";
import { desc, eq } from "drizzle-orm";
import type { Database } from "../db/client";
import * as schema from "../db/schema";

const memoryLimit = 20;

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
