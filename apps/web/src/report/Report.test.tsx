import { cleanup, render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { Report } from "./Report";
import { sampleReport } from "./test-report";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const sampleSections = [
  "What went well",
  "What to work on",
  "Mistakes",
  "Say it more naturally",
  "Your numbers",
  "Next time",
];

function sectionTitles() {
  return screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent);
}

function languageOf(text: string) {
  return screen.getByText(text).closest("[lang]")?.getAttribute("lang") ?? null;
}

function cellsOf(measure: RegExp) {
  return within(screen.getByRole("row", { name: measure }))
    .getAllByRole("cell")
    .map((cell) => cell.textContent);
}

test("shows the sample's sections in order, leaving out how the task went", () => {
  render(<Report report={sampleReport} />);

  expect(sectionTitles()).toEqual(sampleSections);
});

test("leaves out how the task went when the feedback on it is only whitespace", () => {
  render(<Report report={{ ...sampleReport, contextFeedback: " \n " }} />);

  expect(sectionTitles()).toEqual(sampleSections);
});

test("starts with how the task went when there is feedback on it", () => {
  const contextFeedback = "You booked a table for four and asked about the vegetarian dishes.";
  render(<Report report={{ ...sampleReport, contextFeedback }} />);

  expect(sectionTitles()).toEqual(["How the task went", ...sampleSections]);
  const task = within(screen.getByRole("region", { name: "How the task went" }));
  expect(task.queryByText(contextFeedback)).not.toBeNull();
});

test("keeps only the mistakes section, saying there were none, when every list is empty", () => {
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
  const mistakes = within(screen.getByRole("region", { name: "Mistakes" }));
  expect(mistakes.queryByText("No mistakes worth mentioning this time.")).not.toBeNull();
});

test("lists the mistakes and tags only the low-severity ones as minor", () => {
  render(
    <Report
      report={{
        ...sampleReport,
        mistakes: [
          ...sampleReport.mistakes,
          {
            quote: "we discussed about the colours",
            correction: "we discussed the colours",
            explanation: "Discuss takes its object directly, without about.",
            severity: "low",
            snippet: null,
          },
        ],
      }}
    />,
  );

  const mistakes = within(screen.getByRole("region", { name: "Mistakes" }));
  const minor = mistakes
    .getAllByRole("listitem")
    .map((item) => within(item).queryByText("minor") !== null);
  expect(minor).toEqual([false, false, true]);
  expect(mistakes.queryByText("No mistakes worth mentioning this time.")).toBeNull();
});

test("plays what the learner said for the mistakes found in the recording", async () => {
  vi.stubGlobal(
    "Audio",
    class extends EventTarget {
      play() {
        return Promise.resolve();
      }

      pause() {}
    },
  );
  const user = userEvent.setup();
  render(<Report report={sampleReport} />);

  expect(screen.getAllByRole("button", { name: /^Play/ })).toHaveLength(1);
  await user.click(
    screen.getByRole("button", { name: "Play “Last year I work on a big website”" }),
  );

  expect(
    screen.queryByRole("button", { name: "Stop “Last year I work on a big website”" }),
  ).not.toBeNull();
});

test("marks the feedback with the language it is written in and the learner's words with theirs", () => {
  render(
    <Report report={{ ...sampleReport, practiceLanguage: "es", explanationLanguage: "uk" }} />,
  );

  const feedback = [
    sampleReport.summary,
    "You asked your partner questions too instead of only answering.",
    "Before you describe a project, ask yourself if it's finished. If it is, start with a past verb like worked or made.",
    "Short adjectives add -er instead of taking more: easier, faster, cheaper.",
    "Design works as a verb on its own, which is shorter and sounds more natural.",
    "Tell the story of a past project and check that every verb is in the past.",
  ];
  const learnersWords = [
    "“What about you, do you like your job?”",
    "“it was more easy”",
    "it was easier",
    "I design the screens.",
  ];
  expect(feedback.map(languageOf)).toEqual(feedback.map(() => "uk"));
  expect(learnersWords.map(languageOf)).toEqual(learnersWords.map(() => "es"));
  expect(languageOf("Tip:")).toBeNull();
});

test("sets this conversation's numbers against the 14-day averages", () => {
  render(<Report report={sampleReport} />);

  const caption = "Averages come from 3 English conversations in the 14 days before this one.";
  expect(screen.queryByRole("table", { name: caption })).not.toBeNull();
  const headers = screen.getAllByRole("columnheader").map((header) => header.textContent);
  expect(headers).toEqual(["Measure", "This time", "14-day average", "Change"]);
  expect(cellsOf(/Speaking pace/)).toEqual(["112.4", "104.9", "better"]);
  expect(cellsOf(/Mistakes/)).toEqual(["3.1", "4.6", "better"]);
  const sounds = within(screen.getByRole("row", { name: /Correct sounds/ }));
  expect(sounds.queryByText("87.5")).not.toBeNull();
  expect(sounds.queryByText("no average yet")).not.toBeNull();
  expect(sounds.queryByText("nothing to compare")).not.toBeNull();
});

test("says when a number got worse or stayed about the same", () => {
  render(
    <Report
      report={{
        ...sampleReport,
        metrics: [
          { key: "wpm", value: 108, baseline: 104.9 },
          { key: "errors", value: 5.2, baseline: 4.6 },
        ],
        baselineConversations: 1,
      }}
    />,
  );

  const caption = "Averages come from 1 English conversation in the 14 days before this one.";
  expect(screen.queryByRole("table", { name: caption })).not.toBeNull();
  expect(cellsOf(/Speaking pace/)).toEqual(["108", "104.9", "about the same"]);
  expect(cellsOf(/Mistakes/)).toEqual(["5.2", "4.6", "worse"]);
});

test("drops the average and change columns when there is nothing to compare with", () => {
  render(
    <Report
      report={{
        ...sampleReport,
        metrics: [{ key: "wpm", value: 112.4, baseline: null }],
        baselineConversations: 0,
      }}
    />,
  );

  const caption =
    "Nothing to compare with yet: no English conversations in the 14 days before this one.";
  expect(screen.queryByRole("table", { name: caption })).not.toBeNull();
  const headers = screen.getAllByRole("columnheader").map((header) => header.textContent);
  expect(headers).toEqual(["Measure", "This time"]);
  expect(cellsOf(/Speaking pace/)).toEqual(["112.4"]);
});
