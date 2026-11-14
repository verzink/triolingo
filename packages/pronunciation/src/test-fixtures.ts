import type { Phone } from "./phones";

type Pair = readonly (string | number)[];

export function fixturePhone(pair: Pair | undefined): Phone | undefined {
  const [symbol, stress] = pair ?? [];
  if (typeof symbol === "string" && (stress === 0 || stress === 1 || stress === 2)) {
    return { symbol, stress };
  }
  return undefined;
}

export function fixturePhones(pairs: readonly Pair[]): Phone[] {
  return pairs.flatMap((pair) => fixturePhone(pair) ?? []);
}
