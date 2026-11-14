import type { ConversationStatus } from "../conversation/machine";
import { follow } from "./motion";

export type Look = {
  glow: number;
  sway: number;
  reach: number;
  pace: number;
  breath: number;
  spread: number;
  hue: number;
  core: number;
  pulse: number;
  sweep: number;
  saturation: number;
};

const idle: Look = {
  glow: 0.85,
  sway: 1,
  reach: 0,
  pace: 1,
  breath: 0.04,
  spread: 0,
  hue: 0,
  core: 0.9,
  pulse: 0,
  sweep: 0,
  saturation: 1,
};

const listening: Look = {
  ...idle,
  glow: 1,
  sway: 0.8,
  reach: 0.55,
  pace: 1.1,
  spread: -0.07,
  hue: -0.32,
  core: 0.85,
};
const calm: Look = { ...idle, glow: 0.62, sway: 0.6, pace: 0.45, breath: 0.03, core: 0.7 };

export const looks: Record<ConversationStatus, Look> = {
  idle,
  starting: { ...idle, glow: 1.2, sway: 0.6, pace: 1.5, spread: -0.1, core: 1.5, pulse: 0.15 },
  listening,
  holding: {
    ...listening,
    glow: 0.5,
    sway: 0.55,
    reach: 0.25,
    pace: 0.45,
    breath: 0.025,
    spread: -0.05,
    hue: -0.2,
    core: 0.6,
  },
  thinking: {
    ...idle,
    glow: 1,
    sway: 0.85,
    pace: 1.6,
    hue: 0.02,
    core: 1.1,
    pulse: 0.6,
    sweep: 0.3,
  },
  speaking: {
    ...idle,
    glow: 1.15,
    reach: 1,
    pace: 1.3,
    breath: 0.02,
    spread: 0.08,
    hue: 0.24,
    core: 1.2,
  },
  saving: { ...calm, pulse: 0.1 },
  saveFailed: { ...calm, glow: 0.55, sway: 0.5, pace: 0.35, core: 0.5, saturation: 0.3 },
  ended: { ...calm, glow: 0.6, sway: 0.45, pace: 0.35, breath: 0.02, spread: -0.05, core: 0.7 },
};

// About 95% of the way to a new look after 450 ms.
const blendTime = 0.15;

export function blendLook(current: Look, target: Look, dt: number): Look {
  const blend = (key: keyof Look) => follow(current[key], target[key], dt, blendTime);
  return {
    glow: blend("glow"),
    sway: blend("sway"),
    reach: blend("reach"),
    pace: blend("pace"),
    breath: blend("breath"),
    spread: blend("spread"),
    hue: blend("hue"),
    core: blend("core"),
    pulse: blend("pulse"),
    sweep: blend("sweep"),
    saturation: blend("saturation"),
  };
}
