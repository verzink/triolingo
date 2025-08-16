import type { ConversationStatus } from "../conversation/machine";

export type Pose = {
  gazeX: number;
  gazeY: number;
  lift: number;
  tilt: number;
  eyeOpen: number;
  smile: number;
  breathRate: number;
  wobble: number;
};

const calm: Pose = {
  gazeX: 0,
  gazeY: 0,
  lift: 0,
  tilt: 0,
  eyeOpen: 1,
  smile: 0.35,
  breathRate: 0.22,
  wobble: 0.025,
};

export const poses: Record<ConversationStatus, Pose> = {
  idle: calm,
  starting: { ...calm, lift: 6, eyeOpen: 1.1, breathRate: 0.35 },
  listening: { ...calm, eyeOpen: 1.12, smile: 0.25, breathRate: 0.26 },
  holding: { ...calm, tilt: -5, eyeOpen: 0.82, smile: 0.45, breathRate: 0.2 },
  thinking: { ...calm, gazeX: 9, gazeY: -11, tilt: 4, smile: 0.1 },
  speaking: { ...calm, smile: 0.6, breathRate: 0.3, wobble: 0.02 },
  saving: { ...calm, eyeOpen: 0.45, smile: 0.2, breathRate: 0.14, wobble: 0.015 },
  saveFailed: { ...calm, gazeY: 3, tilt: -6, smile: -0.45 },
  ended: { ...calm, eyeOpen: 0.6, smile: 0.8, breathRate: 0.18 },
};
