import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import type { Health } from "@triolingo/shared/health";
import type { Report as ReportData } from "@triolingo/shared/report";
import { afterEach, expect, test, vi } from "vitest";
import { serve } from "../api/test-fetch";
import { PronunciationSection } from "./PronunciationSection";
import { Report } from "./Report";
import { sampleCheck, sampleReport } from "./test-report";

type Pronunciation = NonNullable<ReportData["pronunciation"]>;

const setupLine =
  "Your pronunciation will be checked once the pronunciation model is installed: run bun run setup:model in the triolingo folder, then reload this page.";
const backgroundLine =
  "Your pronunciation check runs in the background on this computer and shows up here when it's done.";
const mistakeQuote = "Last year I work on a big website";
const checkedReport = { ...sampleReport, pronunciation: sampleCheck };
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
  return () =>
    Response.json({
      status: "ok",
      keys: { anthropic: true, deepgram: true },
      pronunciationModel,
    } satisfies Health);
}

async function renderWaitingCheck(answer: () => Response) {
  vi.useFakeTimers();
  serve({ "/api/health": answer });
  renderSection({ status: "pending" });
  await act(() => vi.advanceTimersByTimeAsync(1_000));
}

function headings(level: number) {
  return screen.queryAllByRole("heading", { level }).map((heading) => heading.textContent);
}

function lineWith(text: string) {
  return screen.getByText(text).closest("p")?.textContent;
}

test("puts the pronunciation check between the better phrasing and the numbers", () => {
  render(<Report report={checkedReport} />);

  expect(headings(2)).toEqual([
    "What went well",
    "What to work on",
    "Mistakes",
    "Say it more naturally",
    "Pronunciation",
    "Your numbers",
    "Next time",
  ]);
});

test("shows how many sounds came out right and what stood out", () => {
  renderSection(sampleCheck);

  expect(screen.queryByText("87.5% of the 160 sounds checked came out right.")).not.toBeNull();
  expect(screen.queryByText("Nothing stood out this time.")).toBeNull();
  expect(headings(3)).toEqual([
    "Sounds that came out differently",
    "Weak syllables said in full",
    "Hard to make out",
  ]);
  expect(lineWith("th as in think sounds like s")).toBe("th as in think sounds like s · 3 times");
  expect(lineWith("w as in want sounds like v")).toBe("w as in want sounds like v · twice");
  for (const { tip } of sampleCheck.sounds) {
    expect(lineWith(tip)).toBe(`Tip: ${tip}`);
  }
  expect(screen.queryByText("photOgrapher")).not.toBeNull();
  expect(screen.queryByRole("button", { name: "Play “photographer”" })).not.toBeNull();
  expect(screen.queryByText("museum")).not.toBeNull();
});

test("plays a word through the page's one player, stopping the mistake's clip", async () => {
  const sources: string[] = [];
  vi.stubGlobal(
    "Audio",
    class extends EventTarget {
      constructor(src: string) {
        super();
        sources.push(src);
      }

      play() {
        return Promise.resolve();
      }

      pause() {}
    },
  );
  const user = userEvent.setup();
  render(<Report report={checkedReport} />);

  await user.click(screen.getByRole("button", { name: `Play “${mistakeQuote}”` }));
  await user.click(screen.getByRole("button", { name: "Play “think”" }));

  expect(sources.at(-1)).toBe(
    `/api/sessions/${sampleReport.sessionId}/audio?startMs=27160&endMs=27710`,
  );
  const stopping = screen.getAllByRole("button", { name: /^Stop/ });
  expect(stopping.map((button) => button.getAttribute("aria-label"))).toEqual(["Stop “think”"]);
  expect(screen.queryByRole("button", { name: `Play “${mistakeQuote}”` })).not.toBeNull();
});

test("says when there wasn't enough clear speech to check", () => {
  renderSection({ ...sampleCheck, ...nothingFound, correctPct: null, phonesChecked: 0 });

  expect(
    screen.queryByText("There wasn't enough clear speech to check your sounds this time."),
  ).not.toBeNull();
  expect(screen.queryByText("Nothing stood out this time.")).toBeNull();
  expect(headings(3)).toEqual([]);
});

test("says nothing stood out when every checked sound came out right", () => {
  renderSection({ ...sampleCheck, ...nothingFound, correctPct: 100, phonesChecked: 1_204 });

  expect(screen.queryByText("100% of the 1,204 sounds checked came out right.")).not.toBeNull();
  expect(screen.queryByText("Nothing stood out this time.")).not.toBeNull();
});

test("says how to install the pronunciation model while a check waits for it", async () => {
  await renderWaitingCheck(health(false));

  const command = screen.getByRole("code");
  expect(command.textContent).toBe("bun run setup:model");
  expect(command.closest("p")?.textContent).toBe(setupLine);
});

test("says a waiting check runs in the background once the model is installed", async () => {
  await renderWaitingCheck(health(true));

  expect(screen.queryByText(backgroundLine)).not.toBeNull();
});

test("says a waiting check runs in the background when the server can't say if the model is there", async () => {
  await renderWaitingCheck(() => Response.json({ error: "Something went wrong" }, { status: 500 }));

  expect(screen.queryByText(backgroundLine)).not.toBeNull();
});

test("says the check needs WebGPU without asking the server about the model", () => {
  const fetchMock = serve({});
  renderSection({ status: "unavailable", reason: "webgpu" });

  expect(
    screen.queryByText(
      "Your pronunciation couldn't be checked: the check needs a browser with WebGPU, such as Chrome.",
    ),
  ).not.toBeNull();
  expect(fetchMock).not.toHaveBeenCalled();
});

test("announces in the same live region when a waiting check is done", () => {
  serve({ "/api/health": health(true) });
  const { rerender } = renderSection({ status: "pending" });
  const liveRegion = screen.getByText(backgroundLine).closest("[aria-live=polite]");
  expect(liveRegion?.textContent).toBe(backgroundLine);

  rerender(section(sampleCheck));

  expect(liveRegion?.textContent).toBe("Your pronunciation check is ready.");
});
