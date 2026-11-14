export type VoiceMotion = {
  envelope: number;
  quick: number;
  slow: number;
  energy: number;
  velocity: number;
  flash: number;
};

const attack = 0.05;
const release = 0.25;
// A quick follower running ahead of a slow one marks a syllable starting, even mid-phrase
// where the envelope barely dips.
const quickTime = 0.03;
const slowTime = 0.08;
const onsetFloor = 0.04;
const onsetGain = 6;
const flashRelease = 0.12;
const springFrequency = 2 * Math.PI * 2.4;
const damping = 0.7;

export const restingMotion: VoiceMotion = {
  envelope: 0,
  quick: 0,
  slow: 0,
  energy: 0,
  velocity: 0,
  flash: 0,
};

// Exact for an input held over the step. The frame rate doesn't change the result.
export function follow(value: number, target: number, dt: number, time: number): number {
  return target + (value - target) * Math.exp(-dt / time);
}

// Speech sits between 0.5 and 0.9 on the loudness scale. Stretching that range makes
// syllables visible instead of a constant plateau.
export function drive(envelope: number): number {
  return Math.min(1, Math.max(0, (envelope - 0.12) / 0.75)) ** 1.4;
}

// Closed-form step of an underdamped spring toward a target held over the step.
function spring(position: number, velocity: number, target: number, dt: number): [number, number] {
  const decayRate = damping * springFrequency;
  const ringing = springFrequency * Math.sqrt(1 - damping * damping);
  const offset = position - target;
  const sway = (velocity + decayRate * offset) / ringing;
  const decay = Math.exp(-decayRate * dt);
  const cos = Math.cos(ringing * dt);
  const sin = Math.sin(ringing * dt);
  return [
    target + decay * (offset * cos + sway * sin),
    decay * (velocity * cos - (decayRate * sway + ringing * offset) * sin),
  ];
}

export function stepMotion(motion: VoiceMotion, level: number, dt: number): VoiceMotion {
  const envelope = follow(motion.envelope, level, dt, level > motion.envelope ? attack : release);
  const quick = follow(motion.quick, level, dt, quickTime);
  const slow = follow(motion.slow, level, dt, slowTime);
  const [energy, velocity] = spring(motion.energy, motion.velocity, drive(envelope), dt);
  // Compressing instead of clipping lets a phrase start flash brighter than a syllable
  // without pinning at full white.
  const onset = 1 - Math.exp(-Math.max(0, quick - slow - onsetFloor) * onsetGain);
  const flash = onset > motion.flash ? onset : follow(motion.flash, onset, dt, flashRelease);
  return { envelope, quick, slow, energy, velocity, flash };
}
