import type { ModelDownload } from "@triolingo/shared/health";
import { type ModelPin, hasModel, installModel, modelPath, phonemeModel } from "./model";

export type ModelDownloader = {
  state(): ModelDownload | null;
  start(): Promise<void>;
};

const bytesPerMegabyte = 1_000_000;

function percentOf(bytes: number, size: number): number {
  return Math.min(99, Math.floor((bytes / size) * 100));
}

export function createModelDownloader(
  dataDir: string,
  download: (url: string) => Promise<Response>,
  pin: ModelPin = phonemeModel,
): ModelDownloader {
  let state: ModelDownload | null = null;
  let running: Promise<void> | null = null;

  const run = async () => {
    console.log(
      `Downloading the pronunciation model (${Math.round(pin.size / bytesPerMegabyte)} MB) in the background`,
    );
    try {
      await installModel(modelPath(dataDir), pin, download, (bytes) => {
        state = { status: "downloading", percent: percentOf(bytes, pin.size) };
      });
      state = null;
      console.log("The pronunciation model is ready");
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      state = { status: "failed", message };
      console.error(`The pronunciation model didn't download: ${message}`);
    } finally {
      running = null;
    }
  };

  return {
    state: () => state,
    start() {
      if (running === null && !hasModel(dataDir, pin)) {
        state = { status: "downloading", percent: 0 };
        running = run();
      }
      return running ?? Promise.resolve();
    },
  };
}
