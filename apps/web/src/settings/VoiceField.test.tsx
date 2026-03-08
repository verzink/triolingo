import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import type { Voice } from "@triolingo/shared/voices";
import { afterEach, expect, test, vi } from "vitest";
import { serve } from "../api/test-fetch";
import { VoiceField } from "./VoiceField";

const voicesPath = "/api/voices?language=es";

const spanishVoices: Voice[] = [
  {
    id: "aura-2-alvaro-es",
    name: "Alvaro",
    accent: "Peninsular",
    sampleUrl: "https://samples.test/aura-2-alvaro-es.wav",
    gender: "masculine",
  },
  {
    id: "aura-2-diana-es",
    name: "Diana",
    accent: "Peninsular",
    sampleUrl: "https://samples.test/aura-2-diana-es.wav",
    gender: "feminine",
  },
  { id: "aura-2-sirio-es", name: "Sirio", accent: null, sampleUrl: null, gender: "masculine" },
];

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function serveSpanishVoices() {
  return serve({ [voicesPath]: () => Response.json(spanishVoices) });
}

function renderVoiceField(voice: string, onChange = vi.fn()) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<VoiceField language="es" voice={voice} onChange={onChange} />, {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
}

test("lists the voices of its language in the server's order with the saved one selected", async () => {
  const fetchMock = serveSpanishVoices();
  renderVoiceField("aura-2-diana-es");

  await screen.findByRole("combobox", {
    name: "Voice",
    description: "How your partner sounds in Spanish. Each language keeps its own voice.",
  });
  expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual([
    "Alvaro · Peninsular",
    "Diana · Peninsular",
    "Sirio",
  ]);
  expect(screen.getByRole("option", { selected: true }).textContent).toBe("Diana · Peninsular");
  expect(fetchMock.mock.calls.map(([path]) => path)).toEqual([voicesPath]);
});

test("hands back the id of the chosen voice", async () => {
  serveSpanishVoices();
  const onChange = vi.fn();
  renderVoiceField("aura-2-diana-es", onChange);

  await userEvent.selectOptions(
    await screen.findByRole("combobox", { name: "Voice" }),
    "Alvaro · Peninsular",
  );

  expect(onChange).toHaveBeenCalledExactlyOnceWith("aura-2-alvaro-es");
});

test("offers a sample only for a voice that has one", async () => {
  serveSpanishVoices();
  const { rerender } = renderVoiceField("aura-2-diana-es");

  await screen.findByRole("button", { name: "Play a sample" });
  rerender(<VoiceField language="es" voice="aura-2-sirio-es" onChange={vi.fn()} />);

  expect(screen.getByRole("option", { selected: true }).textContent).toBe("Sirio");
  expect(screen.queryByRole("button")).toBeNull();
});

test("says the voices are loading, then that they couldn't be loaded", async () => {
  serve({
    [voicesPath]: () => Response.json({ error: "Voice list unavailable" }, { status: 502 }),
  });
  renderVoiceField("aura-2-diana-es");

  expect(screen.queryByText("Loading voices")).not.toBeNull();
  await screen.findByText(
    "Couldn't load the voices. Check your internet connection and reload the page.",
  );
  expect(screen.queryByText("Loading voices")).toBeNull();
});

test("stops the sample when another voice is chosen", async () => {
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
  serveSpanishVoices();
  const user = userEvent.setup();
  renderVoiceField("aura-2-diana-es");

  await user.click(await screen.findByRole("button", { name: "Play a sample" }));
  expect(screen.queryByRole("button", { name: "Stop the sample" })).not.toBeNull();
  await user.selectOptions(screen.getByRole("combobox", { name: "Voice" }), "Alvaro · Peninsular");

  expect(paused).toHaveBeenCalledOnce();
  expect(screen.queryByRole("button", { name: "Play a sample" })).not.toBeNull();
});
