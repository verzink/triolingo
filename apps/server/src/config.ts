import { isAbsolute, join } from "node:path";
import * as z from "zod";

const port = 8787;

const apiKeySchema = z
  .string()
  .optional()
  .transform((key) => key || null);

function isPort(value: number): boolean {
  return Number.isInteger(value) && value >= 1 && value <= 65535;
}

const configSchema = z.object({
  anthropicApiKey: apiKeySchema,
  openaiApiKey: apiKeySchema,
  deepgramApiKey: apiKeySchema,
  dataDir: z.string().refine(isAbsolute, "TRIOLINGO_DATA_DIR must be an absolute path"),
  port: z.literal(port),
  webPort: z.string().transform(Number).refine(isPort, "TRIOLINGO_WEB_PORT must be a port number"),
});

export type Config = z.infer<typeof configSchema>;

export function loadConfig(env: Record<string, string | undefined>, home: string): Config {
  return configSchema.parse({
    anthropicApiKey: env.ANTHROPIC_API_KEY,
    openaiApiKey: env.OPENAI_API_KEY,
    deepgramApiKey: env.DEEPGRAM_API_KEY,
    dataDir: env.TRIOLINGO_DATA_DIR || join(home, "Library", "Application Support", "Triolingo"),
    port,
    webPort: env.TRIOLINGO_WEB_PORT || "5173",
  });
}
