import { afterEach, describe, expect, mock, spyOn, test } from "bun:test";
import { writeSparseModel } from "./pronunciation/test-model";
import { expectError, get, temporaryDataDir, testApp } from "./test-app";

afterEach(() => {
  mock.restore();
});

describe("GET /api/health", () => {
  test("reports which keys are set, without their values", async () => {
    const response = await get(testApp(), "/api/health");

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      status: "ok",
      keys: { anthropic: true, deepgram: false },
      pronunciationModel: false,
    });
  });

  test("reports an installed pronunciation model", async () => {
    await using dataDir = await temporaryDataDir();
    await writeSparseModel(dataDir.path);

    const response = await get(testApp({ dataDir: dataDir.path }), "/api/health");

    expect(await response.json()).toMatchObject({ pronunciationModel: true });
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
