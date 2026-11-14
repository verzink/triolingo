import type { SessionStart } from "@triolingo/shared/session";
import { afterEach, describe, expect, test, vi } from "vitest";
import { createSession, endSession, interruptReply, retryAnalysis, snippetUrl } from "./sessions";

const session: SessionStart = {
  id: "8d3f1a62-5c7e-4b90-a2d4-6e1f0b9c3a75",
  practiceLanguage: "fr",
  flux: { model: "flux-general-multi", languageHint: "fr", eotThreshold: 0.8, eotTimeoutMs: 7000 },
  tts: { voice: "aura-2-agathe-fr", speed: null },
  sessionMinutes: 10,
  firstSpeaker: "partner",
  partnerName: "Camille",
};

const recording = new Blob([new Uint8Array(44)], { type: "audio/wav" });

const { signal } = new AbortController();

afterEach(() => {
  vi.restoreAllMocks();
});

function respondWith(response: Response) {
  return vi.spyOn(globalThis, "fetch").mockResolvedValue(response);
}

test("createSession POSTs without a body and returns the session", async () => {
  const fetchSpy = respondWith(Response.json(session, { status: 201 }));

  await expect(createSession(signal)).resolves.toEqual(session);
  expect(fetchSpy).toHaveBeenCalledWith("/api/sessions", { method: "POST", signal });
});

test("interruptReply POSTs the heard text as JSON", async () => {
  const fetchSpy = respondWith(new Response(null, { status: 204 }));

  await expect(interruptReply(session.id, "Bien sûr, on peut", signal)).resolves.toBeUndefined();
  expect(fetchSpy).toHaveBeenCalledWith(`/api/sessions/${session.id}/interrupt`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: '{"spokenText":"Bien sûr, on peut"}',
    signal,
  });
});

describe("endSession", () => {
  test("uploads the recording as WAV", async () => {
    const fetchSpy = respondWith(Response.json({ kept: true }));

    await expect(endSession(session.id, recording, signal)).resolves.toEqual({ kept: true });
    expect(fetchSpy).toHaveBeenCalledWith(`/api/sessions/${session.id}/end`, {
      method: "POST",
      headers: { "Content-Type": "audio/wav" },
      body: recording,
      signal,
    });
  });

  test("a session that is already gone counts as not kept", async () => {
    respondWith(Response.json({ error: "Not found" }, { status: 404 }));

    await expect(endSession(session.id, recording, signal)).resolves.toEqual({ kept: false });
  });

  test("throws any other error", async () => {
    respondWith(Response.json({ error: "Bad recording" }, { status: 400 }));

    await expect(endSession(session.id, recording, signal)).rejects.toMatchObject({ status: 400 });
  });
});

test("retryAnalysis POSTs the retry and returns the new state", async () => {
  const fetchSpy = respondWith(Response.json({ status: "queued" }, { status: 202 }));

  await expect(retryAnalysis(session.id)).resolves.toEqual({ status: "queued" });
  expect(fetchSpy).toHaveBeenCalledWith(`/api/sessions/${session.id}/analysis/retry`, {
    method: "POST",
  });
});

test("snippetUrl asks for that stretch of audio", () => {
  expect(snippetUrl(session.id, { startMs: 41_200, endMs: 43_900 })).toBe(
    `/api/sessions/${session.id}/audio?startMs=41200&endMs=43900`,
  );
});
