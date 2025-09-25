import { expect, test } from "bun:test";
import { loadConfig } from "./config";

test("loadConfig defaults to missing keys, a data dir in Application Support and web port 5173", () => {
  expect(loadConfig({}, "/Users/test")).toEqual({
    anthropicApiKey: null,
    deepgramApiKey: null,
    dataDir: "/Users/test/Library/Application Support/Triolingo",
    port: 8787,
    webPort: 5173,
  });
});

test("loadConfig treats empty keys as missing", () => {
  const config = loadConfig({ ANTHROPIC_API_KEY: "", DEEPGRAM_API_KEY: "" }, "/Users/test");

  expect(config.anthropicApiKey).toBeNull();
  expect(config.deepgramApiKey).toBeNull();
});

test("loadConfig treats an empty web port as unset", () => {
  expect(loadConfig({ TRIOLINGO_WEB_PORT: "" }, "/Users/test").webPort).toBe(5173);
});

test("loadConfig reads keys, the data dir and the web port from the environment", () => {
  const env = {
    ANTHROPIC_API_KEY: "anthropic-test-key",
    DEEPGRAM_API_KEY: "deepgram-test-key",
    TRIOLINGO_DATA_DIR: "/tmp/triolingo",
    TRIOLINGO_WEB_PORT: "5180",
  };

  expect(loadConfig(env, "/Users/test")).toEqual({
    anthropicApiKey: "anthropic-test-key",
    deepgramApiKey: "deepgram-test-key",
    dataDir: "/tmp/triolingo",
    port: 8787,
    webPort: 5180,
  });
});

test("loadConfig rejects a relative data dir", () => {
  expect(() => loadConfig({ TRIOLINGO_DATA_DIR: "data" }, "/Users/test")).toThrow(
    "TRIOLINGO_DATA_DIR must be an absolute path",
  );
});

test("loadConfig rejects a web port that isn't a port number", () => {
  for (const value of ["abc", "0", "5180.5", "70000"]) {
    expect(() => loadConfig({ TRIOLINGO_WEB_PORT: value }, "/Users/test")).toThrow(
      "TRIOLINGO_WEB_PORT must be a port number",
    );
  }
});
