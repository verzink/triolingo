import { statSync } from "node:fs";
import { mkdir, open, rename, rm } from "node:fs/promises";
import { dirname, join } from "node:path";

export type ModelPin = { url: string; size: number; sha256: string };

export const phonemeModel: ModelPin = {
  url: "https://huggingface.co/onnx-community/wav2vec2-lv-60-espeak-cv-ft-ONNX/resolve/c69750f5043e5e1f8a71ab95dd3b98338c280c92/onnx/model_fp16.onnx",
  size: 632_331_247,
  sha256: "7ff53b55abe98dc26da93f445e39d33b95491d4f0292e1fef5bcbfa40aa22932",
};

export function modelPath(dataDir: string): string {
  return join(dataDir, "models", "wav2vec2-espeak-fp16.onnx");
}

function hasSize(path: string, size: number): boolean {
  return statSync(path, { throwIfNoEntry: false })?.size === size;
}

export function hasModel(dataDir: string, pin: ModelPin = phonemeModel): boolean {
  return hasSize(modelPath(dataDir), pin.size);
}

async function fileSha256(path: string): Promise<string> {
  const hasher = new Bun.CryptoHasher("sha256");
  for await (const chunk of Bun.file(path).stream()) {
    hasher.update(chunk);
  }
  return hasher.digest("hex");
}

async function saveBody(
  body: AsyncIterable<Uint8Array> | Iterable<Uint8Array>,
  partPath: string,
  onProgress: (bytes: number) => void,
): Promise<{ size: number; sha256: string }> {
  const hasher = new Bun.CryptoHasher("sha256");
  let size = 0;
  await using file = await open(partPath, "w");
  for await (const chunk of body) {
    await file.write(chunk);
    hasher.update(chunk);
    size += chunk.byteLength;
    onProgress(size);
  }
  return { size, sha256: hasher.digest("hex") };
}

export async function installModel(
  path: string,
  pin: ModelPin,
  download: (url: string) => Promise<Response>,
  onProgress: (bytes: number) => void,
): Promise<"kept" | "installed"> {
  if (hasSize(path, pin.size) && (await fileSha256(path)) === pin.sha256) {
    return "kept";
  }
  const response = await download(pin.url);
  if (!response.ok) {
    throw new Error(`Model download failed with HTTP status ${response.status}`);
  }
  const partPath = `${path}.part`;
  await mkdir(dirname(path), { recursive: true });
  try {
    const saved = await saveBody(response.body ?? [], partPath, onProgress);
    if (saved.size !== pin.size || saved.sha256 !== pin.sha256) {
      throw new Error("Download doesn't match the pinned model");
    }
    await rename(partPath, path);
  } finally {
    await rm(partPath, { force: true });
  }
  return "installed";
}
