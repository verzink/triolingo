type BlobShape = {
  cx: number;
  cy: number;
  radius: number;
  wobble: number;
  energy: number;
  time: number;
};

const pointCount = 8;
const angleStep = (2 * Math.PI) / pointCount;
const energyPulse = 0.05;
const energyWobble = 0.03;
const waves = [
  { lobes: 2, speed: 0.61, share: 0.45 },
  { lobes: 3, speed: -0.83, share: 0.35 },
  { lobes: 2, speed: -0.47, share: 0.2 },
] as const;

function distanceAt({ radius, wobble, energy, time }: BlobShape, index: number): number {
  let drift = 0;
  for (const { lobes, speed, share } of waves) {
    drift += share * Math.sin(speed * time + lobes * angleStep * index);
  }
  return radius * (1 + energyPulse * energy + (wobble + energyWobble * energy) * drift);
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

export function blobPath(shape: BlobShape): string {
  const x = (index: number, distance: number) => shape.cx + distance * Math.cos(angleStep * index);
  const y = (index: number, distance: number) => shape.cy + distance * Math.sin(angleStep * index);
  let before = distanceAt(shape, -1);
  let from = distanceAt(shape, 0);
  let to = distanceAt(shape, 1);
  let path = `M ${round(x(0, from))} ${round(y(0, from))}`;
  for (let index = 0; index < pointCount; index += 1) {
    const after = distanceAt(shape, index + 2);
    const x1 = x(index, from) + (x(index + 1, to) - x(index - 1, before)) / 6;
    const y1 = y(index, from) + (y(index + 1, to) - y(index - 1, before)) / 6;
    const x2 = x(index + 1, to) - (x(index + 2, after) - x(index, from)) / 6;
    const y2 = y(index + 1, to) - (y(index + 2, after) - y(index, from)) / 6;
    path += ` C ${round(x1)} ${round(y1)} ${round(x2)} ${round(y2)}`;
    path += ` ${round(x(index + 1, to))} ${round(y(index + 1, to))}`;
    before = from;
    from = to;
    to = after;
  }
  return `${path} Z`;
}
