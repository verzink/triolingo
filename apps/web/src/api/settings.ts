import { type Settings, settingsSchema } from "@triolingo/shared/settings";
import { fetchJson } from "./client";

export function saveSettings(patch: Partial<Settings>): Promise<Settings> {
  return fetchJson("/api/settings", settingsSchema, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(patch),
  });
}
