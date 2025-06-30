export function spokenText(text: string, heardFraction: number): string {
  const heardLength = heardFraction * text.length;
  const wordEnds = Array.from(text.matchAll(/\S+/g), (word) => word.index + word[0].length);
  const heardEnd = wordEnds.findLast((end) => end <= heardLength) ?? 0;
  return text.slice(0, heardEnd).trim();
}
