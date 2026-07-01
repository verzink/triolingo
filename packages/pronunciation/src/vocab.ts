import vocab from "./vocab.json";

const ids = new Map(Object.entries(vocab));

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
