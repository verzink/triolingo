import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import type { Health } from "@triolingo/shared/health";
import { defaultSettings, type Settings } from "@triolingo/shared/settings";
import { afterEach, expect, test, vi } from "vitest";
import { healthQuery } from "../api/queries";
import { serve } from "../api/test-fetch";
import { allAvailable, testHealth } from "../api/test-health";
import { ModelSection } from "./ModelSection";

vi.mock("./useSnowCanvas", () => ({ useSnowCanvas: () => undefined }));

vi.mock("../motion", () => ({ useReducedMotion: () => false }));

const tiles = [
  ["Gemini 4 Carbon", "Smartest Coming soon"],
  ["GPT-6.2 Astra", "Optimal"],
  ["Claude Sonnet 5.5", "Fastest"],
] as const;

const withoutAstra: Health["models"] = { ...allAvailable, "gpt-6-astra": false };

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function serveModels(models: Health["models"]) {
  serve({ "/api/health": () => Response.json(testHealth({ models })) });
}

function renderSection(settings: Partial<Settings> = {}) {
  const save = vi.fn();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<ModelSection settings={{ ...defaultSettings, ...settings }} save={save} />, {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
  return { save, client };
}

function radio(name: string) {
  return screen.getByRole("radio", { name });
}

test("lists the models smartest first, each with its note", () => {
  serveModels(allAvailable);
  renderSection();

  expect(
    screen.queryByRole("region", {
      name: "Model",
      description: "The AI that talks with you and writes your feedback. Smartest first.",
    }),
  ).not.toBeNull();
  expect(screen.getAllByRole("radio")).toEqual(tiles.map(([name]) => radio(name)));
  for (const [name, description] of tiles) {
    expect(screen.queryByRole("radio", { name, description })).not.toBeNull();
  }
  expect(screen.getByRole("radio", { checked: true })).toBe(radio("GPT-6.2 Astra"));
});

test("shows Gemini 4 Carbon as coming soon, and it can't be picked", async () => {
  serveModels(allAvailable);
  const { save } = renderSection();
  const gemini = radio("Gemini 4 Carbon");

  await userEvent.click(screen.getByText("Gemini 4 Carbon"));

  expect(gemini).toHaveProperty("disabled", true);
  expect(gemini).toHaveProperty("checked", false);
  expect(save).not.toHaveBeenCalled();
});

test("saves the model picked", async () => {
  serveModels(allAvailable);
  const { save } = renderSection();

  await userEvent.click(screen.getByText("Claude Sonnet 5.5"));

  expect(save).toHaveBeenCalledExactlyOnceWith({ partnerModel: "claude-sonnet-5-5" });
});

test("greys out a model without its key", async () => {
  serveModels(withoutAstra);
  const { save } = renderSection();
  const astra = radio("GPT-6.2 Astra");

  await vi.waitFor(() => expect(astra).toHaveProperty("disabled", true));
  await userEvent.click(screen.getByText("GPT-6.2 Astra"));

  expect(screen.queryByRole("radio", { description: "Temporarily unavailable" })).toBe(astra);
  expect(save).not.toHaveBeenCalled();
});

test("checks the stand-in for an unavailable saved model and says why", async () => {
  serveModels(withoutAstra);
  renderSection({ partnerModel: "gpt-6-astra" });
  const note = "GPT-6.2 Astra is temporarily unavailable, so Claude Sonnet 5.5 takes its place.";

  await screen.findByText(note);

  expect(screen.getByRole("radio", { checked: true })).toBe(
    screen.getByRole("radio", { name: "Claude Sonnet 5.5", description: `Fastest ${note}` }),
  );
});

test("keeps every model open while the health check fails", async () => {
  serve({ "/api/health": () => Response.json({ error: "Down" }, { status: 500 }) });
  const { client } = renderSection({ partnerModel: "gpt-6-astra" });

  await vi.waitFor(() => expect(client.getQueryState(healthQuery.queryKey)?.status).toBe("error"));

  expect(screen.queryByText(/temporarily unavailable/i)).toBeNull();
  expect(screen.getAllByRole("radio").filter((input) => input.hasAttribute("disabled"))).toEqual([
    radio("Gemini 4 Carbon"),
  ]);
  expect(screen.getByRole("radio", { checked: true })).toBe(radio("GPT-6.2 Astra"));
});
