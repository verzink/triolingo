import type { ConversationStatus } from "../conversation/machine";
import { blendLook, type Look, looks } from "./looks";
import { restingMotion, stepMotion, type VoiceMotion } from "./motion";
import { ribbonCount, shellCount } from "./shader";

export type OrbFrame = {
  zoom: number;
  shell: Float32Array;
  shellWidth: Float32Array;
  shellShape: Float32Array;
  ribbon: Float32Array;
  ribbonLook: Float32Array;
  wave: Float32Array;
  midline: Float32Array;
  core: Float32Array;
  light: Float32Array;
  glow: Float32Array;
};

export type Scene = {
  look: Look;
  motion: VoiceMotion;
  pace: number;
  sway: number[];
  ripple: number[];
  breath: number;
  shimmer: number;
  pulse: number;
  sweep: number;
};

export type Shell = {
  center: number;
  dome: number;
  bowl: number;
  brightness: number;
  domeLeft: number;
  domeRight: number;
  bowlLeft: number;
  bowlRight: number;
  bowlShift: number;
  sheet: number;
};

type Ribbon = {
  amplitude: number;
  brightness: number;
  edge: number;
  pinkness: number;
  rippleNumber: number;
  swayRate: number;
  rippleRate: number;
  reach: number;
};

// Orb units: y up, tails on y = 0, one unit = half the height.
export const outerShell: Shell = {
  center: 0.12,
  dome: 0.93,
  bowl: 0.82,
  brightness: 1,
  domeLeft: 0.88,
  domeRight: 0.76,
  bowlLeft: 0.95,
  bowlRight: 0.8,
  bowlShift: -0.096,
  sheet: 1,
};

export const shells: Shell[] = [
  outerShell,
  {
    ...outerShell,
    center: 0.42,
    dome: 0.45,
    bowl: 0.74,
    brightness: 0.2,
    domeLeft: 0.62,
    domeRight: 0.52,
    bowlLeft: 0.62,
    bowlRight: 0.5,
    bowlShift: -0.36,
    sheet: 0.3,
  },
  {
    ...outerShell,
    dome: 0.9,
    bowl: 0.78,
    brightness: 0.15,
    domeLeft: 1.1,
    bowlLeft: 0.72,
    bowlRight: 0.8,
    sheet: 0.3,
  },
  {
    ...outerShell,
    dome: 0.9,
    brightness: 0.25,
    domeLeft: 0.8,
    domeRight: 0.77,
    bowlLeft: 0.7,
    bowlRight: 0.8,
    sheet: 0.3,
  },
];

export const ribbons: Ribbon[] = [
  {
    amplitude: -0.257,
    brightness: 1,
    edge: 1,
    pinkness: 0.8,
    rippleNumber: 6.3,
    swayRate: 0.53,
    rippleRate: 2.1,
    reach: 0.9,
  },
  {
    amplitude: -0.19,
    brightness: 0.9,
    edge: 0.25,
    pinkness: 0.6,
    rippleNumber: 7.4,
    swayRate: 0.71,
    rippleRate: 2.6,
    reach: 0.6,
  },
  {
    amplitude: 0.25,
    brightness: 0.85,
    edge: 1,
    pinkness: 0.1,
    rippleNumber: 8.1,
    swayRate: 0.61,
    rippleRate: 1.8,
    reach: 1,
  },
  {
    amplitude: 0.13,
    brightness: 0.9,
    edge: 0.25,
    pinkness: 0.3,
    rippleNumber: 6.8,
    swayRate: 0.83,
    rippleRate: 2.9,
    reach: 0.7,
  },
  {
    amplitude: -0.1,
    brightness: 0.5,
    edge: 0.35,
    pinkness: 0.2,
    rippleNumber: 9,
    swayRate: 0.47,
    rippleRate: 2.3,
    reach: 1.2,
  },
];

export const node = 0.095;
export const dip = 0.19;
export const dipCenter = 0.15;
export const dipWidth = 0.62;
// The right half of the ribbons swings less than the left.
export const rightReach = 0.73;
export const coreHeight = -0.17;
export const domePower = 2.8;
export const bowlPower = 2.2;
const breathRate = (2 * Math.PI) / 5;
const pulseRate = 2 * Math.PI * 0.9;
const sweepRate = 2.2;

export function createFrame(zoom: number): OrbFrame {
  return {
    zoom,
    shell: new Float32Array(shellCount * 4),
    shellWidth: new Float32Array(shellCount * 4),
    shellShape: new Float32Array(shellCount * 4),
    ribbon: new Float32Array(ribbonCount * 4),
    ribbonLook: new Float32Array(ribbonCount * 4),
    wave: new Float32Array(4),
    midline: new Float32Array(4),
    core: new Float32Array(4),
    light: new Float32Array(4),
    glow: new Float32Array(4),
  };
}

export function createScene(status: ConversationStatus, pace = 1): Scene {
  return {
    look: looks[status],
    motion: restingMotion,
    pace,
    sway: ribbons.map(() => 0),
    ripple: ribbons.map((_, index) => index * 2.3),
    breath: 0,
    shimmer: 0,
    pulse: 0,
    sweep: 0,
  };
}

export function advanceScene(scene: Scene, dt: number, status: ConversationStatus, level: number) {
  scene.look = blendLook(scene.look, looks[status], dt);
  scene.motion = stepMotion(scene.motion, level, dt);
  const { look, motion } = scene;
  // The waves speed up with a louder voice.
  const pace = scene.pace * look.pace * (1 + 1.6 * Math.max(0, motion.energy) * look.reach);
  ribbons.forEach((ribbon, index) => {
    scene.sway[index] = (scene.sway[index] ?? 0) + dt * ribbon.swayRate * pace;
    scene.ripple[index] = (scene.ripple[index] ?? 0) + dt * ribbon.rippleRate * pace;
  });
  scene.breath += dt * breathRate * scene.pace;
  scene.shimmer += dt * 0.8 * pace;
  scene.pulse += dt * pulseRate;
  scene.sweep += dt * sweepRate * scene.pace;
}

export function composeFrame(
  { look, motion, sway, ripple, breath, shimmer, pulse, sweep }: Scene,
  frame: OrbFrame,
) {
  const energy = Math.max(0, motion.energy) * look.reach;
  const flash = motion.flash * look.reach;
  const widen = 1 + look.spread + 0.03 * energy;
  shells.forEach((shell, index) => {
    const phase = breath + index * 1.3;
    frame.shell.set(
      [
        shell.center + 0.015 * Math.sin(0.5 * (sway[index] ?? 0)),
        shell.dome * (1 + look.breath * Math.sin(phase) + 0.6 * look.spread + 0.06 * energy),
        shell.bowl * (1 + look.breath * Math.sin(phase + 0.9) + 0.5 * look.spread + 0.05 * energy),
        shell.brightness * (1 + 0.25 * flash),
      ],
      index * 4,
    );
    frame.shellWidth.set(
      [
        shell.domeLeft * widen,
        shell.domeRight * widen,
        shell.bowlLeft * widen,
        shell.bowlRight * widen,
      ],
      index * 4,
    );
    frame.shellShape.set([domePower, bowlPower, shell.bowlShift, shell.sheet], index * 4);
  });
  ribbons.forEach((ribbon, index) => {
    const swing = sway[index] ?? 0;
    frame.ribbon.set(
      [
        ribbon.amplitude *
          (look.sway * (1 + 0.16 * Math.sin(swing)) + 0.65 * ribbon.reach * energy),
        0.3 * Math.sin(0.6 * swing),
        0.008 * look.sway + 0.045 * ribbon.reach * energy,
        ripple[index] ?? 0,
      ],
      index * 4,
    );
    frame.ribbonLook.set(
      [
        ribbon.brightness * (1 + 0.3 * energy + 0.7 * flash),
        ribbon.edge,
        ribbon.rippleNumber,
        ribbon.pinkness,
      ],
      index * 4,
    );
  });
  frame.wave.set([node, shimmer, 1, rightReach]);
  frame.midline.set([0, dip, dipCenter, dipWidth]);
  const pulsing = look.pulse * (0.5 + 0.5 * Math.sin(pulse));
  frame.core.set([node, coreHeight, look.core * (1 + pulsing + 0.4 * energy + 1.1 * flash), sweep]);
  frame.light.set([look.sweep, look.saturation, 0.12, look.hue]);
  frame.glow.set([1 + 0.4 * energy + 0.3 * flash, 1 + 0.3 * energy, 1, look.glow]);
}
