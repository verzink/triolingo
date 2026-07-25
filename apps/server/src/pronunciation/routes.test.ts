import { expect, test } from "bun:test";
import { localHeaders, temporaryDataDir, testApp } from "../test-app";
import { phonemeModel } from "./model";
import { writeSparseModel } from "./test-model";

const notInstalled = {
  error: "The pronunciation model isn't installed. Run bun run setup:model first.",
};

function getModel(dataDir: string) {
  return testApp({ dataDir }).request("/api/pronunciation/model", { headers: localHeaders });
}

test("GET /api/pronunciation/model responds 404 with the setup command while the model is missing", async () => {
  await using dataDir = await temporaryDataDir();

  const response = await getModel(dataDir.path);

  expect(response.status).toBe(404);
  expect(await response.json()).toEqual(notInstalled);
});

test("GET /api/pronunciation/model responds 404 to a model file of another size", async () => {
  await using dataDir = await temporaryDataDir();
  await writeSparseModel(dataDir.path, phonemeModel.size - 1);

  const response = await getModel(dataDir.path);

  expect(response.status).toBe(404);
  expect(await response.json()).toEqual(notInstalled);
});

test("GET /api/pronunciation/model sends the installed model with its size", async () => {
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
