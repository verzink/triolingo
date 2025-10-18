import { type LanguageCode, languages } from "@triolingo/shared/languages";
import * as z from "zod";
import { isFiller, type Word } from "./words";

export type Transcriber = {
  transcribe: (recording: Uint8Array, language: LanguageCode) => Promise<Word[]>;
};

const transcriptionTimeoutMs = 300_000;
const secondMs = 1000;

const listenReplySchema = z.object({
  results: z.object({
    channels: z.array(
      z.object({
        alternatives: z.array(
          z.object({
            words: z.array(
              z.object({
                word: z.string(),
                start: z.number(),
                end: z.number(),
                confidence: z.number(),
                punctuated_word: z.string(),
              }),
            ),
          }),
        ),
      }),
    ),
  }),
});

type ListenReply = z.infer<typeof listenReplySchema>;

function listenUrl(language: LanguageCode): string {
  const query = new URLSearchParams({
    model: "nova-3",
    language,
    punctuate: "true",
    filler_words: String(languages[language].fillerWords),
    numerals: "false",
  });
  return `https://api.deepgram.com/v1/listen?${query.toString()}`;
}

function wordsIn(reply: ListenReply, language: LanguageCode): Word[] {
  const words = reply.results.channels.at(0)?.alternatives.at(0)?.words ?? [];
  return words.map(({ word, punctuated_word, start, end, confidence }) => ({
    text: word,
    display: punctuated_word,
    startMs: Math.round(start * secondMs),
    endMs: Math.round(end * secondMs),
    confidence,
    filler: isFiller(word, language),
  }));
}

export function createTranscriber(
  apiKey: string,
  fetchListen: (url: string, init: RequestInit) => Promise<Response> = fetch,
): Transcriber {
  return {
    transcribe: async (recording, language) => {
      const response = await fetchListen(listenUrl(language), {
        method: "POST",
        headers: { Authorization: `Token ${apiKey}`, "Content-Type": "audio/wav" },
        body: recording,
        signal: AbortSignal.timeout(transcriptionTimeoutMs),
      });
      if (!response.ok) {
        throw new Error(`Deepgram transcription failed with status ${response.status}`);
      }
      return wordsIn(listenReplySchema.parse(await response.json()), language);
    },
  };
}
