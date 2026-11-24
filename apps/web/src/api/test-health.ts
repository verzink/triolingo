import type { Health } from "@triolingo/shared/health";

export const allAvailable: Health["models"] = {
  "gpt-6-astra": true,
  "claude-sonnet-5-5": true,
};

export function testHealth(patch: Partial<Health> = {}): Health {
  return {
    status: "ok",
    keys: { anthropic: true, openai: true, deepgram: true },
    models: allAvailable,
    pronunciationModel: true,
    pronunciationModelDownload: null,
    ...patch,
  };
}
