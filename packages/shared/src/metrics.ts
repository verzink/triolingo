export const metricKeys = [
  "wpm",
  "mlr",
  "midClausePauses",
  "longPauses",
  "fillers",
  "errors",
  "mtld",
  "wordsPerTurn",
  "correctSounds",
  "unreducedVowels",
] as const;

export type MetricKey = (typeof metricKeys)[number];

export type MetricDefinition = {
  label: string;
  unit: string;
  decimals: 0 | 1;
  max?: number;
  better: "higher" | "lower";
  group: "fluency" | "accuracy" | "vocabulary" | "pronunciation";
  requires: "fillerWords" | "pronunciation" | null;
  hint: string;
};

export const metrics: Record<MetricKey, MetricDefinition> = {
  wpm: {
    label: "Speaking pace",
    unit: "words/min",
    decimals: 0,
    better: "higher",
    group: "fluency",
    requires: null,
    hint: "How many words per minute you say in your turns, pauses included.",
  },
  mlr: {
    label: "Words between pauses",
    unit: "words",
    decimals: 1,
    better: "higher",
    group: "fluency",
    requires: null,
    hint: "The average number of words you say in a row before pausing, one of the most reliable signs of fluency.",
  },
  midClausePauses: {
    label: "Mid-sentence pauses",
    unit: "per 100 words",
    decimals: 1,
    better: "lower",
    group: "fluency",
    requires: null,
    hint: "Pauses of 0.25 s or more inside a sentence, usually while you look for a word or build the phrase.",
  },
  longPauses: {
    label: "Long pauses",
    unit: "per 100 words",
    decimals: 1,
    better: "lower",
    group: "fluency",
    requires: null,
    hint: "Pauses longer than one second, wherever they happen.",
  },
  fillers: {
    label: "Filler words",
    unit: "per 100 words",
    decimals: 1,
    better: "lower",
    group: "fluency",
    requires: "fillerWords",
    hint: "Fillers like um and uh, which are fine in small amounts because native speakers use them too.",
  },
  errors: {
    label: "Mistakes",
    unit: "per 100 words",
    decimals: 1,
    better: "lower",
    group: "accuracy",
    requires: null,
    hint: "Noticeable mistakes in grammar and word choice, not counting small slips.",
  },
  mtld: {
    label: "Vocabulary range",
    unit: "MTLD",
    decimals: 1,
    better: "higher",
    group: "vocabulary",
    requires: null,
    hint: "How varied your words are, measured in a way that does not depend on how long you talked.",
  },
  wordsPerTurn: {
    label: "Answer length",
    unit: "words per turn",
    decimals: 1,
    better: "higher",
    group: "vocabulary",
    requires: null,
    hint: "How fully you answer: short replies give less practice, and longer ones show growing confidence.",
  },
  correctSounds: {
    label: "Correct sounds",
    unit: "%",
    decimals: 1,
    max: 100,
    better: "higher",
    group: "pronunciation",
    requires: "pronunciation",
    hint: "The share of checked sounds that came out the way a native speaker would say them.",
  },
  unreducedVowels: {
    label: "Full vowels in weak syllables",
    unit: "per 100 words",
    decimals: 1,
    better: "lower",
    group: "pronunciation",
    requires: "pronunciation",
    hint: "Words where an unstressed syllable kept a full vowel, a sign of misplaced stress or of rhythm carried over from your native language.",
  },
};

export function trendOf(
  metric: MetricDefinition,
  now: number | null,
  before: number | null,
): "better" | "worse" | "same" | null {
  if (now === null || before === null) {
    return null;
  }
  const change = before === 0 ? Math.sign(now) : (now - before) / before;
  if (Math.abs(change) < 0.05) {
    return "same";
  }
  const improved = metric.better === "higher" ? change > 0 : change < 0;
  return improved ? "better" : "worse";
}
