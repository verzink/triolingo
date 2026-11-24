import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import type { Health } from "@triolingo/shared/health";
import type { Report as ReportData } from "@triolingo/shared/report";
import { afterEach, expect, test, vi } from "vitest";
import { serve } from "../api/test-fetch";
import { testHealth } from "../api/test-health";
import { PronunciationSection } from "./PronunciationSection";
import { Report } from "./Report";
import { sampleCheck, sampleReport } from "./test-report";

type Pronunciation = NonNullable<ReportData["pronunciation"]>;

const background = /^The check runs in the background/;
const nothingFound = { sounds: [], unreduced: [], unclear: [] };

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function section(pronunciation: Pronunciation) {
  return (
    <PronunciationSection
      sessionId={sampleReport.sessionId}
      pronunciation={pronunciation}
      player={{ playing: null, toggle: vi.fn() }}
    />
  );
}

function renderSection(pronunciation: Pronunciation) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(section(pronunciation), {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
}

function health(pronunciationModel: boolean) {
  return () => Response.json(testHealth({ pronunciationModel }));
}

function download(state: NonNullable<Health["pronunciationModelDownload"]>) {
  return () =>
    Response.json(testHealth({ pronunciationModel: false, pronunciationModelDownload: state }));
}

async function renderWaitingCheck(answer: () => Response) {
  vi.useFakeTimers();
  serve({ "/api/health": answer });
  renderSection({ status: "pending" });
  await act(() => vi.advanceTimersByTimeAsync(1_000));
}

function lineWith(text: string) {
  return screen.getByText(text).closest("p")?.textContent;
}

test("groups what stood out, with a tip for each sound", () => {
  renderSection(sampleCheck);

  expect(screen.queryByText("87.5% of the 160 sounds checked came out right.")).not.toBeNull();
  expect(screen.queryByText("Nothing stood out this time.")).toBeNull();
  const groups = screen.getAllByRole("heading", { level: 3 });
  expect(groups.map((heading) => heading.textContent)).toEqual([
    "Sounds that came out differently",
    "Weak syllables said in full",
    "Hard to make out",
  ]);
  expect(lineWith("th as in think sounds like s")).toBe("th as in think sounds like s · 3 times");
  for (const { tip } of sampleCheck.sounds) {
    expect(lineWith(tip)).toBe(`Tip: ${tip}`);
  }
  expect(screen.queryByText("photOgrapher")).not.toBeNull();
  expect(screen.queryByRole("button", { name: "Play “photographer”" })).not.toBeNull();
  expect(screen.queryByText("museum")).not.toBeNull();
});

test("plays one clip at a time across the report", async () => {
  vi.stubGlobal(
    "Audio",
    class extends EventTarget {
      play = () => Promise.resolve();
      pause() {}
    },
  );
  const user = userEvent.setup();
  render(<Report report={{ ...sampleReport, pronunciation: sampleCheck }} />);

  await user.click(screen.getByRole("button", { name: /^Play “Last year I work/ }));
  expect(screen.queryByRole("button", { name: /^Stop “Last year I work/ })).not.toBeNull();
  await user.click(screen.getByRole("button", { name: "Play “think”" }));

  const stopping = screen.getAllByRole("button", { name: /^Stop/ });
  expect(stopping.map((button) => button.getAttribute("aria-label"))).toEqual(["Stop “think”"]);
});

test("says when there wasn't enough clear speech to check", () => {
  renderSection({ ...sampleCheck, ...nothingFound, correctPct: null, phonesChecked: 0 });

  expect(screen.queryByText(/wasn't enough clear speech/)).not.toBeNull();
  expect(screen.queryByText("Nothing stood out this time.")).toBeNull();
});

test("says nothing stood out when every sound came out right", () => {
  renderSection({ ...sampleCheck, ...nothingFound, correctPct: 100, phonesChecked: 1_204 });

  expect(screen.queryByText("100% of the 1,204 sounds checked came out right.")).not.toBeNull();
  expect(screen.queryByText("Nothing stood out this time.")).not.toBeNull();
  expect(screen.queryAllByRole("heading", { level: 3 })).toEqual([]);
});

test("offers to download a missing model while a check waits for it", async () => {
  await renderWaitingCheck(health(false));

  expect(
    screen.queryByText("The check starts once the pronunciation model is installed."),
  ).not.toBeNull();
  expect(screen.queryByRole("button", { name: "Download it now" })).not.toBeNull();
  expect(screen.queryByText(background)).toBeNull();
});

test("shows how far the model download has got while a check waits for it", async () => {
  await renderWaitingCheck(download({ status: "downloading", percent: 40 }));

  expect(
    screen.queryByText("Downloading the pronunciation model. The check starts when it's done."),
  ).not.toBeNull();
  expect(screen.getByRole("progressbar", { name: "Pronunciation model" })).toHaveProperty(
    "value",
    40,
  );
  expect(screen.queryByRole("button")).toBeNull();
});

test("offers another try after the model download failed", async () => {
  await renderWaitingCheck(download({ status: "failed", message: "fetch failed" }));

  expect(
    screen.queryByText("The pronunciation model didn't download, so the check can't start."),
  ).not.toBeNull();
  expect(screen.queryByRole("button", { name: "Try again" })).not.toBeNull();
});

test.each([
  ["the model is installed", health(true)],
  ["the server can't say", () => Response.json({ error: "Oops" }, { status: 500 })],
])("a waiting check runs in the background when %s", async (_, answer) => {
  await renderWaitingCheck(answer);

  expect(screen.queryByText(background)).not.toBeNull();
});

test("says the check needs WebGPU without asking about the model", () => {
  const fetchMock = serve({});
  renderSection({ status: "unavailable", reason: "webgpu" });

  expect(screen.queryByText(/needs a browser with WebGPU/)).not.toBeNull();
  expect(fetchMock).not.toHaveBeenCalled();
});

test("announces in the same live region when a waiting check is done", () => {
  serve({ "/api/health": health(true) });
  const { rerender } = renderSection({ status: "pending" });
  const liveRegion = screen.getByText(background).closest("[aria-live=polite]");

  rerender(section(sampleCheck));

  expect(liveRegion?.textContent).toBe("Your pronunciation check is ready.");
});
