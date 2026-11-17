import { describe, expect, test } from "bun:test";
import { loadConfig } from "./config";

const home = "/Users/test";

describe("loadConfig", () => {
  test("defaults", () => {
    expect(loadConfig({}, home)).toEqual({
      anthropicApiKey: null,
      openaiApiKey: null,
      deepgramApiKey: null,
      dataDir: "/Users/test/Library/Application Support/Triolingo",
      port: 8787,
      webPort: 5173,
    });
  });

  test("reads the environment", () => {
    const env = {
      ANTHROPIC_API_KEY: "anthropic-test-key",
      OPENAI_API_KEY: "openai-test-key",
      DEEPGRAM_API_KEY: "deepgram-test-key",
      TRIOLINGO_DATA_DIR: "/tmp/triolingo",
      TRIOLINGO_WEB_PORT: "5180",
    };

    expect(loadConfig(env, home)).toEqual({
      anthropicApiKey: "anthropic-test-key",
      openaiApiKey: "openai-test-key",
      deepgramApiKey: "deepgram-test-key",
      dataDir: "/tmp/triolingo",
      port: 8787,
      webPort: 5180,
    });
  });

  test("empty keys count as missing", () => {
    const env = { ANTHROPIC_API_KEY: "", OPENAI_API_KEY: "", DEEPGRAM_API_KEY: "" };

    expect(loadConfig(env, home)).toMatchObject({
      anthropicApiKey: null,
      openaiApiKey: null,
      deepgramApiKey: null,
    });
  });

  test("an empty web port falls back to 5173", () => {
    expect(loadConfig({ TRIOLINGO_WEB_PORT: "" }, home).webPort).toBe(5173);
  });

  test("rejects a relative data dir", () => {
    expect(() => loadConfig({ TRIOLINGO_DATA_DIR: "data" }, home)).toThrow(
      "TRIOLINGO_DATA_DIR must be an absolute path",
    );
  });

  test.each(["abc", "0", "5180.5", "70000"])("rejects web port %s", (port) => {
    expect(() => loadConfig({ TRIOLINGO_WEB_PORT: port }, home)).toThrow(
      "TRIOLINGO_WEB_PORT must be a port number",
    );
  });
});
