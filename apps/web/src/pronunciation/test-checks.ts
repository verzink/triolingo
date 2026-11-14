import type { PendingCheck, PronunciationOutcome } from "@triolingo/shared/pronunciation";

export const wordCheck: PendingCheck = {
  sessionId: "3c9e7a14-2b6d-4f80-9e1a-5d7c0b2f4e68",
  audioMs: 1300,
  turns: [
    {
      words: [
        {
          text: "we",
          display: "We",
          startMs: 500,
          endMs: 727,
          confidence: 0.98,
          filler: false,
          phones: [
            { symbol: "w", stress: 0 },
            { symbol: "iː", stress: 1 },
          ],
        },
      ],
    },
  ],
};

export function waitingCheck(sessionId: string): PendingCheck {
  return { sessionId, audioMs: 1000, turns: [] };
}

export const doneOutcome: PronunciationOutcome = {
  status: "done",
  result: {
    phonesChecked: 2,
    cleanPhones: ["iː"],
    correctPct: 50,
    sounds: [],
    unreduced: [],
    unreducedWords: 0,
    unclear: [],
  },
};

export const unavailableOutcome: PronunciationOutcome = { status: "unavailable", reason: "webgpu" };
