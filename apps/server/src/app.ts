import type { Health } from "@triolingo/shared/health";
import { languageCodeSchema } from "@triolingo/shared/languages";
import { settingsSchema } from "@triolingo/shared/settings";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { validator } from "hono/validator";
import * as z from "zod";
import type { Config } from "./config";
import type { Database } from "./db/client";
import { createDeepgramRelay } from "./deepgram-relay";
import { localOnly } from "./local-only";
import {
  createSession,
  deleteSession,
  findSession,
  listSessions,
  sessionsQuerySchema,
} from "./sessions";
import { readSettings, writeSettings } from "./settings";
import type { VoiceCatalog } from "./voices";

export type AppDeps = { config: Config; db: Database; voices: VoiceCatalog; deepgramUrl: string };

const patchBodySchema = z
  .looseObject({})
  .refine((body) => Object.keys(body).length > 0, "Nothing to update");

const voicesQuerySchema = z.object({ language: languageCodeSchema });

function health(config: Config): Health {
  return {
    status: "ok",
    keys: {
      anthropic: config.anthropicApiKey !== null,
      deepgram: config.deepgramApiKey !== null,
    },
  };
}

function describeIssue({ path, message }: z.core.$ZodIssue): string {
  return path.length === 0 ? message : `${path.join(".")}: ${message}`;
}

function validate<Schema extends z.ZodType>(schema: Schema, value: unknown): z.output<Schema> {
  const result = schema.safeParse(value);
  if (result.success) {
    return result.data;
  }
  const [issue] = result.error.issues;
  throw new HTTPException(400, { message: issue ? describeIssue(issue) : "Invalid input" });
}

export function createApp(deps: AppDeps) {
  const deepgramRelay = createDeepgramRelay(deps.config.deepgramApiKey, deps.deepgramUrl);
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
    .post("/api/sessions", (context) => context.json(createSession(deps.db), 201))
    .get(
      "/api/sessions",
      validator("query", (query) => validate(sessionsQuerySchema, query)),
      (context) => context.json(listSessions(deps.db, context.req.valid("query"))),
    )
    .get("/api/sessions/:id", (context) => {
      const session = findSession(deps.db, context.req.param("id"));
      return session === undefined ? context.notFound() : context.json(session);
    })
    .delete("/api/sessions/:id", (context) =>
      deleteSession(deps.db, context.req.param("id"))
        ? context.body(null, 204)
        : context.notFound(),
    )
    .get("/api/deepgram/listen", deepgramRelay("listen"))
    .get("/api/deepgram/speak", deepgramRelay("speak"));
}
