import { Database as SQLiteClient } from "bun:sqlite";
import { type BunSQLiteDatabase, drizzle } from "drizzle-orm/bun-sqlite";
import { migrate } from "drizzle-orm/bun-sqlite/migrator";
import { join } from "node:path";
import * as schema from "./schema";

export type Database = BunSQLiteDatabase<typeof schema> & { $client: SQLiteClient };

export type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

const migrationsFolder = join(import.meta.dirname, "..", "..", "drizzle");

export function openDatabase(path: string): Database {
  const client = new SQLiteClient(path);
  client.exec("PRAGMA journal_mode = WAL");
  const db = drizzle({ client, schema, casing: "snake_case" });
  migrate(db, { migrationsFolder });
  client.exec("PRAGMA foreign_keys = ON");
  return db;
}
