import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { defaultSettings } from "@triolingo/shared/settings";
import { afterEach, expect, test, vi } from "vitest";
import { serve } from "../api/test-fetch";
import { PartnerSection } from "./PartnerSection";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test("stops the sample when the practice language changes", async () => {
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
  serve({
    "/api/voices?language=en": () =>
      Response.json([
        {
          id: "aura-2-thalia-en",
          name: "Thalia",
          accent: "American",
          sampleUrl: "https://samples.test/aura-2-thalia-en.wav",
          gender: "feminine",
        },
      ]),
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { rerender } = render(<PartnerSection settings={defaultSettings} save={vi.fn()} />, {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });

  await userEvent.click(await screen.findByRole("button", { name: "Play a sample" }));
  rerender(
    <PartnerSection settings={{ ...defaultSettings, practiceLanguage: "fr" }} save={vi.fn()} />,
  );

  expect(paused).toHaveBeenCalledOnce();
});
