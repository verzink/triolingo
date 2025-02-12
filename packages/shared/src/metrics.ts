export const metricKeys = [
  "wpm",
  "mlr",
  "midClausePauses",
  "longPauses",
  "fillers",
  "errors",
  "mtld",
  "wordsPerTurn",
  "soundsOk",
  "unreducedVowels",
] as const;

export type MetricKey = (typeof metricKeys)[number];

export type MetricDefinition = {
  label: string;
  unit: string;
  better: "higher" | "lower";
  group: "fluency" | "accuracy" | "vocabulary" | "pronunciation";
  englishOnly: boolean;
  hint: string;
};

export const metrics: Record<MetricKey, MetricDefinition> = {
  wpm: {
    label: "Speaking pace",
    unit: "words/min",
    better: "higher",
    group: "fluency",
    englishOnly: false,
    hint: "How many words per minute you say in your turns, pauses included.",
  },
  mlr: {
    label: "Words between pauses",
    unit: "words",
    better: "higher",
    group: "fluency",
    englishOnly: false,
    hint: "The average number of words you say in a row before pausing, one of the most reliable signs of fluency.",
  },
  midClausePauses: {
    label: "Mid-sentence pauses",
    unit: "per 100 words",
    better: "lower",
    group: "fluency",
    englishOnly: false,
    hint: "Pauses of 0.25 s or more inside a sentence, usually while you look for a word or build the phrase.",
  },
  longPauses: {
    label: "Long pauses",
    unit: "per 100 words",
    better: "lower",
    group: "fluency",
    englishOnly: false,
    hint: "Pauses longer than one second, wherever they happen.",
  },
  fillers: {
    label: "Filler words",
    unit: "per 100 words",
    better: "lower",
    group: "fluency",
    englishOnly: true,
    hint: "Fillers like um and uh, which are fine in small amounts because native speakers use them too.",
  },
  errors: {
    label: "Mistakes",
    unit: "per 100 words",
    better: "lower",
    group: "accuracy",
    englishOnly: false,
    hint: "Noticeable mistakes in grammar and word choice, not counting small slips.",
  },
  mtld: {
    label: "Vocabulary range",
    unit: "MTLD",
    better: "higher",
    group: "vocabulary",
    englishOnly: false,
    hint: "How varied your words are, measured in a way that does not depend on how long you talked.",
  },
  wordsPerTurn: {
    label: "Answer length",
    unit: "words per turn",
    better: "higher",
    group: "vocabulary",
    englishOnly: false,
    hint: "How fully you answer: short replies give less practice, and longer ones show growing confidence.",
  },
  soundsOk: {
    label: "Correct sounds",
    unit: "%",
    better: "higher",
    group: "pronunciation",
    englishOnly: true,
    hint: "The share of checked sounds that came out the way a native speaker would say them.",
  },
  unreducedVowels: {
    label: "Too-clear unstressed syllables",
    unit: "per 100 words",
    better: "lower",
    group: "pronunciation",
    englishOnly: true,
    hint: "Words where an unstressed syllable kept a full vowel, a sign of misplaced stress or of rhythm carried over from your native language.",
  },
};

function relativeChange(now: number, before: number): number {
  if (before === 0) {
    return now === 0 ? 0 : 1;
  }
  return (now - before) / Math.abs(before);
}

export function trendOf(
  metric: MetricDefinition,
  now: number | null,
  before: number | null,
): "better" | "worse" | "same" | null {
  if (now === null || before === null) {
    return null;
  }
  const change = relativeChange(now, before);
  if (Math.abs(change) < 0.05) {
    return "same";
  }
  const improved = metric.better === "higher" ? change > 0 : change < 0;
  return improved ? "better" : "worse";
}
