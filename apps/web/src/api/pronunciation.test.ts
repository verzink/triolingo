import type { Health } from "@triolingo/shared/health";
import type { PendingCheck, PronunciationOutcome } from "@triolingo/shared/pronunciation";
import { afterEach, expect, test, vi } from "vitest";
import { ApiError } from "./client";
import { modelInstalled, pendingChecks, savePronunciation } from "./pronunciation";
import { serve } from "./test-fetch";

const sessionId = "3c9e7a14-2b6d-4f80-9e1a-5d7c0b2f4e68";
const savePath = `/api/sessions/${sessionId}/pronunciation`;

const waiting: PendingCheck = {
  sessionId,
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

const outcome: PronunciationOutcome = { status: "unavailable", reason: "webgpu" };

afterEach(() => {
  vi.unstubAllGlobals();
});

function health(pronunciationModel: boolean): Health {
  return { status: "ok", keys: { anthropic: true, deepgram: true }, pronunciationModel };
}

test("tells from the health check whether the pronunciation model is installed", async () => {
  serve({ "/api/health": () => Response.json(health(true)) });
  await expect(modelInstalled()).resolves.toBe(true);

  serve({ "/api/health": () => Response.json(health(false)) });
  await expect(modelInstalled()).resolves.toBe(false);
});

test("lists the conversations waiting for a pronunciation check", async () => {
  serve({ "/api/pronunciation/pending": () => Response.json([waiting]) });

  await expect(pendingChecks()).resolves.toEqual([waiting]);
});

test("saving an outcome puts it on the conversation as JSON", async () => {
  const fetchMock = serve({ [savePath]: () => new Response(null, { status: 204 }) });

  await expect(savePronunciation(sessionId, outcome)).resolves.toBeUndefined();
  expect(fetchMock).toHaveBeenCalledWith(savePath, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: '{"status":"unavailable","reason":"webgpu"}',
  });
});

test.each([
  [404, "Not found"],
  [409, "This conversation isn't waiting for a pronunciation check"],
])("saving counts a %i as settled", async (status, error) => {
  serve({ [savePath]: () => Response.json({ error }, { status }) });

  await expect(savePronunciation(sessionId, outcome)).resolves.toBeUndefined();
});

test("saving throws the server's error for any other failure", async () => {
  serve({ [savePath]: () => Response.json({ error: "Something went wrong" }, { status: 500 }) });

  await expect(savePronunciation(sessionId, outcome)).rejects.toThrow(
    new ApiError(500, "Something went wrong"),
  );
});
