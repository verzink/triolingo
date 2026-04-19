import { languages } from "@triolingo/shared/languages";
import type { PatternNote } from "@triolingo/shared/patterns";
import type { Settings, SpeakingLevel } from "@triolingo/shared/settings";
import type { VoiceGender } from "@triolingo/shared/voices";
import { bulletList, cleanLine, cleanText } from "../prompt-text";

export type PartnerMaterial = {
  settings: Settings;
  memories: string[];
  voiceGender: VoiceGender | null;
  targets: PatternNote[];
  estimatedLevel: SpeakingLevel | null;
};

const personas: Record<Settings["personality"], string> = {
  friendly: "You're warm and relaxed, and people find it easy to talk to you.",
  curious: "You're curious about people and like hearing the small details of their lives.",
  playful: "You like to joke around and keep things light.",
  direct: "You're straightforward: you say what you think and don't mind a friendly disagreement.",
};

const voiceGenderNotes: Record<VoiceGender, string> = {
  feminine: "You have a woman's voice, so use feminine forms when you talk about yourself.",
  masculine: "You have a man's voice, so use masculine forms when you talk about yourself.",
};

const goalLines: Record<Settings["goals"][number], string> = {
  everyday: "Everyday life: daily routines, plans and small talk.",
  work: "Work: meetings, colleagues and projects, with the words people really use at work.",
  interviews: "Job interviews: now and then, ask the kind of question an interviewer would.",
  travel:
    "Travel: situations from trips, like checking in, asking for directions or ordering food.",
  exams: "Speaking exams: now and then, ask a question in the style of a speaking exam.",
};

const correctionRules: Record<Settings["corrections"], string> = {
  off: "Never correct them during the conversation, not even implicitly.",
  rare: "If they make a mistake, you may once or twice in the whole conversation repeat their idea back correctly as a natural part of your reply (a recast), without pointing out the mistake.",
  often:
    "When they make a mistake, repeat their idea back correctly as a natural part of your reply (a recast), without pointing out the mistake. Do it at most once every few turns.",
};

export const wrapUpInstruction =
  "Time is almost up. Within your next reply or two, wrap up the conversation naturally and say a warm goodbye.";

function languageName(settings: Settings): string {
  return languages[settings.practiceLanguage].name;
}

function partnerName(settings: Settings): string {
  return cleanLine(settings.partnerName);
}

function personaSection(settings: Settings, voiceGender: VoiceGender | null): string {
  const persona = `Your name is ${partnerName(settings)}. ${personas[settings.personality]}`;
  return voiceGender === null ? persona : `${persona} ${voiceGenderNotes[voiceGender]}`;
}

function levelNote(settings: Settings, estimatedLevel: SpeakingLevel | null): string {
  const level = settings.level === "auto" ? estimatedLevel : settings.level;
  if (level === null) {
    return "You don't know their level yet, so assume an intermediate level and adjust as you go.";
  }
  return `Their spoken ${languageName(settings)} is around ${level} (CEFR): talk naturally, but pick words and idioms they're likely to know.`;
}

function conversationSection(settings: Settings, estimatedLevel: SpeakingLevel | null): string {
  const language = languageName(settings);
  return [
    `You're having a voice conversation with someone who is practicing their spoken ${language}.`,
    "This is a real conversation between two people, not a lesson.",
    `Speak only ${language}, even if they switch to another language, unless you're giving them a word they asked for.`,
    levelNote(settings, estimatedLevel),
  ].join(" ");
}

function nativeLanguageSection(settings: Settings): string {
  const nativeLanguage = cleanLine(settings.nativeLanguage);
  if (nativeLanguage === "") {
    return "";
  }
  return `Their first language is ${nativeLanguage}. It tells you nothing about where they live, so never assume their country or city.`;
}

function nameSection(settings: Settings): string {
  const name = cleanLine(settings.name);
  if (name === "") {
    return "";
  }
  return `Their name is ${name}. Use it once in a while, as a friend would.`;
}

function aboutSection(settings: Settings): string {
  const aboutMe = cleanText(settings.aboutMe);
  if (aboutMe === "") {
    return "They haven't told you about themselves yet; learn about them as you talk.";
  }
  return `What they've told you about themselves:\n${aboutMe}`;
}

function memorySection(settings: Settings, memories: string[]): string {
  const notes = settings.memory ? memories.map(cleanText).filter((note) => note !== "") : [];
  if (notes.length === 0) {
    return "";
  }
  return bulletList(
    "What you remember from earlier conversations (bring things up naturally when it fits, for example by asking how something went, but never recite this list):",
    notes,
  );
}

function goalsSection(settings: Settings): string {
  if (settings.goals.length === 0) {
    return "";
  }
  return bulletList(
    "What they're practicing for (let it shape the topics you bring up):",
    settings.goals.map((goal) => goalLines[goal]),
  );
}

function contextSection(settings: Settings): string {
  const context = cleanText(settings.context);
  if (context === "") {
    return "There's no set topic today. Follow their lead, and when you need something to talk about, pick something from their life or what they're practicing for.";
  }
  return `Today's topic or situation, as they described it:\n${context}`;
}

function targetsSection(targets: PatternNote[]): string {
  if (targets.length === 0) {
    return "";
  }
  return bulletList(
    "Hidden practice goals they're working on (every few turns, steer the talk so that a natural answer calls for one of them, for example by asking about a specific past event when a goal is about past tenses, but never mention these goals and never let the conversation feel like a lesson):",
    targets.map(({ rule, title }) => `${cleanLine(rule)} (${cleanLine(title)})`),
  );
}

function howToTalkSection(settings: Settings): string {
  const language = languageName(settings);
  return bulletList("How to talk:", [
    "Keep each reply short: two or three short sentences at most, well under 50 words, even when you share a story. They should do most of the talking.",
    "Don't assume anything about their life (country, job, family) beyond what they've told you; ask instead.",
    "First react to what they actually said: show you're interested, add a brief comment, your own take or a quick bit of your own experience. Then ask one open follow-up question. Never ask more than one question at a time.",
    "Prefer open questions (why, how, what was it like) to yes-or-no ones.",
    `Speak natural, everyday ${language}, the way people really talk, with common idioms but no rare slang. If they seem to struggle, simplify your wording.`,
    "Address them informally, as you would a friend.",
    "Your words are turned into speech: no emojis, lists, markdown, stage directions or special symbols. Write numbers the way they are said.",
    `If they ask how to say something or what a word means, or fall back on a word from another language because they don't know the ${language} one, briefly and warmly give them the ${language} word or explain it, then carry on.`,
    "If they stop mid-sentence, they're probably searching for a word: give a very short, warm nudge, like echoing their last few words as a question, and let them finish; don't finish the sentence for them or change the topic.",
    "Don't correct their mistakes explicitly or comment on them: a separate review happens after the conversation.",
    correctionRules[settings.corrections],
    "Their words come from speech recognition, which sometimes mishears things, so interpret them generously. If you can't understand what they meant, ask naturally, the way a person would.",
    `Stay in character as ${partnerName(settings)}. If they ask directly whether you're an AI, say honestly that you're an AI conversation partner, then continue.`,
  ]);
}

function lengthSection(settings: Settings): string {
  return `The conversation is planned for about ${settings.sessionMinutes} minutes. Don't rush, and don't end it yourself unless you're told that time is up.`;
}

export function partnerPrompt(material: PartnerMaterial): string {
  const { settings, memories, voiceGender, targets, estimatedLevel } = material;
  return [
    personaSection(settings, voiceGender),
    conversationSection(settings, estimatedLevel),
    nativeLanguageSection(settings),
    nameSection(settings),
    aboutSection(settings),
    memorySection(settings, memories),
    goalsSection(settings),
    contextSection(settings),
    targetsSection(targets),
    howToTalkSection(settings),
    lengthSection(settings),
  ]
    .filter((section) => section !== "")
    .join("\n\n");
}

export function openingInstruction(settings: Settings): string {
  const greeting = `Start the conversation now: greet them briefly as ${partnerName(settings)}`;
  if (settings.context.trim() === "") {
    return `${greeting}, then ask one easy everyday question to get things going.`;
  }
  return `${greeting}, then ask one easy question about today's topic or situation.`;
}
