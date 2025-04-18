import { replyRequestSchema } from "@triolingo/shared/reply";
import type { Server } from "bun";
import { Hono } from "hono";
import { streamSSE } from "hono/streaming";
import { validator } from "hono/validator";
import type { AppDeps } from "./app";
import { acceptReply, storeRequestTurns, streamReply } from "./conversation/reply";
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
  const inFlightReplies = new Map<string, AbortController>();

  function takeOverReply(sessionId: string): AbortController {
    inFlightReplies.get(sessionId)?.abort();
    const controller = new AbortController();
    inFlightReplies.set(sessionId, controller);
    return controller;
  }

  function releaseReply(sessionId: string, controller: AbortController): void {
    if (inFlightReplies.get(sessionId) === controller) {
      inFlightReplies.delete(sessionId);
    }
  }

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
        const reply = acceptReply(deps, context.req.param("id"), context.req.valid("json"));
        if (reply === undefined) {
          return context.notFound();
        }
        const controller = takeOverReply(reply.sessionId);
        storeRequestTurns(deps.db, reply);
        context.env.timeout(context.req.raw, 0);
        return streamSSE(context, async (stream) => {
          stream.onAbort(() => controller.abort());
          try {
            await streamReply(stream, deps, { ...reply, signal: controller.signal });
          } finally {
            releaseReply(reply.sessionId, controller);
          }
        });
      },
    );
}
