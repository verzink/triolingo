import type { Health } from "@triolingo/shared/health";
import { settingsSchema } from "@triolingo/shared/settings";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { validator } from "hono/validator";
import * as z from "zod";
import type { AnalysisQueue } from "./analysis/queue";
import type { Config } from "./config";
import type { ConversationModel } from "./conversation/claude";
import type { Database } from "./db/client";
import { createDeepgramRelay } from "./deepgram-relay";
import { localOnly } from "./local-only";
import { deletePracticeData } from "./practice-data";
import type { Phonemizer } from "./pronunciation/g2p";
import { hasModel } from "./pronunciation/model";
import { pronunciationRoutes } from "./pronunciation/routes";
import { sessionRoutes } from "./session-routes";
import { readSettings, writeSettings } from "./settings";
import { readStats, statsQuerySchema } from "./stats";
import { validate } from "./validate";
import { type VoiceCatalog, voicesQuerySchema } from "./voices";
import { serveWebApp } from "./web-app";

export type AppDeps = {
  config: Config;
  db: Database;
  voices: VoiceCatalog;
  conversation: ConversationModel | null;
  analysisQueue: AnalysisQueue;
  deepgramUrl: string;
  loadPhonemizer: () => Promise<Phonemizer>;
  webDir: string | null;
};

const patchBodySchema = z
  .looseObject({})
  .refine((body) => Object.keys(body).length > 0, "Nothing to update");

function health(config: Config): Health {
  return {
    status: "ok",
    keys: {
      anthropic: config.anthropicApiKey !== null,
      deepgram: config.deepgramApiKey !== null,
    },
    pronunciationModel: hasModel(config.dataDir),
  };
}

export function createApp(deps: AppDeps) {
  const deepgramRelay = createDeepgramRelay(deps.config.deepgramApiKey, deps.deepgramUrl);
  return new Hono()
    .use(localOnly(deps.config.port, deps.config.webPort))
    .onError((error, context) => {
      if (error instanceof HTTPException) {
        return context.json({ error: error.message }, error.status);
      }
      console.error(error);
      return context.json({ error: "Something went wrong" }, 500);
    })
    .notFound((context) => context.json({ error: "Not found" }, 404))
    .get("/api/health", (context) => context.json(health(deps.config)))
    .get("/api/settings", (context) => context.json(readSettings(deps.db)))
    .patch(
      "/api/settings",
      validator("json", (body) => validate(patchBodySchema, body)),
      (context) => {
        const settings = validate(settingsSchema, {
          ...readSettings(deps.db),
          ...context.req.valid("json"),
        });
        writeSettings(deps.db, settings);
        return context.json(settings);
      },
    )
    .delete("/api/data", (context) => {
      deletePracticeData(deps.db, deps.config.dataDir);
      return context.body(null, 204);
    })
    .get(
      "/api/stats",
      validator("query", (query) => validate(statsQuerySchema, query)),
      (context) => {
        const { language } = context.req.valid("query");
        return context.json(readStats(deps.db, language));
      },
    )
    .get(
      "/api/voices",
      validator("query", (query) => validate(voicesQuerySchema, query)),
      async (context) => {
        const { language } = context.req.valid("query");
        const voices = await deps.voices.list(language).catch((cause: unknown) => {
          console.error(cause);
          throw new HTTPException(502, { message: "Voice list unavailable" });
        });
        return context.json(voices);
      },
    )
    .route("/api/sessions", sessionRoutes(deps))
    .route("/api/pronunciation", pronunciationRoutes(deps))
    .get("/api/deepgram/listen", deepgramRelay("listen"))
    .get("/api/deepgram/speak", deepgramRelay("speak"))
    .get("*", serveWebApp(deps.webDir));
}
