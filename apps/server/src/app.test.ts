import { afterEach, describe, expect, mock, spyOn, test } from "bun:test";
import type { ModelDownload } from "@triolingo/shared/health";
import type { ConversationModel } from "./conversation/model";
import { writeSparseModel } from "./pronunciation/test-model";
import { expectError, get, idleDownloader, temporaryDataDir, testApp } from "./test-app";

const partner: ConversationModel = {
  async *reply() {
    yield "Hi!";
  },
};

afterEach(() => {
  mock.restore();
});

describe("GET /api/health", () => {
  test("reports which keys are set, without their values, and which models can reply", async () => {
    const app = testApp({ conversations: { "gpt-6-astra": partner } });

    const response = await get(app, "/api/health");

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      status: "ok",
      keys: { anthropic: true, openai: false, deepgram: false },
      models: { "gpt-6-astra": true, "claude-sonnet-5-5": false },
      pronunciationModel: false,
      pronunciationModelDownload: null,
    });
  });

  test("reports an installed pronunciation model", async () => {
    await using dataDir = await temporaryDataDir();
    await writeSparseModel(dataDir.path);

    const response = await get(testApp({ dataDir: dataDir.path }), "/api/health");

    expect(await response.json()).toMatchObject({ pronunciationModel: true });
  });

  test("reports how far the model download has got", async () => {
    const downloading: ModelDownload = { status: "downloading", percent: 40 };
    const app = testApp({ modelDownloader: { ...idleDownloader, state: () => downloading } });

    const response = await get(app, "/api/health");

    expect(await response.json()).toMatchObject({
      pronunciationModel: false,
      pronunciationModelDownload: downloading,
    });
  });
});

test("rejects a foreign host", async () => {
  const response = await testApp().request("/api/health", {
    headers: { Host: "attacker.example:8787" },
  });

  await expectError(response, 403, "Forbidden");
});

describe("error handling", () => {
  test("an unknown API path is a JSON 404", async () => {
    await expectError(await get(testApp(), "/api/missing"), 404, "Not found");
  });

  test("an unexpected error is a JSON 500 and gets logged", async () => {
    const logged = spyOn(console, "error").mockImplementation(() => undefined);
    const failure = new Error("boom");
    const app = testApp();
    app.get("/api/broken", () => {
      throw failure;
    });

    await expectError(await get(app, "/api/broken"), 500, "Something went wrong");
    expect(logged).toHaveBeenCalledWith(failure);
  });
});
