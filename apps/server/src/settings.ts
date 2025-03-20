import { type Settings, defaultSettings } from "@triolingo/shared/settings";
import type { Database } from "./db/client";
import * as schema from "./db/schema";

export function readSettings(db: Database): Settings {
  return { ...defaultSettings, ...db.select().from(schema.settings).get()?.data };
}

export function writeSettings(db: Database, settings: Settings): void {
  const updatedAt = new Date();
  db.insert(schema.settings)
    .values({ id: 1, data: settings, updatedAt })
    .onConflictDoUpdate({ target: schema.settings.id, set: { data: settings, updatedAt } })
    .run();
}
