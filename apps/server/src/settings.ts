import { savedPartnerModelSchema } from "@triolingo/shared/models";
import { type Settings, settingsSchema } from "@triolingo/shared/settings";
import type { Database } from "./db/client";
import * as schema from "./db/schema";

const storedSettingsSchema = settingsSchema.extend({ partnerModel: savedPartnerModelSchema });

export function readSettings(db: Database): Settings {
  return storedSettingsSchema.parse(db.select().from(schema.settings).get()?.data ?? {});
}

export function writeSettings(db: Database, settings: Settings): void {
  const updatedAt = new Date();
  db.insert(schema.settings)
    .values({ id: 1, data: settings, updatedAt })
    .onConflictDoUpdate({ target: schema.settings.id, set: { data: settings, updatedAt } })
    .run();
}
