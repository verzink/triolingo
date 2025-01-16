import { app } from "./app";

const server = Bun.serve({
  hostname: "127.0.0.1",
  port: Bun.env.PORT ?? 8787,
  fetch: app.fetch,
});

console.log(`Server listening on ${server.url.href}`);
