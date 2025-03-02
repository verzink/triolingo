import type { Health } from "@triolingo/shared/health";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import type { Config } from "./config";
import type { Database } from "./db/client";
import { localOnly } from "./local-only";

export type AppDeps = { config: Config; db: Database };

function health(config: Config): Health {
  return {
    status: "ok",
    keys: {
      anthropic: config.anthropicApiKey !== null,
      deepgram: config.deepgramApiKey !== null,
    },
  };
}

export function createApp(deps: AppDeps) {
  return new Hono()
    .use(localOnly(deps.config.port))
    .onError((error, context) => {
      if (error instanceof HTTPException) {
        return context.json({ error: error.message }, error.status);
      }
      console.error(error);
      return context.json({ error: "Something went wrong" }, 500);
    })
    .notFound((context) => context.json({ error: "Not found" }, 404))
    .get("/api/health", (context) => context.json(health(deps.config)));
}
