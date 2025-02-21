import { mkdir } from "node:fs/promises";
import { homedir } from "node:os";
import { createApp } from "./app";
import { loadConfig } from "./config";

const config = loadConfig(Bun.env, homedir());
await mkdir(config.dataDir, { recursive: true });

const server = Bun.serve({
  hostname: "127.0.0.1",
  port: config.port,
  fetch: createApp({ config }).fetch,
});

console.log(`Server listening on ${server.url.href}`);
