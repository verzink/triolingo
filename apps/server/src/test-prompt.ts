export function sections(text: string): string[] {
  return text.split("\n\n");
}

export function linesOnlyIn(text: string, base: string): string[] {
  const baseLines = new Set(base.split("\n"));
  return text.split("\n").filter((line) => !baseLines.has(line));
}
