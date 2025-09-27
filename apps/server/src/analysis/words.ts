export type Word = {
  text: string;
  display: string;
  startMs: number;
  endMs: number;
  confidence: number;
  filler: boolean;
};

const hesitationSounds = new Set(["uh", "um", "umm", "uhm", "er", "erm", "ah", "eh", "hmm", "mm"]);

export function normalizeToken(token: string): string {
  return token
    .normalize("NFC")
    .toLowerCase()
    .replaceAll("’", "'")
    .replaceAll(/[^\p{L}\p{N}']/gu, "");
}

export function isFiller(text: string): boolean {
  return hesitationSounds.has(normalizeToken(text));
}
