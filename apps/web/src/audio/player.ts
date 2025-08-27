import { analyserLoudness } from "./level";
import { fromPcm16 } from "./pcm";

export const playbackSampleRate = 24000;
const startLead = 0.02;

export type Player = {
  level: () => number;
  enqueue(chunk: Int16Array): void;
  clear(): void;
  progress(): { playedMs: number; totalMs: number };
  close(): Promise<void>;
};

type ScheduledChunk = { source: AudioBufferSourceNode; start: number; end: number };

export function createPlayer({
  onPlaying,
  onIdle,
}: {
  onPlaying: () => void;
  onIdle: () => void;
}): Player {
  const context = new AudioContext({ sampleRate: playbackSampleRate });
  const analyser = new AnalyserNode(context);
  analyser.connect(context.destination);
  let scheduled: ScheduledChunk[] = [];

  function enqueue(chunk: Int16Array) {
    const buffer = new AudioBuffer({ length: chunk.length, sampleRate: playbackSampleRate });
    buffer.copyToChannel(fromPcm16(chunk), 0);
    const source = new AudioBufferSourceNode(context, { buffer });
    const start = Math.max(scheduled.at(-1)?.end ?? 0, context.currentTime + startLead);
    source.connect(analyser);
    source.addEventListener("ended", () => {
      if (scheduled.at(-1)?.source === source) {
        scheduled = [];
        onIdle();
      }
    });
    source.start(start);
    scheduled.push({ source, start, end: start + buffer.duration });
    if (scheduled.length === 1) {
      onPlaying();
    }
  }

  function clear() {
    for (const { source } of scheduled) {
      source.stop();
    }
    scheduled = [];
  }

  function progress() {
    const now = context.currentTime;
    let played = 0;
    let total = 0;
    for (const { start, end } of scheduled) {
      played += Math.max(0, Math.min(now, end) - start);
      total += end - start;
    }
    return { playedMs: Math.round(played * 1000), totalMs: Math.round(total * 1000) };
  }

  async function close() {
    clear();
    await context.close();
  }

  return { level: analyserLoudness(analyser), enqueue, clear, progress, close };
}
