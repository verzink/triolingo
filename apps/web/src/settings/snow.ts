export type Flake = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  age: number;
  life: number;
};

export type Snow = { width: number; height: number; flakes: Flake[] };

type Random = () => number;

const areaPerFlake = 100;

function between(random: Random, min: number, max: number): number {
  return min + random() * (max - min);
}

function newFlake(width: number, height: number, random: Random): Flake {
  const heading = random() * 2 * Math.PI;
  const speed = between(random, 5, 15);
  return {
    x: random() * width,
    y: random() * height,
    vx: speed * Math.cos(heading),
    vy: speed * Math.sin(heading),
    size: between(random, 1, 1.6),
    age: 0,
    life: between(random, 1, 3),
  };
}

export function createSnow(width: number, height: number, random: Random): Snow {
  const count = Math.round((width * height) / areaPerFlake);
  const flakes = Array.from({ length: count }, () => {
    const flake = newFlake(width, height, random);
    // Spread the ages, or every flake would fade in at the same moment.
    return { ...flake, age: random() * flake.life };
  });
  return { width, height, flakes };
}

export function advanceSnow(snow: Snow, dt: number, random: Random): void {
  snow.flakes.forEach((flake, index) => {
    if (flake.age + dt >= flake.life) {
      snow.flakes[index] = newFlake(snow.width, snow.height, random);
      return;
    }
    flake.age += dt;
    flake.x += flake.vx * dt;
    flake.y += flake.vy * dt;
  });
}

export function flakeOpacity({ age, life }: Flake): number {
  return Math.sin((Math.PI * age) / life);
}
