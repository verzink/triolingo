import { createMiddleware } from "hono/factory";

function localHosts(port: number, webPort: number): Set<string> {
  return new Set(
    ["localhost", "127.0.0.1"].flatMap((hostname) => [
      `${hostname}:${port}`,
      `${hostname}:${webPort}`,
    ]),
  );
}

export function localOnly(port: number, webPort: number) {
  const hosts = localHosts(port, webPort);
  const origins = new Set([...hosts].map((host) => `http://${host}`));

  return createMiddleware(async (context, next) => {
    const origin = context.req.header("origin");
    // Host blocks DNS rebinding and Origin blocks scripts on other sites. A link from another
    // site can still open the page, but can't frame it or call the API.
    const allowed =
      hosts.has(context.req.header("host") ?? "") &&
      (origin === undefined || origins.has(origin)) &&
      (context.req.header("sec-fetch-site") !== "cross-site" ||
        context.req.header("sec-fetch-dest") === "document");
    if (!allowed) {
      return context.json({ error: "Forbidden" }, 403);
    }
    return next();
  });
}
