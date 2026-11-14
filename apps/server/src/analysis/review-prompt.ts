import { languages } from "@triolingo/shared/languages";
import type { PatternNote } from "@triolingo/shared/patterns";
import { explanationLanguages, type Settings } from "@triolingo/shared/settings";
import { bulletList, cleanLine, cleanText } from "../prompt-text";
import { longPauseMs } from "./fluency";

export type ReviewMaterial = {
  settings: Settings;
  dialogue: string;
  knownPatterns: PatternNote[];
  knownFacts: string[];
  targets: PatternNote[];
};

const secondMs = 1000;

const strictnessRules: Record<Settings["strictness"], string> = {
  essentials: 'Report only "high" and "medium" mistakes, and leave out minor slips.',
  everything: 'Report minor ("low") mistakes too.',
};

const goalNames: Record<Settings["goals"][number], string> = {
  everyday: "everyday life",
  work: "work",
  interviews: "job interviews",
  travel: "travel",
  exams: "speaking exams",
};

function practiceLanguage(settings: Settings): string {
  return languages[settings.practiceLanguage].name;
}

function explanationLanguage(settings: Settings): string {
  return explanationLanguages[settings.explanationLanguage];
}

function roleSection(settings: Settings): string {
  return `You are an expert teacher of spoken ${practiceLanguage(settings)} and an applied linguist. You review a recorded, spontaneous voice conversation between a learner and a conversation partner, and write feedback that helps the learner improve.`;
}

function nativeLanguageSection(settings: Settings): string {
  const nativeLanguage = cleanLine(settings.nativeLanguage);
  if (nativeLanguage === "") {
    return "";
  }
  return `The learner's first language is ${nativeLanguage}. Watch for typical transfer mistakes from it, but report them only when they're actually there.`;
}

function hesitationNote(settings: Settings): string {
  if (languages[settings.practiceLanguage].fillerWords) {
    return 'The learner\'s turns are a verbatim speech-recognition transcript: "um" and "uh" are kept.';
  }
  return "The learner's turns are a speech-recognition transcript: the recognizer removed hesitation sounds.";
}

function transcriptSection(settings: Settings): string {
  return bulletList("About the transcript:", [
    "Only turns labeled U1, U2, ... are the learner's; review only those. The partner's turns, marked \"(partner)\", are context.",
    hesitationNote(settings),
    `"…(1.4s)" marks a silence of at least ${longPauseMs / secondMs} s, and a word followed by "(?)" was recognized with low confidence.`,
    "Recognition can also silently drop or change short words and word endings, such as articles and prepositions. Don't report a mistake that a recognition error could plausibly explain.",
    "Spelling, punctuation and capitalization come from the recognizer, not the learner: never comment on them, and never report a mistake that only shows in writing, such as a silent ending or a mixed-up homophone.",
    "Fillers, pauses and speed are measured separately: don't report them as mistakes.",
  ]);
}

function mistakesSection(settings: Settings): string {
  return bulletList("What counts as a mistake:", [
    'List in "mistakes" the real mistakes a good teacher would point out: grammar, word choice, collocations, word order, and register when it is clearly off for the situation.',
    `Normal spoken ${practiceLanguage(settings)} is not a mistake: ellipsis and fragments, contractions and casual reduced forms, starting a sentence with a conjunction, informal but natural phrasing.`,
    "You don't know the learner's gender: when they talk about themselves, accept masculine and feminine forms alike (even if the partner used the other one), and keep the form they chose in corrections and betterPhrasing.",
    "Be accurate rather than exhaustive: every mistake you report must be certainly wrong or clearly unnatural. When unsure, leave it out.",
    '"turn" is the number of the learner\'s turn (3 for U3). "quote" must copy the learner\'s exact words from that turn, without hesitation sounds, pause marks or "(?)", so it can be found in the audio. Keep it short: the smallest stretch that shows the mistake.',
    '"correction" is the corrected version of that same stretch. "rule" is a short English label of the underlying pattern, identical for mistakes of the same kind.',
    'category: "mood" covers the subjunctive, conditional and imperative; "agreement" covers gender, number and person; "grammarOther" is any other grammar; "register" means too formal or too blunt for the situation.',
    'severity: "high" if it makes the meaning unclear or is a very basic mistake; "medium" if clearly wrong and noticeable; "low" if minor or only slightly unnatural.',
    strictnessRules[settings.strictness],
  ]);
}

function feedbackSection(settings: Settings): string {
  const practice = practiceLanguage(settings);
  const explanation = explanationLanguage(settings);
  return bulletList("Writing the feedback:", [
    `Write everything addressed to the learner in ${explanation}, briefly and kindly, like a good tutor. Keep corrections, quotes and examples in ${practice}.`,
    `Write to the learner directly, and never use wording that assumes their gender: where ${explanation} marks gender, rephrase instead of picking a form.`,
    "Never mention turn labels such as U3 in the text meant for the learner; quote their words instead.",
    `strengths: one to three specific things the learner did well, each with a quote. Quote only correct ${practice}: never a sentence that contains a mistake you report.`,
    'keyIssues: the one to three most important things to work on. Prioritize patterns that repeat, mistakes that hurt understanding, things that matter for what the learner is practicing for, and things they can realistically fix now. List the related mistakes in "mistakeIndexes" by their 0-based index in "mistakes". A key issue can also be about fluency or vocabulary range if that matters most, with an empty "mistakeIndexes" when none of the listed mistakes belongs to it.',
    "betterPhrasing: up to five of the learner's utterances rewritten the way a native speaker would naturally say them at about the learner's level (not more advanced than needed), with a short reason. Keep what they meant: never add facts, answers or details they didn't say.",
    `discourseFillers: ${practice} filler words or phrases, only if the learner overuses them, with counts. Hesitation sounds don't belong here.`,
    "selfRepairs: how many times the learner restarted or corrected themselves mid-sentence.",
    "summary: two or three sentences on how this conversation went overall.",
    "nextFocus: one to three short, concrete things to try in the next conversation.",
    "contextFeedback: if today's topic or situation gives the learner a task (for example a job interview, a presentation or a negotiation), briefly assess how well they handled it, with one or two concrete tips; otherwise an empty string.",
    "If the learner said very little, keep everything short. Never invent content that is not in the transcript.",
  ]);
}

function historySection(settings: Settings): string {
  return bulletList("The learner's history:", [
    `You may be given the learner's known mistake patterns as "#id: title (rule: ...)". For each mistake, set "patternId" to the id of the known pattern it is an instance of (same underlying rule, even with different words), or 0 if none fits. For 0, give "patternTitle": a short ${explanationLanguage(settings)} name of the general rule that will fit future mistakes of the same kind, and keep "rule" identical for mistakes of the same new kind.`,
    'When a known pattern shows up again, prefer it in "keyIssues" and say in "why" that it keeps coming back.',
    'patternUses: progress evidence. For every target pattern (if targets are given) and every other known pattern the learner used correctly, count how many times in this conversation they correctly used that structure where it was needed (0 if never), with one short example quote of a correct use ("" if none). Count only real, correct uses by the learner.',
    "If a target pattern went well, you may mention it among the strengths.",
  ]);
}

function memorySection(settings: Settings): string {
  return bulletList("For the partner's memory, in English:", [
    "learnerFacts: new facts about the learner's life that came up (job, family, plans with their timing, events, preferences), each a short sentence. Skip facts already listed as known. Empty if nothing new. Refer to the learner by name or as \"they\", never with gendered pronouns: a name doesn't tell you their gender.",
    'conversationGist: one or two sentences on what the conversation was about, including anything the partner could follow up on next time (for example an upcoming presentation). Same rule: name or "they", no gendered pronouns.',
    `speakingLevel: your estimate of the learner's spoken ${practiceLanguage(settings)} level (CEFR) from this conversation.`,
  ]);
}

export function reviewInstructions(settings: Settings): string {
  return [
    roleSection(settings),
    nativeLanguageSection(settings),
    transcriptSection(settings),
    mistakesSection(settings),
    feedbackSection(settings),
    historySection(settings),
    memorySection(settings),
  ]
    .filter((section) => section !== "")
    .join("\n\n");
}

function learnerSection(settings: Settings): string {
  const name = cleanLine(settings.name);
  const aboutMe = cleanText(settings.aboutMe);
  const lines = [
    name === "" ? "" : `Name: ${name}`,
    settings.level === "auto" ? "" : `Their level, as they see it: around ${settings.level} (CEFR)`,
    settings.goals.length === 0
      ? ""
      : `Practicing for: ${settings.goals.map((goal) => goalNames[goal]).join(", ")}`,
    aboutMe === "" ? "" : `In their own words:\n${aboutMe}`,
  ].filter((line) => line !== "");
  if (lines.length === 0) {
    return "";
  }
  return ["About the learner:", ...lines].join("\n");
}

function topicSection(settings: Settings): string {
  const context = cleanText(settings.context);
  if (context === "") {
    return "There was no set topic today: it was a casual conversation.";
  }
  return `Today's topic or situation, as they described it:\n${context}`;
}

function patternSection(heading: string, patterns: PatternNote[]): string {
  if (patterns.length === 0) {
    return "";
  }
  const lines = patterns.map(({ id, title, rule }) => `#${id}: ${title} (rule: ${rule})`);
  return [heading, ...lines].join("\n");
}

function factsSection(facts: string[]): string {
  const known = facts.map(cleanText).filter((fact) => fact !== "");
  if (known.length === 0) {
    return "";
  }
  return bulletList("Facts already known about the learner:", known);
}

export function reviewMessage(material: ReviewMaterial): string {
  const { settings, dialogue, knownPatterns, knownFacts, targets } = material;
  return [
    learnerSection(settings),
    topicSection(settings),
    `Transcript:\n${dialogue}`,
    patternSection("The learner's known mistake patterns:", knownPatterns),
    factsSection(knownFacts),
    patternSection("Target patterns the partner tried to create chances to practice:", targets),
  ]
    .filter((section) => section !== "")
    .join("\n\n");
}
