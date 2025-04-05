import type { LanguageCode } from "@triolingo/shared/languages";
import { sessionStatuses, speakers, turnTriggers } from "@triolingo/shared/session";
import type { Settings } from "@triolingo/shared/settings";
import { sql } from "drizzle-orm";
import { check, index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const settings = sqliteTable(
  "settings",
  {
    id: integer().primaryKey(),
    data: text({ mode: "json" }).$type<Settings>().notNull(),
    updatedAt: integer({ mode: "timestamp_ms" }).notNull(),
  },
  () => [check("settings_single_row", sql`id = 1`)],
);

export const sessions = sqliteTable(
  "sessions",
  {
    id: text().primaryKey(),
    language: text().$type<LanguageCode>().notNull(),
    status: text({ enum: sessionStatuses }).notNull(),
    startedAt: integer({ mode: "timestamp_ms" }).notNull(),
    endedAt: integer({ mode: "timestamp_ms" }),
    settings: text({ mode: "json" }).$type<Settings>().notNull(),
  },
  (table) => [index("sessions_language_started_at_idx").on(table.language, table.startedAt)],
);

export const turns = sqliteTable(
  "turns",
  {
    id: integer().primaryKey({ autoIncrement: true }),
    sessionId: text()
      .notNull()
      .references(() => sessions.id, { onDelete: "cascade" }),
    speaker: text({ enum: speakers }).notNull(),
    text: text().notNull(),
    atMs: integer().notNull(),
    startMs: integer(),
    endMs: integer(),
    trigger: text({ enum: turnTriggers }),
    interrupted: integer({ mode: "boolean" }).notNull().default(false),
  },
  (table) => [index("turns_session_id_idx").on(table.sessionId)],
);

export const memories = sqliteTable(
  "memories",
  {
    id: integer().primaryKey(),
    sessionId: text().references(() => sessions.id, { onDelete: "set null" }),
    language: text().$type<LanguageCode>().notNull(),
    kind: text({ enum: ["fact", "gist"] }).notNull(),
    text: text().notNull(),
    createdAt: integer({ mode: "timestamp_ms" }).notNull(),
  },
  (table) => [index("memories_session_id_idx").on(table.sessionId)],
);
