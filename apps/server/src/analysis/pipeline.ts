import type { LanguageCode } from "@triolingo/shared/languages";
import type { MetricKey } from "@triolingo/shared/metrics";
import { effectivePartnerModel, savedPartnerModelSchema } from "@triolingo/shared/models";
import type { PatternNote } from "@triolingo/shared/patterns";
import type { PronunciationState } from "@triolingo/shared/pronunciation";
import type { Settings } from "@triolingo/shared/settings";
import { wavSamples } from "@triolingo/shared/wav";
import { asc, eq } from "drizzle-orm";
import type { Database, Transaction } from "../db/client";
import * as schema from "../db/schema";
import { knownFacts, saveMemories } from "../learning/memories";
import { knownPatterns, recordPatterns } from "../learning/patterns";
import { type ByModel, availableModels } from "../partners";
import { initialPronunciation, pronunciationMetrics } from "../pronunciation/state";
import { recordingPath } from "../recording";
import { fluencyMetrics, per100Words } from "./fluency";
import type { Reviewer } from "./review";
import { reviewInstructions, reviewMessage } from "./review-prompt";
import type { Transcriber } from "./transcribe";
import { dialogue } from "./transcript";
import { assignWords, type LiveTurn, mergeLearnerRuns, type TurnWords } from "./turns";
import { findSilences, trimToSpeech } from "./vad";
import type { Word } from "./words";

export type AnalysisDeps = {
  db: Database;
  dataDir: string;
  transcriber: Transcriber | null;
  reviewers: ByModel<Reviewer>;
};

type Conversation = {
  language: LanguageCode;
  settings: Settings;
  targets: PatternNote[];
  words: Word[] | null;
  pronunciation: PronunciationState | null;
};

type AnalysisChanges = Partial<typeof schema.analyses.$inferInsert>;

function findConversation(db: Database, sessionId: string): Conversation | undefined {
  return db
    .select({
      language: schema.sessions.language,
      settings: schema.sessions.settings,
      targets: schema.sessions.targets,
      words: schema.analyses.words,
      pronunciation: schema.analyses.pronunciation,
    })
    .from(schema.analyses)
    .innerJoin(schema.sessions, eq(schema.sessions.id, schema.analyses.sessionId))
    .where(eq(schema.analyses.sessionId, sessionId))
    .get();
}

function conversationTurns(db: Database, sessionId: string): LiveTurn[] {
  return db
    .select({
      speaker: schema.turns.speaker,
      text: schema.turns.text,
      startMs: schema.turns.startMs,
      endMs: schema.turns.endMs,
    })
    .from(schema.turns)
    .where(eq(schema.turns.sessionId, sessionId))
    .orderBy(asc(schema.turns.atMs), asc(schema.turns.id))
    .all();
}

export function turnsWithWords(
  db: Database,
  sessionId: string,
  words: Word[],
): { turns: LiveTurn[]; turnWords: TurnWords[] } {
  const turns = mergeLearnerRuns(conversationTurns(db, sessionId));
  const learnerTurns = turns.filter(({ speaker }) => speaker === "learner");
  return { turns, turnWords: assignWords(words, learnerTurns) };
}

function updateAnalysis(
  db: Database | Transaction,
  sessionId: string,
  changes: AnalysisChanges,
): boolean {
  const updated = db
    .update(schema.analyses)
    .set(changes)
    .where(eq(schema.analyses.sessionId, sessionId))
    .returning({ sessionId: schema.analyses.sessionId })
    .get();
  return updated !== undefined;
}

function currentPronunciation(tx: Transaction, sessionId: string): PronunciationState | null {
  const analysis = tx
    .select({ pronunciation: schema.analyses.pronunciation })
    .from(schema.analyses)
    .where(eq(schema.analyses.sessionId, sessionId))
    .get();
  return analysis?.pronunciation ?? null;
}

async function transcribeRecording(
  { db, dataDir, transcriber }: AnalysisDeps,
  sessionId: string,
  language: LanguageCode,
): Promise<Word[]> {
  if (transcriber === null) {
    throw new Error("DEEPGRAM_API_KEY is not set");
  }
  updateAnalysis(db, sessionId, { status: "transcribing" });
  const recording = await Bun.file(recordingPath(dataDir, sessionId)).bytes();
  const heard = await transcriber.transcribe(recording, language);
  return trimToSpeech(heard, findSilences(wavSamples(recording)));
}

function reviewerFor(reviewers: ByModel<Reviewer>, settings: Settings): Reviewer {
  const saved = savedPartnerModelSchema.parse(settings.partnerModel);
  const reviewer = reviewers[effectivePartnerModel(saved, availableModels(reviewers))];
  if (reviewer === null) {
    throw new Error("No model is available to write the feedback");
  }
  return reviewer;
}

export async function analyzeSession(deps: AnalysisDeps, sessionId: string): Promise<void> {
  const { db, reviewers } = deps;
  const conversation = findConversation(db, sessionId);
  if (conversation === undefined) {
    return;
  }
  const { language, settings, targets } = conversation;
  const words = conversation.words ?? (await transcribeRecording(deps, sessionId, language));
  const { turns, turnWords } = turnsWithWords(db, sessionId, words);
  const pronunciation =
    conversation.pronunciation ?? initialPronunciation(language, settings, turnWords);
  if (!updateAnalysis(db, sessionId, { status: "reviewing", words, pronunciation })) {
    return;
  }
  const reviewer = reviewerFor(reviewers, settings);
  const fluency = fluencyMetrics(
    turnWords.map((turn) => turn.words),
    language,
  );
  const review = await reviewer.review({
    system: reviewInstructions(settings),
    message: reviewMessage({
      settings,
      dialogue: dialogue(turns, turnWords, settings.partnerName),
      knownPatterns: knownPatterns(db, sessionId),
      knownFacts: knownFacts(db, sessionId),
      targets,
    }),
  });
  const noticeableMistakes = review.mistakes.filter(({ severity }) => severity !== "low");
  db.transaction((tx) => {
    const metrics: Record<MetricKey, number | null> = {
      ...fluency.metrics,
      errors: per100Words(noticeableMistakes.length, fluency.wordCount),
      ...pronunciationMetrics(currentPronunciation(tx, sessionId), fluency.wordCount),
    };
    updateAnalysis(tx, sessionId, {
      status: "done",
      speakingMs: fluency.speakingMs,
      metrics,
      review,
    });
    recordPatterns(tx, sessionId, review);
    saveMemories(tx, sessionId, review);
  });
}
