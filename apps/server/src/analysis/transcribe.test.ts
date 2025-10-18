import { expect, test } from "bun:test";
import { encodeWav, recordingSampleRate } from "@triolingo/shared/wav";
import recordedReply from "./nova3.fixture.json";
import { createTranscriber } from "./transcribe";

const recording = await encodeWav([Int16Array.of(0, 1200, -1200)], recordingSampleRate).bytes();

function fakeDeepgram(response: Response) {
  const requests: { url: string; init: RequestInit }[] = [];
  const transcriber = createTranscriber("deepgram-key", (url, init) => {
    requests.push({ url, init });
    return Promise.resolve(response);
  });
  return { transcriber, requests };
}

test("an English recording is posted to nova-3 with the key, asking for hesitation sounds", async () => {
  const { transcriber, requests } = fakeDeepgram(Response.json(recordedReply));

  await transcriber.transcribe(recording, "en");

  expect(requests).toEqual([
    {
      url: "https://api.deepgram.com/v1/listen?model=nova-3&language=en&punctuate=true&filler_words=true&numerals=false",
      init: {
        method: "POST",
        headers: { Authorization: "Token deepgram-key", "Content-Type": "audio/wav" },
        body: recording,
        signal: expect.any(AbortSignal),
      },
    },
  ]);
});

test("the recorded reply becomes words in whole milliseconds with the hesitation sounds marked", async () => {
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
  expect(words.at(-1)).toEqual({
    text: "expensive",
    display: "expensive.",
    startMs: 9360,
    endMs: 10160,
    confidence: 0.9338379,
    filler: false,
  });
  const fillers = words.filter(({ filler }) => filler);
  expect(fillers.map(({ display, startMs, endMs }) => ({ display, startMs, endMs }))).toEqual([
    { display: "uh,", startMs: 2000, endMs: 2320 },
    { display: "uh,", startMs: 5280, endMs: 5600 },
    { display: "um,", startMs: 7200, endMs: 7520 },
    { display: "um,", startMs: 9120, endMs: 9360 },
  ]);
});

test("a German recording doesn't ask for hesitation sounds and keeps er as a word", async () => {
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
  expect(words).toEqual([
    { text: "er", display: "Er", startMs: 240, endMs: 400, confidence: 0.97, filler: false },
    { text: "kommt", display: "kommt.", startMs: 400, endMs: 800, confidence: 0.99, filler: false },
  ]);
});

test("a failed transcription rejects with the response status", () => {
  const { transcriber } = fakeDeepgram(new Response(null, { status: 401 }));

  expect(transcriber.transcribe(recording, "en")).rejects.toEqual(
    new Error("Deepgram transcription failed with status 401"),
  );
});
