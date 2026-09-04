import { expect, mock, test } from "bun:test";
import { existsSync } from "node:fs";
import { ReadableStream } from "node:stream/web";
import { temporaryDataDir } from "../test-app";
import { type ModelPin, hasModel, installModel, modelPath, phonemeModel } from "./model";
import { writeSparseModel } from "./test-model";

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
const noDownload = () => Promise.reject(new Error("Nothing should be downloaded"));
const ignoreProgress = () => undefined;

function leftovers(path: string): string[] {
  return [path, `${path}.part`].filter((file) => existsSync(file));
}

test("modelPath puts the model in the models folder of the data dir", () => {
  expect(modelPath("/data")).toBe("/data/models/wav2vec2-espeak-fp16.onnx");
});

test("installModel downloads the pinned file into place, reporting the bytes after each chunk", async () => {
  await using dataDir = await temporaryDataDir();
  const path = modelPath(dataDir.path);
  const download = serving(body);
  const progress: number[] = [];

  expect(await installModel(path, pin, download, (bytes) => progress.push(bytes))).toBe(
    "installed",
  );
  expect(download).toHaveBeenCalledWith(pin.url);
  expect(await Bun.file(path).bytes()).toEqual(body);
  expect(leftovers(path)).toEqual([path]);
  expect(progress).toEqual([1024, 2048, 3072, 4096, 5000]);
});

test("installModel starts over when an interrupted download left a longer .part behind", async () => {
  await using dataDir = await temporaryDataDir();
  const path = modelPath(dataDir.path);
  await Bun.write(`${path}.part`, new Uint8Array(2 * body.length).fill(7));

  expect(await installModel(path, pin, serving(body), ignoreProgress)).toBe("installed");
  expect(await Bun.file(path).bytes()).toEqual(body);
});

test.each([
  ["a body with a wrong checksum", new Uint8Array(body.length), pin],
  ["a body one byte short of the pinned size", body, { ...pin, size: body.length + 1 }],
])("installModel rejects %s and leaves no file behind", async (_, served, pinned) => {
  await using dataDir = await temporaryDataDir();
  const path = modelPath(dataDir.path);

  expect(installModel(path, pinned, serving(served), ignoreProgress)).rejects.toThrow(
    "The download doesn't match the pinned model",
  );

  expect(leftovers(path)).toEqual([]);
});

test("installModel rejects a failed response with its status", async () => {
  await using dataDir = await temporaryDataDir();
  const path = modelPath(dataDir.path);

  expect(installModel(path, pin, notFound, ignoreProgress)).rejects.toThrow("HTTP status 404");

  expect(leftovers(path)).toEqual([]);
});

test("installModel leaves no file behind when the download breaks off", async () => {
  await using dataDir = await temporaryDataDir();
  const path = modelPath(dataDir.path);

  expect(installModel(path, pin, cutOff, ignoreProgress)).rejects.toThrow("Connection reset");

  expect(leftovers(path)).toEqual([]);
});

test("installModel keeps a file that already matches the pin without downloading", async () => {
  await using dataDir = await temporaryDataDir();
  const path = modelPath(dataDir.path);
  await Bun.write(path, body);

  expect(await installModel(path, pin, noDownload, ignoreProgress)).toBe("kept");
  expect(await Bun.file(path).bytes()).toEqual(body);
});

test("installModel replaces a file of the pinned size that doesn't match the checksum", async () => {
  await using dataDir = await temporaryDataDir();
  const path = modelPath(dataDir.path);
  await Bun.write(path, new Uint8Array(body.length));

  expect(await installModel(path, pin, serving(body), ignoreProgress)).toBe("installed");
  expect(await Bun.file(path).bytes()).toEqual(body);
});

test("hasModel is true only for a file of the pinned size", async () => {
  await using dataDir = await temporaryDataDir();
  const missing = hasModel(dataDir.path);
  await writeSparseModel(dataDir.path, phonemeModel.size - 1);
  const shorter = hasModel(dataDir.path);
  await writeSparseModel(dataDir.path);

  expect(missing).toBe(false);
  expect(shorter).toBe(false);
  expect(hasModel(dataDir.path)).toBe(true);
});
