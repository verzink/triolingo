import { interruptRequestSchema, replyRequestSchema } from "@triolingo/shared/reply";
import type { Server } from "bun";
import { Hono } from "hono";
import { streamSSE } from "hono/streaming";
import { validator } from "hono/validator";
import type { AppDeps } from "./app";
import { createReplies } from "./conversation/reply";
import {
  createSession,
  deleteSession,
  findSession,
  listSessions,
  sessionsQuerySchema,
} from "./sessions";
import { validate } from "./validate";

type BunServerEnv = { Bindings: Pick<Server<unknown>, "timeout"> };

export function sessionRoutes(deps: AppDeps) {
  const replies = createReplies(deps);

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
      (context) => {
        const run = replies.start(context.req.param("id"), context.req.valid("json"));
        context.env.timeout(context.req.raw, 0);
        return streamSSE(context, run);
      },
    )
    .post(
      "/:id/interrupt",
      validator("json", (body) => validate(interruptRequestSchema, body)),
      (context) => {
        replies.interrupt(context.req.param("id"), context.req.valid("json").spokenText);
        return context.body(null, 204);
      },
    );
}
