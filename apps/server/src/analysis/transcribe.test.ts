import { describe, expect, test } from "bun:test";
import { encodeWav, recordingSampleRate } from "@triolingo/shared/wav";
import { createTranscriber } from "./transcribe";
import recordedReply from "./transcribe.fixture.json";

const recording = await encodeWav([Int16Array.of(0, 1200, -1200)], recordingSampleRate).bytes();

function fakeDeepgram(response: Response) {
  const requests: { url: string; init: BunFetchRequestInit }[] = [];
  const transcriber = createTranscriber("deepgram-key", (url, init) => {
    requests.push({ url, init });
    return Promise.resolve(response);
  });
  return { transcriber, requests };
}

describe("createTranscriber", () => {
  test("posts the recording to nova-3 with the key", async () => {
    const { transcriber, requests } = fakeDeepgram(Response.json(recordedReply));

    await transcriber.transcribe(recording, "en");

    expect(requests).toEqual([
      {
        url: "https://api.deepgram.com/v1/listen?model=nova-3&language=en&punctuate=true&filler_words=true&numerals=false",
        init: {
          method: "POST",
          headers: { Authorization: "Token deepgram-key", "Content-Type": "audio/wav" },
          body: recording,
          timeout: 300_000,
        },
      },
    ]);
  });

  test("converts the recorded reply to words in whole milliseconds", async () => {
    const { transcriber } = fakeDeepgram(Response.json(recordedReply));

    const words = await transcriber.transcribe(recording, "en");

    expect(words).toHaveLength(26);
    expect(words.at(0)).toEqual({
      text: "so",
      display: "So",
      startMs: 0,
      endMs: 720,
      confidence: 0.5800781,
      filler: false,
    });
  });

  test("marks hesitation sounds as fillers", async () => {
    const { transcriber } = fakeDeepgram(Response.json(recordedReply));

    const words = await transcriber.transcribe(recording, "en");

    const fillers = words.filter(({ filler }) => filler);
    expect(fillers.map(({ display, startMs }) => [display, startMs])).toEqual([
      ["uh,", 2000],
      ["uh,", 5280],
      ["um,", 7200],
      ["um,", 9120],
    ]);
  });

  test("in German, er stays a word", async () => {
    const germanWords = [
      { word: "er", start: 0.24, end: 0.4, confidence: 0.97, punctuated_word: "Er" },
      { word: "kommt", start: 0.4, end: 0.8, confidence: 0.99, punctuated_word: "kommt." },
    ];
    const { transcriber, requests } = fakeDeepgram(
      Response.json({ results: { channels: [{ alternatives: [{ words: germanWords }] }] } }),
    );

    const words = await transcriber.transcribe(recording, "de");

    expect(requests.map(({ url }) => url)).toEqual([
      "https://api.deepgram.com/v1/listen?model=nova-3&language=de&punctuate=true&filler_words=false&numerals=false",
    ]);
    expect(words.map(({ text, filler }) => [text, filler])).toEqual([
      ["er", false],
      ["kommt", false],
    ]);
  });

  test("rejects with the response status", async () => {
    const { transcriber } = fakeDeepgram(new Response(null, { status: 401 }));

    expect(transcriber.transcribe(recording, "en")).rejects.toEqual(
      new Error("Deepgram transcription failed with status 401"),
    );
  });
});
