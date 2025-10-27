export function cleanLine(text: string): string {
  return text.trim().replaceAll(/\s+/g, " ");
}

export function cleanText(text: string): string {
  return text.trim().replaceAll(/\s*\n\s*/g, "\n");
}

export function bulletList(heading: string, items: string[]): string {
  return [heading, ...items.map((item) => `- ${item}`)].join("\n");
}
