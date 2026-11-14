import { describe, expect, mock, test } from "bun:test";
import { existsSync } from "node:fs";
import { ReadableStream } from "node:stream/web";
import { temporaryDataDir } from "../test-app";
import { type ModelPin, installModel, modelPath } from "./model";

const chunkSize = 1024;
const body = Uint8Array.from({ length: 5000 }, (_, index) => index % 251);
const pin: ModelPin = {
  url: "https://models.example/model.onnx",
  size: body.length,
  sha256: new Bun.CryptoHasher("sha256").update(body).digest("hex"),
};

function* chunks(bytes: Uint8Array) {
  for (let start = 0; start < bytes.length; start += chunkSize) {
    yield bytes.subarray(start, start + chunkSize);
  }
}

function* resetAfterFirstChunk() {
  yield body.subarray(0, chunkSize);
  throw new Error("Connection reset");
}

function serving(bytes: Uint8Array) {
  return mock((_url: string) => Promise.resolve(new Response(ReadableStream.from(chunks(bytes)))));
}

const notFound = () => Promise.resolve(new Response("Not found", { status: 404 }));
const cutOff = () => Promise.resolve(new Response(ReadableStream.from(resetAfterFirstChunk())));
const noDownload = () => Promise.reject(new Error("unexpected download"));
const ignoreProgress = () => undefined;

function leftovers(path: string): string[] {
  return [path, `${path}.part`].filter((file) => existsSync(file));
}

test("modelPath is <dir>/models/wav2vec2-espeak-fp16.onnx", () => {
  expect(modelPath("/data")).toBe("/data/models/wav2vec2-espeak-fp16.onnx");
});

describe("installModel", () => {
  test("downloads the pinned file into place", async () => {
    await using dataDir = await temporaryDataDir();
    const path = modelPath(dataDir.path);
    const download = serving(body);

    expect(await installModel(path, pin, download, ignoreProgress)).toBe("installed");

    expect(download).toHaveBeenCalledWith(pin.url);
    expect(await Bun.file(path).bytes()).toEqual(body);
    expect(leftovers(path)).toEqual([path]);
  });

  test("reports the bytes after each chunk", async () => {
    await using dataDir = await temporaryDataDir();
    const progress: number[] = [];

    await installModel(modelPath(dataDir.path), pin, serving(body), (bytes) =>
      progress.push(bytes),
    );

    expect(progress).toEqual([1024, 2048, 3072, 4096, 5000]);
  });

  test("starts over after an interrupted download left a longer .part", async () => {
    await using dataDir = await temporaryDataDir();
    const path = modelPath(dataDir.path);
    await Bun.write(`${path}.part`, new Uint8Array(2 * body.length).fill(7));

    expect(await installModel(path, pin, serving(body), ignoreProgress)).toBe("installed");
    expect(await Bun.file(path).bytes()).toEqual(body);
  });

  test("keeps a matching file without downloading", async () => {
    await using dataDir = await temporaryDataDir();
    const path = modelPath(dataDir.path);
    await Bun.write(path, body);

    expect(await installModel(path, pin, noDownload, ignoreProgress)).toBe("kept");
    expect(await Bun.file(path).bytes()).toEqual(body);
  });

  test("replaces a file of the pinned size with the wrong checksum", async () => {
    await using dataDir = await temporaryDataDir();
    const path = modelPath(dataDir.path);
    await Bun.write(path, new Uint8Array(body.length));

    expect(await installModel(path, pin, serving(body), ignoreProgress)).toBe("installed");
    expect(await Bun.file(path).bytes()).toEqual(body);
  });

  test.each([
    ["a body with a wrong checksum", serving(new Uint8Array(body.length)), pin, "doesn't match"],
    ["a body one byte short", serving(body), { ...pin, size: body.length + 1 }, "doesn't match"],
    ["a failed response", notFound, pin, "HTTP status 404"],
    ["a download that breaks off", cutOff, pin, "Connection reset"],
  ])("%s rejects and leaves no file behind", async (_, download, pinned, message) => {
    await using dataDir = await temporaryDataDir();
    const path = modelPath(dataDir.path);

    expect(installModel(path, pinned, download, ignoreProgress)).rejects.toThrow(message);

    expect(leftovers(path)).toEqual([]);
  });
});
