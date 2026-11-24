import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import type { AppDeps } from "../app";
import { pendingChecks } from "./checks";
import { hasModel, modelPath } from "./model";

export function pronunciationRoutes(deps: AppDeps) {
  const { dataDir } = deps.config;

  return new Hono()
    .get("/model", () => {
      if (!hasModel(dataDir)) {
        throw new HTTPException(404, {
          message: "The pronunciation model isn't installed. Run bun run setup:model first.",
        });
      }
      return new Response(Bun.file(modelPath(dataDir)), {
        headers: { "content-type": "application/octet-stream" },
      });
    })
    .post("/model", (context) => {
      void deps.modelDownloader.start();
      return context.body(null, 202);
    })
    .get("/pending", async (context) =>
      context.json(await pendingChecks(deps.db, dataDir, deps.loadPhonemizer)),
    );
}
