import type { Page } from "@playwright/test";
import type { SessionStart } from "@triolingo/shared/session";

type Upload = { method: string; contentType: string | null; body: Buffer | null };

const session = {
  id: "5b2f0c8e-3d41-4a7b-9e16-0f8a2c4d6b13",
  practiceLanguage: "en",
  flux: { model: "flux-general-en", languageHint: null, eotThreshold: 0.8, eotTimeoutMs: 7000 },
  tts: { voice: "aura-2-thalia-en", speed: 1 },
  sessionMinutes: 10,
  firstSpeaker: "learner",
  partnerName: "Alex",
} satisfies SessionStart;

export async function mockBackend(
  page: Page,
  { startFails = false, kept = true, uploadFailsOnce = false } = {},
) {
  const uploads: Upload[] = [];

  await page.route("**/api/**", (route) => route.abort());
  await page.route("**/api/sessions", (route) =>
    startFails ? route.abort() : route.fulfill({ status: 201, json: session }),
  );
  await page.route("**/api/sessions/*/end", async (route) => {
    const request = route.request();
    uploads.push({
      method: request.method(),
      contentType: await request.headerValue("content-type"),
      body: request.postDataBuffer(),
    });
    return uploadFailsOnce && uploads.length === 1
      ? route.abort()
      : route.fulfill({ json: { kept } });
  });
  await page.routeWebSocket(
    (url) => url.pathname === "/api/deepgram/listen",
    (flux) => flux.send(JSON.stringify({ type: "Connected" })),
  );
  await page.routeWebSocket(
    (url) => url.pathname === "/api/deepgram/speak",
    (aura) => aura.send(JSON.stringify({ type: "Metadata" })),
  );

  return { uploads };
}
