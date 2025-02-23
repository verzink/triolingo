import { expect, test } from "bun:test";
import { loadConfig } from "./config";

test("loadConfig defaults to missing keys and a data dir in Application Support", () => {
  expect(loadConfig({}, "/Users/test")).toEqual({
    anthropicApiKey: null,
    deepgramApiKey: null,
    dataDir: "/Users/test/Library/Application Support/Triolingo",
    port: 8787,
  });
});

test("loadConfig treats empty keys as missing", () => {
  const config = loadConfig({ ANTHROPIC_API_KEY: "", DEEPGRAM_API_KEY: "" }, "/Users/test");

  expect(config.anthropicApiKey).toBeNull();
  expect(config.deepgramApiKey).toBeNull();
});

test("loadConfig reads keys and the data dir override from the environment", () => {
  const env = {
    ANTHROPIC_API_KEY: "anthropic-test-key",
    DEEPGRAM_API_KEY: "deepgram-test-key",
    TRIOLINGO_DATA_DIR: "/tmp/triolingo",
  };

  expect(loadConfig(env, "/Users/test")).toEqual({
    anthropicApiKey: "anthropic-test-key",
    deepgramApiKey: "deepgram-test-key",
    dataDir: "/tmp/triolingo",
    port: 8787,
  });
});

test("loadConfig rejects a relative data dir", () => {
  expect(() => loadConfig({ TRIOLINGO_DATA_DIR: "data" }, "/Users/test")).toThrow(
    "TRIOLINGO_DATA_DIR must be an absolute path",
  );
});
