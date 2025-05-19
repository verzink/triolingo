const headerSize = 44;
const fmtChunkSize = 16;
const pcmFormat = 1;
const channelCount = 1;
const bytesPerSample = 2;

export function encodeWav(chunks: readonly Int16Array[], sampleRate: number): Blob {
  const dataSize = chunks.reduce((size, chunk) => size + chunk.length * bytesPerSample, 0);
  const view = new DataView(new ArrayBuffer(headerSize + dataSize));
  writeHeader(view, sampleRate, dataSize);
  let offset = headerSize;
  for (const chunk of chunks) {
    for (const sample of chunk) {
      view.setInt16(offset, sample, true);
      offset += bytesPerSample;
    }
  }
  return new Blob([view], { type: "audio/wav" });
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
