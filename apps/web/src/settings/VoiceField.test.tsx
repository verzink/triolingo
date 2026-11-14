import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { defaultSettings } from "@triolingo/shared/settings";
import type { Voice } from "@triolingo/shared/voices";
import type { ReactNode } from "react";
import { afterEach, expect, test, vi } from "vitest";
import { serve } from "../api/test-fetch";
import { PartnerSection } from "./PartnerSection";
import { VoiceField } from "./VoiceField";

const voice = (name: string, sampled = true): Voice => {
  const id = `aura-2-${name.toLowerCase()}-es`;
  return {
    id,
    name,
    accent: sampled ? "Peninsular" : null,
    sampleUrl: sampled ? `https://samples.test/${id}.wav` : null,
    gender: "feminine",
  };
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function serveSpanishVoices() {
  serve({
    "/api/voices?language=es": () =>
      Response.json([voice("Alvaro"), voice("Diana"), voice("Sirio", false)]),
  });
}

function stubAudio() {
  const paused = vi.fn();
  vi.stubGlobal(
    "Audio",
    class extends EventTarget {
      play() {
        return Promise.resolve();
      }

      pause() {
        paused();
      }
    },
  );
  return paused;
}

function renderWithQueries(ui: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(ui, {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
}

function renderVoiceField(voiceId: string) {
  return renderWithQueries(<VoiceField language="es" voice={voiceId} onChange={vi.fn()} />);
}

test("lists the language's voices in the server's order", async () => {
  serveSpanishVoices();
  renderVoiceField("aura-2-diana-es");

  await screen.findByRole("combobox", {
    name: "Voice",
    description: "For Spanish. Each language keeps its own voice.",
  });
  expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual([
    "Alvaro · Peninsular",
    "Diana · Peninsular",
    "Sirio",
  ]);
  expect(screen.getByRole("option", { selected: true }).textContent).toBe("Diana · Peninsular");
});

test("offers a sample only for a voice that has one", async () => {
  serveSpanishVoices();
  const { rerender } = renderVoiceField("aura-2-diana-es");

  await screen.findByRole("button", { name: "Play a sample" });
  rerender(<VoiceField language="es" voice="aura-2-sirio-es" onChange={vi.fn()} />);

  expect(screen.queryByRole("button")).toBeNull();
});

test("says the voices are loading, then that they couldn't load", async () => {
  serve({ "/api/voices?language=es": () => Response.json({ error: "Down" }, { status: 502 }) });
  renderVoiceField("aura-2-diana-es");

  expect(screen.queryByText("Loading voices")).not.toBeNull();
  await screen.findByText(
    "Couldn't load the voices. Check your internet connection and reload the page.",
  );
});

test("stops the sample when another voice is chosen", async () => {
  const paused = stubAudio();
  serveSpanishVoices();
  const user = userEvent.setup();
  renderVoiceField("aura-2-diana-es");

  await user.click(await screen.findByRole("button", { name: "Play a sample" }));
  await user.selectOptions(screen.getByRole("combobox"), "Alvaro · Peninsular");

  expect(paused).toHaveBeenCalledOnce();
  expect(screen.queryByRole("button", { name: "Play a sample" })).not.toBeNull();
});

test("stops the sample when the practice language changes", async () => {
  const paused = stubAudio();
  serveSpanishVoices();
  const spanish = { ...defaultSettings, practiceLanguage: "es" as const };
  const { rerender } = renderWithQueries(<PartnerSection settings={spanish} save={vi.fn()} />);

  await userEvent.click(await screen.findByRole("button", { name: "Play a sample" }));
  rerender(<PartnerSection settings={{ ...spanish, practiceLanguage: "fr" }} save={vi.fn()} />);

  expect(paused).toHaveBeenCalledOnce();
});
