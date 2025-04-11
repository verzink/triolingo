import { replyRequestSchema } from "@triolingo/shared/reply";
import { Hono } from "hono";
import { validator } from "hono/validator";
import type { AppDeps } from "./app";
import { type BunServerEnv, partnerReply } from "./conversation/reply";
import {
  createSession,
  deleteSession,
  findSession,
  listSessions,
  sessionsQuerySchema,
} from "./sessions";
import { validate } from "./validate";

export function sessionRoutes(deps: AppDeps) {
  return new Hono<BunServerEnv>()
    .post("/", (context) => context.json(createSession(deps.db), 201))
    .get(
      "/",
      validator("query", (query) => validate(sessionsQuerySchema, query)),
      (context) => context.json(listSessions(deps.db, context.req.valid("query"))),
    )
    .get("/:id", (context) => {
      const session = findSession(deps.db, context.req.param("id"));
      return session === undefined ? context.notFound() : context.json(session);
    })
    .delete("/:id", (context) =>
      deleteSession(deps.db, context.req.param("id"))
        ? context.body(null, 204)
        : context.notFound(),
    )
    .post(
      "/:id/reply",
      validator("json", (body) => validate(replyRequestSchema, body)),
      (context) => partnerReply(context, deps, context.req.param("id"), context.req.valid("json")),
    );
}
