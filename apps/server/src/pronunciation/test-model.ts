import { mkdir, truncate, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { modelPath, phonemeModel } from "./model";

export async function writeSparseModel(dataDir: string, size = phonemeModel.size): Promise<void> {
  const path = modelPath(dataDir);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, "");
  await truncate(path, size);
}
