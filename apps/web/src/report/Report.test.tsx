import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { Report } from "./Report";
import { sampleCheck, sampleReport } from "./test-report";

afterEach(cleanup);

const sections = [
  "How the task went",
  "What went well",
  "What to work on",
  "Mistakes",
  "Say it more naturally",
  "Pronunciation",
  "Your numbers",
  "Next time",
];
const optional = ["How the task went", "Pronunciation"];

function sectionTitles() {
  return screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent);
}

function languageOf(text: string | RegExp) {
  return screen.getByText(text).closest("[lang]")?.getAttribute("lang") ?? null;
}

function cellsOf(measure: RegExp) {
  return within(screen.getByRole("row", { name: measure }))
    .getAllByRole("cell")
    .map((cell) => cell.textContent);
}

test("sections in order, pronunciation after the phrasing", () => {
  const contextFeedback = "You booked a table for four and asked about the vegetarian dishes.";
  render(<Report report={{ ...sampleReport, contextFeedback, pronunciation: sampleCheck }} />);

  expect(sectionTitles()).toEqual(sections);
  expect(screen.queryByText(contextFeedback)).not.toBeNull();
});

test.each(["", " \n "])("leaves out the optional sections for %j", (contextFeedback) => {
  render(<Report report={{ ...sampleReport, contextFeedback }} />);

  expect(sectionTitles()).toEqual(sections.filter((title) => !optional.includes(title)));
});

test("only Mistakes is left when every list is empty", () => {
  render(
    <Report
      report={{
        ...sampleReport,
        metrics: [],
        strengths: [],
        keyIssues: [],
        mistakes: [],
        betterPhrasing: [],
        nextFocus: [],
      }}
    />,
  );

  expect(sectionTitles()).toEqual(["Mistakes"]);
  expect(screen.queryByText("No mistakes worth mentioning this time.")).not.toBeNull();
});

test("tags only low-severity mistakes as minor", () => {
  const low = sampleReport.mistakes.map((mistake) => ({ ...mistake, severity: "low" as const }));
  render(<Report report={{ ...sampleReport, mistakes: [...sampleReport.mistakes, ...low] }} />);

  const minor = within(screen.getByRole("region", { name: "Mistakes" }))
    .getAllByRole("listitem")
    .map((item) => within(item).queryByText("minor") !== null);
  expect(minor).toEqual([false, false, true, true]);
});

test("feedback and quotes carry their own languages", () => {
  render(
    <Report report={{ ...sampleReport, practiceLanguage: "es", explanationLanguage: "uk" }} />,
  );

  const explained = [
    sampleReport.summary,
    /asked your partner questions/,
    /ask yourself if it's finished/,
    /Short adjectives add/,
    /Design works as a verb/,
    /Tell the story of a past project/,
  ];
  const quoted = [/What about you/, /it was more easy/, "it was easier", "I design the screens."];
  expect(explained.map(languageOf)).toEqual(explained.map(() => "uk"));
  expect(quoted.map(languageOf)).toEqual(quoted.map(() => "es"));
  expect(languageOf("Tip:")).toBeNull();
});

test("numbers show this time against the average and how it changed", () => {
  render(
    <Report
      report={{
        ...sampleReport,
        metrics: [
          { key: "wpm", value: 112.4, baseline: 104.9 },
          { key: "errors", value: 5.2, baseline: 4.6 },
          { key: "mlr", value: 4.1, baseline: 4.2 },
          { key: "correctSounds", value: 87.5, baseline: null },
        ],
      }}
    />,
  );

  const headers = screen.getAllByRole("columnheader").map((header) => header.textContent);
  expect(headers).toEqual(["Measure", "This time", "14-day average", "Change"]);
  expect(cellsOf(/Speaking pace/)).toEqual(["112", "105", "better"]);
  expect(cellsOf(/Mistakes/)).toEqual(["5.2", "4.6", "worse"]);
  expect(cellsOf(/Words between pauses/)).toEqual(["4.1", "4.2", "about the same"]);
  expect(cellsOf(/Correct sounds/)).toEqual(["87.5", "–no average yet", "nothing to compare"]);
});

test.each([
  [3, 4, /^Averages come from 3 English conversations in the 14 days/],
  [1, 4, /^Averages come from 1 English conversation in the 14 days/],
  [0, 2, /^Nothing to compare with yet: no English conversations/],
])("%i baseline conversations make %i columns", (baselineConversations, columns, caption) => {
  const metrics = sampleReport.metrics.slice(0, 1);
  render(<Report report={{ ...sampleReport, metrics, baselineConversations }} />);

  expect(screen.queryByRole("table", { name: caption })).not.toBeNull();
  expect(screen.getAllByRole("columnheader")).toHaveLength(columns);
});
