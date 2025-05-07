import { queryOptions } from "@tanstack/react-query";
import { settingsSchema } from "@triolingo/shared/settings";
import { fetchJson } from "./client";

export const settingsQuery = queryOptions({
  queryKey: ["settings"],
  queryFn: ({ signal }) => fetchJson("/api/settings", settingsSchema, { signal }),
});
