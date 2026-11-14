import { analysisStatuses } from "@triolingo/shared/analysis";
import type { LanguageCode } from "@triolingo/shared/languages";
import type { MetricKey } from "@triolingo/shared/metrics";
import type { PatternNote } from "@triolingo/shared/patterns";
import type { PronunciationState } from "@triolingo/shared/pronunciation";
import { type Review, mistakeCategories } from "@triolingo/shared/review";
import { sessionStatuses, speakers, turnTriggers } from "@triolingo/shared/session";
import type { Settings } from "@triolingo/shared/settings";
import { sql } from "drizzle-orm";
import { check, index, integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";
import type { Word } from "../analysis/words";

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
    targets: text({ mode: "json" }).$type<PatternNote[]>().notNull().default([]),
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

export type Turn = typeof turns.$inferSelect;

export const analyses = sqliteTable("analyses", {
  sessionId: text()
    .primaryKey()
    .references(() => sessions.id, { onDelete: "cascade" }),
  status: text({ enum: analysisStatuses }).notNull(),
  queuedAt: integer({ mode: "timestamp_ms" }).notNull(),
  speakingMs: integer(),
  metrics: text({ mode: "json" }).$type<Record<MetricKey, number | null>>(),
  review: text({ mode: "json" }).$type<Review>(),
  words: text({ mode: "json" }).$type<Word[]>(),
  pronunciation: text({ mode: "json" }).$type<PronunciationState>(),
});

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

export const patterns = sqliteTable(
  "patterns",
  {
    id: integer().primaryKey({ autoIncrement: true }),
    language: text().$type<LanguageCode>().notNull(),
    title: text().notNull(),
    rule: text().notNull(),
    category: text({ enum: mistakeCategories }).notNull(),
    explanation: text().notNull(),
  },
  (table) => [index("patterns_language_idx").on(table.language)],
);

export const patternHits = sqliteTable(
  "pattern_hits",
  {
    patternId: integer()
      .notNull()
      .references(() => patterns.id, { onDelete: "cascade" }),
    sessionId: text()
      .notNull()
      .references(() => sessions.id, { onDelete: "cascade" }),
    count: integer().notNull(),
    examples: text({ mode: "json" }).$type<{ quote: string; correction: string }[]>().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.patternId, table.sessionId] }),
    index("pattern_hits_session_id_idx").on(table.sessionId),
  ],
);

export const patternUses = sqliteTable(
  "pattern_uses",
  {
    patternId: integer()
      .notNull()
      .references(() => patterns.id, { onDelete: "cascade" }),
    sessionId: text()
      .notNull()
      .references(() => sessions.id, { onDelete: "cascade" }),
    correctUses: integer().notNull(),
    example: text().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.patternId, table.sessionId] }),
    index("pattern_uses_session_id_idx").on(table.sessionId),
  ],
);
