import { afterEach, beforeEach, describe, expect, mock, spyOn, test } from "bun:test";
import { temporaryDataDir } from "../test-app";
import { createModelDownloader } from "./download";
import { type ModelPin, hasModel, modelPath } from "./model";

const body = Uint8Array.from({ length: 4000 }, (_, index) => index % 251);
const pin: ModelPin = {
  url: "https://models.example/model.onnx",
  size: body.length,
  sha256: new Bun.CryptoHasher("sha256").update(body).digest("hex"),
};

beforeEach(() => {
  spyOn(console, "log").mockImplementation(() => undefined);
  spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  mock.restore();
});

function serving() {
  return mock((_url: string) => Promise.resolve(new Response(body)));
}

function heldAfterFirstChunk() {
  const firstChunkSaved = Promise.withResolvers<void>();
  const rest = Promise.withResolvers<void>();
  let pulls = 0;
  const stream = new ReadableStream<Uint8Array>(
    {
      async pull(controller) {
        pulls += 1;
        if (pulls === 1) {
          controller.enqueue(body.slice(0, 1000));
          return;
        }
        firstChunkSaved.resolve();
        await rest.promise;
        controller.enqueue(body.slice(1000));
        controller.close();
      },
    },
    { highWaterMark: 0 },
  );
  return {
    download: () => Promise.resolve(new Response(stream)),
    firstChunkSaved: firstChunkSaved.promise,
    release: () => rest.resolve(),
  };
}

describe("createModelDownloader", () => {
  test("downloads a missing model in the background and says how far it got", async () => {
    await using dataDir = await temporaryDataDir();
    const { download, firstChunkSaved, release } = heldAfterFirstChunk();
    const downloader = createModelDownloader(dataDir.path, download, pin);

    const done = downloader.start();
    expect(downloader.state()).toEqual({ status: "downloading", percent: 0 });
    await firstChunkSaved;
    expect(downloader.state()).toEqual({ status: "downloading", percent: 25 });
    release();
    await done;

    expect(downloader.state()).toBeNull();
    expect(hasModel(dataDir.path, pin)).toBe(true);
    expect(await Bun.file(modelPath(dataDir.path)).bytes()).toEqual(body);
  });

  test("leaves an installed model alone", async () => {
    await using dataDir = await temporaryDataDir();
    await Bun.write(modelPath(dataDir.path), body);
    const download = serving();
    const downloader = createModelDownloader(dataDir.path, download, pin);

    await downloader.start();

    expect(download).not.toHaveBeenCalled();
    expect(downloader.state()).toBeNull();
  });

  test("runs one download at a time", async () => {
    await using dataDir = await temporaryDataDir();
    const download = serving();
    const downloader = createModelDownloader(dataDir.path, download, pin);

    await Promise.all([downloader.start(), downloader.start()]);

    expect(download).toHaveBeenCalledTimes(1);
  });

  test("keeps why a download failed, and the next start tries again", async () => {
    await using dataDir = await temporaryDataDir();
    const download = mock((_url: string) =>
      Promise.resolve(new Response("Not found", { status: 404 })),
    );
    const downloader = createModelDownloader(dataDir.path, download, pin);
    const reason = "Model download failed with HTTP status 404";

    await downloader.start();
    expect(downloader.state()).toEqual({ status: "failed", message: reason });
    expect(console.error).toHaveBeenCalledWith(
      `The pronunciation model didn't download: ${reason}`,
    );

    download.mockImplementation(() => Promise.resolve(new Response(body)));
    await downloader.start();

    expect(downloader.state()).toBeNull();
    expect(hasModel(dataDir.path, pin)).toBe(true);
  });
});
