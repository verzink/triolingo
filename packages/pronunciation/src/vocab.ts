import vocab from "./vocab.json";

const ids = new Map(Object.entries(vocab));

const symbols = new Map(Object.entries(vocab).map(([symbol, id]) => [id, symbol] as const));

export const vocabSize = ids.size;

export const blankId = vocab["<pad>"];

export const specialIds: ReadonlySet<number> = new Set([
  blankId,
  vocab["<s>"],
  vocab["</s>"],
  vocab["<unk>"],
]);

export function phoneId(symbol: string): number | undefined {
  return ids.get(symbol);
}

export function phoneSymbol(id: number): string | undefined {
  return symbols.get(id);
}
