import { toPcm16 } from "./pcm";

const chunkLength = 1280;

class CaptureProcessor extends AudioWorkletProcessor {
  readonly #chunk = new Float32Array(chunkLength);
  #filled = 0;

  process([input]: Float32Array[][]): boolean {
    for (const sample of input?.[0] ?? []) {
      this.#chunk[this.#filled] = sample;
      this.#filled += 1;
      if (this.#filled === chunkLength) {
        const pcm = toPcm16(this.#chunk);
        this.port.postMessage(pcm, [pcm.buffer]);
        this.#filled = 0;
      }
    }
    return true;
  }
}

registerProcessor("capture", CaptureProcessor);
