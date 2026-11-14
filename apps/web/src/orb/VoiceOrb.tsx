import { useRef, useState } from "react";
import type { AudioLevels } from "../audio/level";
import type { ConversationStatus } from "../conversation/machine";
import { useReducedMotion } from "../motion";
import { OrbFallback } from "./OrbFallback";
import { webglSupported } from "./renderer";
import { useOrbCanvas } from "./useOrbCanvas";

const labels: Record<ConversationStatus, string> = {
  idle: "Partner ready to talk",
  starting: "Getting ready to talk",
  listening: "Listening to you",
  holding: "Waiting while you think",
  thinking: "Thinking of a reply",
  speaking: "Partner speaking",
  saving: "Wrapping up the conversation",
  saveFailed: "Conversation couldn't be saved",
  ended: "Conversation over",
};

const silence = () => 0;

function voiceLevel(status: ConversationStatus, levels: AudioLevels): number {
  if (status === "speaking") {
    return levels.partner();
  }
  if (status === "listening" || status === "holding") {
    return levels.microphone();
  }
  return 0;
}

export function VoiceOrb({ status, levels }: { status: ConversationStatus; levels: AudioLevels }) {
  return (
    <div role="img" aria-label={labels[status]} className="relative aspect-9/5 w-full">
      <OrbArt status={status} zoom={0.88} pace={1} level={() => voiceLevel(status, levels)} />
    </div>
  );
}

export function CalmOrb() {
  return (
    <div aria-hidden="true" className="relative aspect-9/5 w-full">
      <OrbArt status="idle" zoom={0.9} pace={0.6} level={silence} />
    </div>
  );
}

type ArtProps = { status: ConversationStatus; zoom: number; pace: number; level: () => number };

function OrbArt({ status, zoom, pace, level }: ArtProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const still = useReducedMotion();
  const [failed, setFailed] = useState(!webglSupported);
  useOrbCanvas(canvas, { status, still, zoom, pace, level, onFail: () => setFailed(true) });

  if (failed) {
    return <OrbFallback className="absolute inset-0 size-full" />;
  }
  return (
    <>
      <canvas ref={canvas} className="absolute inset-0 size-full forced-colors:hidden" />
      <OrbFallback className="absolute inset-0 hidden size-full forced-colors:block" />
    </>
  );
}
