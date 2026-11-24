import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import type { Health } from "@triolingo/shared/health";
import { defaultSettings } from "@triolingo/shared/settings";
import { afterEach, expect, test, vi } from "vitest";
import { serve } from "../api/test-fetch";
import { testHealth } from "../api/test-health";
import { FeedbackSection } from "./FeedbackSection";

const help =
  "After English conversations, this computer listens again for sounds that came out differently. Needs a browser with WebGPU, like Chrome.";
const missing = { pronunciationModel: false };
const startButton = /^(Try again|Download it now)$/;

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderSection(pronunciationCheck = true) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<FeedbackSection settings={{ ...defaultSettings, pronunciationCheck }} save={vi.fn()} />, {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
}

function findSwitch(description: string) {
  return screen.findByRole("switch", { name: "Check my pronunciation", description });
}

test.each<[string, Partial<Health>, boolean, string, string | null]>([
  ["installed", {}, true, help, null],
  [
    "missing and the check is off",
    missing,
    false,
    `${help} Turning it on downloads its 632 MB model once.`,
    null,
  ],
  [
    "missing and the check is on",
    missing,
    true,
    `${help} Its 632 MB model isn't installed yet.`,
    "Download it now",
  ],
  [
    "downloading",
    { ...missing, pronunciationModelDownload: { status: "downloading", percent: 40 } },
    true,
    `${help} Downloading its 632 MB model: 40%.`,
    null,
  ],
])("describes the model when it's %s", async (_, health, checkOn, description, button) => {
  serve({ "/api/health": () => Response.json(testHealth(health)) });
  renderSection(checkOn);

  await findSwitch(description);

  expect(screen.queryByRole("button", { name: startButton })?.textContent ?? null).toBe(button);
});

test("tries again after a failed download and shows the new one", async () => {
  let health = testHealth({
    ...missing,
    pronunciationModelDownload: { status: "failed", message: "fetch failed" },
  });
  const fetchMock = serve({
    "/api/health": () => Response.json(health),
    "/api/pronunciation/model": () => {
      health = testHealth({
        ...missing,
        pronunciationModelDownload: { status: "downloading", percent: 0 },
      });
      return new Response(null, { status: 202 });
    },
  });
  renderSection();
  await findSwitch(`${help} Its 632 MB model didn't download (fetch failed).`);

  await userEvent.click(screen.getByRole("button", { name: "Try again" }));

  await findSwitch(`${help} Downloading its 632 MB model: 0%.`);
  expect(fetchMock).toHaveBeenCalledWith("/api/pronunciation/model", { method: "POST" });
  expect(screen.queryByRole("button", { name: startButton })).toBeNull();
});

test("says so when the server can't start the download", async () => {
  serve({ "/api/health": () => Response.json(testHealth(missing)) });
  renderSection();

  await userEvent.click(await screen.findByRole("button", { name: "Download it now" }));

  expect((await screen.findByRole("alert")).textContent).toBe(
    "Couldn't reach the server to start the download.",
  );
});
