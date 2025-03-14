import { type Settings, defaultSettings, settingsSchema } from "@triolingo/shared/settings";
import * as z from "zod";
import type { Database } from "./db/client";
import * as schema from "./db/schema";

export const settingsPatchSchema = z
  .object(
    Object.fromEntries(
      Object.entries(settingsSchema.shape).map(([key, field]) => [key, field.unwrap()] as const),
    ),
  )
  .partial();

export function readSettings(db: Database): Settings {
  return db.select().from(schema.settings).get()?.data ?? defaultSettings;
}

export function writeSettings(db: Database, settings: Settings): void {
  const updatedAt = new Date();
  db.insert(schema.settings)
    .values({ id: 1, data: settings, updatedAt })
    .onConflictDoUpdate({ target: schema.settings.id, set: { data: settings, updatedAt } })
    .run();
}
