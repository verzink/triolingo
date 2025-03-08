import { mkdir } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { openDatabase } from "./db/client";

const config = loadConfig(Bun.env, homedir());
await mkdir(config.dataDir, { recursive: true });
const db = openDatabase(join(config.dataDir, "triolingo.db"));

const server = Bun.serve({
  hostname: "127.0.0.1",
  port: config.port,
  fetch: createApp({ config, db }).fetch,
});

console.log(`Server listening on ${server.url.href}`);
