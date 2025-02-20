import { createMiddleware } from "hono/factory";
import { HTTPException } from "hono/http-exception";

const viteDevPort = 5173;

function localHosts(port: number): Set<string> {
  return new Set(
    ["localhost", "127.0.0.1"].flatMap((hostname) => [
      `${hostname}:${port}`,
      `${hostname}:${viteDevPort}`,
    ]),
  );
}

export function localOnly(port: number) {
  const hosts = localHosts(port);
  const origins = new Set([...hosts].map((host) => `http://${host}`));

  return createMiddleware(async (context, next) => {
    const host = context.req.header("host") ?? "";
    const origin = context.req.header("origin");
    if (!hosts.has(host) || (origin !== undefined && !origins.has(origin))) {
      const res = Response.json({ error: "Forbidden" }, { status: 403 });
      throw new HTTPException(403, { res });
    }
    await next();
  });
}
