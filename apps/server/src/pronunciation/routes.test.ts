import { describe, expect, mock, test } from "bun:test";
import {
  expectError,
  get,
  idleDownloader,
  localHeaders,
  temporaryDataDir,
  testApp,
} from "../test-app";
import { phonemeModel } from "./model";
import { writeSparseModel } from "./test-model";

describe("GET /api/pronunciation/model", () => {
  test.each([
    ["missing", () => undefined],
    ["a file of another size", (dir: string) => writeSparseModel(dir, phonemeModel.size - 1)],
  ])("404 with the setup command when the model is %s", async (_, install) => {
    await using dataDir = await temporaryDataDir();
    await install(dataDir.path);

    const response = await get(testApp({ dataDir: dataDir.path }), "/api/pronunciation/model");

    await expectError(
      response,
      404,
      "The pronunciation model isn't installed. Run bun run setup:model first.",
    );
  });

  test("sends the installed model with its size", async () => {
    await using dataDir = await temporaryDataDir();
    await writeSparseModel(dataDir.path);
    using server = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      fetch: testApp({ dataDir: dataDir.path }).fetch,
    });

    const response = await fetch(new URL("/api/pronunciation/model", server.url), {
      headers: localHeaders,
    });
    await response.body?.cancel();

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/octet-stream");
    expect(response.headers.get("content-length")).toBe(String(phonemeModel.size));
  });
});

describe("POST /api/pronunciation/model", () => {
  test("starts the download and answers without waiting for it", async () => {
    const start = mock(() => new Promise<void>(() => undefined));
    const app = testApp({ modelDownloader: { ...idleDownloader, start } });

    const response = await app.request("/api/pronunciation/model", {
      method: "POST",
      headers: localHeaders,
    });

    expect(response.status).toBe(202);
    expect(start).toHaveBeenCalledTimes(1);
  });
});
