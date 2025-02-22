import { createMiddleware } from "hono/factory";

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
    const origin = context.req.header("origin");
    const allowed =
      hosts.has(context.req.header("host") ?? "") &&
      (origin === undefined || origins.has(origin)) &&
      context.req.header("sec-fetch-site") !== "cross-site";
    if (!allowed) {
      return context.json({ error: "Forbidden" }, 403);
    }
    return next();
  });
}
