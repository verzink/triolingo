import type { AnalysisState } from "@triolingo/shared/analysis";
import { pronunciationOutcomeSchema } from "@triolingo/shared/pronunciation";
import { interruptRequestSchema, replyRequestSchema } from "@triolingo/shared/reply";
import type { Server } from "bun";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { streamSSE } from "hono/streaming";
import { validator } from "hono/validator";
import { findAnalysis, retryAnalysis } from "./analysis/queue";
import { findReport } from "./analysis/report";
import type { AppDeps } from "./app";
import { createReplies } from "./conversation/reply";
import { saveOutcome } from "./pronunciation/checks";
import { isRecordingWav, readSnippet, snippetQuerySchema } from "./recording";
import {
  createSession,
  deleteSession,
  endSession,
  findSession,
  listSessions,
  sessionExists,
  sessionsQuerySchema,
} from "./sessions";
import { validate } from "./validate";

type BunServerEnv = { Bindings: Pick<Server<unknown>, "timeout"> };

export function sessionRoutes(deps: AppDeps) {
  const replies = createReplies(deps);

  return new Hono<BunServerEnv>()
    .post("/", (context) => {
      const session = createSession(deps.db);
      replies.preparePrompt(session.id);
      return context.json(session, 201);
    })
    .get(
      "/",
      validator("query", (query) => validate(sessionsQuerySchema, query)),
      (context) => context.json(listSessions(deps.db, context.req.valid("query"))),
    )
    .get("/:id", (context) => {
      const session = findSession(deps.db, context.req.param("id"));
      return session === undefined ? context.notFound() : context.json(session);
    })
    .delete("/:id", (context) => {
      const id = context.req.param("id");
      replies.stop(id);
      return deleteSession(deps.db, deps.config.dataDir, id)
        ? context.body(null, 204)
        : context.notFound();
    })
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
    )
    .post("/:id/end", async (context) => {
      const recording = new Uint8Array(await context.req.arrayBuffer());
      if (!isRecordingWav(recording)) {
        throw new HTTPException(400, {
          message: "The recording must be a 16 kHz mono 16-bit PCM WAV",
        });
      }
      const id = context.req.param("id");
      replies.stop(id);
      const ended = endSession(deps.db, deps.config.dataDir, id, recording);
      if (ended === undefined) {
        return context.notFound();
      }
      if (ended.kept) {
        void deps.analysisQueue.wake();
      }
      return context.json(ended);
    })
    .get("/:id/analysis", (context) => {
      const analysis = findAnalysis(deps.db, context.req.param("id"));
      return analysis === undefined ? context.notFound() : context.json(analysis);
    })
    .get("/:id/report", (context) => {
      const report = findReport(deps.db, context.req.param("id"));
      return report === undefined ? context.notFound() : context.json(report);
    })
    .get(
      "/:id/audio",
      validator("query", (query) => validate(snippetQuerySchema, query)),
      async (context) => {
        const id = context.req.param("id");
        if (!sessionExists(deps.db, id)) {
          return context.notFound();
        }
        const snippet = await readSnippet(deps.config.dataDir, id, context.req.valid("query"));
        return snippet === undefined ? context.notFound() : new Response(snippet);
      },
    )
    .post("/:id/analysis/retry", (context) => {
      const id = context.req.param("id");
      const analysis = findAnalysis(deps.db, id);
      if (analysis === undefined) {
        return context.notFound();
      }
      if (analysis.status !== "failed") {
        throw new HTTPException(409, { message: "Only a failed analysis can be retried" });
      }
      retryAnalysis(deps.db, id);
      void deps.analysisQueue.wake();
      return context.json({ status: "queued" } satisfies AnalysisState, 202);
    })
    .put(
      "/:id/pronunciation",
      validator("json", (body) => validate(pronunciationOutcomeSchema, body)),
      (context) => {
        const saved = saveOutcome(deps.db, context.req.param("id"), context.req.valid("json"));
        if (saved === "missing") {
          return context.notFound();
        }
        if (saved === "notPending") {
          throw new HTTPException(409, {
            message: "This conversation isn't waiting for a pronunciation check",
          });
        }
        return context.body(null, 204);
      },
    );
}
