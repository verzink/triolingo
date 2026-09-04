import { homedir } from "node:os";
import { loadConfig } from "../config";
import { installModel, modelPath, phonemeModel } from "./model";

const progressStep = 10;
const bytesPerMegabyte = 1_000_000;

const config = loadConfig(Bun.env, homedir());
const path = modelPath(config.dataDir);
let shownPercent = 0;

function megabytes(bytes: number): number {
  return Math.round(bytes / bytesPerMegabyte);
}

function showProgress(bytes: number): void {
  const percent = Math.floor((bytes / phonemeModel.size) * 100);
  const reached = percent - (percent % progressStep);
  if (reached > shownPercent) {
    shownPercent = reached;
    console.log(
      `Downloading the pronunciation model: ${reached}% (${megabytes(bytes)} of ${megabytes(phonemeModel.size)} MB)`,
    );
  }
}

try {
  const outcome = await installModel(path, phonemeModel, fetch, showProgress);
  console.log(
    outcome === "kept"
      ? `The pronunciation model is already installed: ${path}`
      : `The pronunciation model is ready: ${path}`,
  );
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
