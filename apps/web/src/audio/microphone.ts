import { recordingSampleRate } from "@triolingo/shared/wav";
import captureWorkletUrl from "./capture-worklet?worker&url";
import { analyserLoudness } from "./level";

export type Microphone = {
  level: () => number;
  stop(): Promise<void>;
};

type ChunkListener = (chunk: Int16Array<ArrayBuffer>) => void;

export async function openMicrophone({
  deviceId,
  onChunk,
  onEnded,
}: {
  deviceId: string | null;
  onChunk: ChunkListener;
  onEnded: () => void;
}): Promise<Microphone> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      ...(deviceId === null ? {} : { deviceId: { exact: deviceId } }),
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
      channelCount: 1,
    },
  });
  for (const track of stream.getTracks()) {
    track.addEventListener("ended", onEnded);
  }
  const context = new AudioContext({ sampleRate: recordingSampleRate });
  const stop = async () => {
    for (const track of stream.getTracks()) {
      track.stop();
    }
    await context.close();
  };

  try {
    return { level: analyserLoudness(await connectCapture(context, stream, onChunk)), stop };
  } catch (error) {
    await stop();
    throw error;
  }
}

async function connectCapture(
  context: AudioContext,
  stream: MediaStream,
  onChunk: ChunkListener,
): Promise<AnalyserNode> {
  await context.audioWorklet.addModule(captureWorkletUrl);
  const source = new MediaStreamAudioSourceNode(context, { mediaStream: stream });
  const analyser = new AnalyserNode(context);
  const capture = new AudioWorkletNode(context, "capture", {
    channelCount: 1,
    channelCountMode: "explicit",
  });
  const mutedSink = new GainNode(context, { gain: 0 });
  capture.port.addEventListener("message", ({ data }: MessageEvent<Int16Array<ArrayBuffer>>) =>
    onChunk(data),
  );
  capture.port.start();
  source.connect(analyser);
  source.connect(capture).connect(mutedSink).connect(context.destination);
  return analyser;
}
