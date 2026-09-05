const headerSize = 44;
const fmtChunkSize = 16;
const pcmFormat = 1;
const channelCount = 1;
const bytesPerSample = 2;

export const recordingSampleRate = 16_000;

export function encodeWav(chunks: readonly Int16Array<ArrayBuffer>[], sampleRate: number): Blob {
  const dataSize = chunks.reduce((size, chunk) => size + chunk.byteLength, 0);
  const header = new DataView(new ArrayBuffer(headerSize));
  writeHeader(header, sampleRate, dataSize);
  return new Blob([header, ...chunks], { type: "audio/wav" });
}

export function wavSamples(bytes: Uint8Array): Int16Array {
  const body = bytes.subarray(headerSize);
  const data = body.byteOffset % Int16Array.BYTES_PER_ELEMENT === 0 ? body : body.slice();
  return new Int16Array(data.buffer, data.byteOffset, data.length / Int16Array.BYTES_PER_ELEMENT);
}

function writeHeader(view: DataView, sampleRate: number, dataSize: number) {
  writeAscii(view, 0, "RIFF");
  view.setUint32(4, headerSize - 8 + dataSize, true);
  writeAscii(view, 8, "WAVE");
  writeAscii(view, 12, "fmt ");
  view.setUint32(16, fmtChunkSize, true);
  view.setUint16(20, pcmFormat, true);
  view.setUint16(22, channelCount, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * channelCount * bytesPerSample, true);
  view.setUint16(32, channelCount * bytesPerSample, true);
  view.setUint16(34, bytesPerSample * 8, true);
  writeAscii(view, 36, "data");
  view.setUint32(40, dataSize, true);
}

function writeAscii(view: DataView, offset: number, text: string) {
  for (let index = 0; index < text.length; index += 1) {
    view.setUint8(offset + index, text.charCodeAt(index));
  }
}
