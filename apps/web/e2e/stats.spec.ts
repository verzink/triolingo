import { expect, type Locator, type Page, test } from "@playwright/test";
import { metrics } from "@triolingo/shared/metrics";
import type { Stats } from "@triolingo/shared/stats";
import { sampleStats, soundStats, statsNow } from "../src/stats/test-stats";
import { mockStats } from "./backend";

test.use({
  timezoneId: Intl.DateTimeFormat().resolvedOptions().timeZone,
  reducedMotion: "reduce",
});

const afterRetries = { timeout: 15_000 };

const hourMs = 3_600_000;

const dayMs = 24 * hourMs;

const pageLoadMs = 10_000;

const drawingMs = 1_000;

const awayFromPointsPx = 48;

const oneFailedConversation: Stats = {
  conversations: [
    {
      id: "00000000-0000-4000-8000-000000000101",
      startedAt: statsNow - hourMs,
      topic: "",
      analysis: "failed",
      speakingMs: null,
      metrics: null,
    },
  ],
  patterns: [],
  sounds: [],
};

const oneConversationLongAgo: Stats = {
  conversations: [
    {
      id: "00000000-0000-4000-8000-000000000102",
      startedAt: statsNow - 100 * dayMs,
      topic: "",
      analysis: "failed",
      speakingMs: null,
      metrics: null,
    },
  ],
  patterns: [],
  sounds: [],
};

const feedbackOnlyBeforeThisWeek: Stats = {
  conversations: [
    {
      id: "00000000-0000-4000-8000-000000000103",
      startedAt: statsNow - 20 * dayMs,
      topic: "",
      analysis: "done",
      speakingMs: null,
      metrics: null,
    },
    {
      id: "00000000-0000-4000-8000-000000000104",
      startedAt: statsNow - hourMs,
      topic: "",
      analysis: "reviewing",
      speakingMs: null,
      metrics: null,
    },
  ],
  patterns: [
    {
      id: 1,
      title: "Past tense for finished events",
      rule: "Past simple",
      status: "new",
      hits: [
        {
          sessionId: "00000000-0000-4000-8000-000000000103",
          startedAt: statsNow - 20 * dayMs,
          count: 1,
          examples: [{ quote: "I see her last week", correction: "I saw her last week" }],
        },
      ],
    },
  ],
  sounds: [],
};

const cleanChecks: Stats = { ...soundStats, sounds: [] };

async function openStats(page: Page, path = "/stats") {
  await page.clock.setFixedTime(statsNow);
  await page.goto(path);
}

function languageFilter(page: Page) {
  return page.getByRole("combobox", { name: "Language" });
}

function conversations(page: Page) {
  return page.getByRole("region", { name: "Conversations" });
}

function tiles(page: Page) {
  return page.locator("dl");
}

function progress(page: Page) {
  return page.getByRole("region", { name: "Progress" });
}

function measurePicker(page: Page) {
  return progress(page).getByRole("combobox", { name: "Measure" });
}

function mistakes(page: Page) {
  return page.getByRole("region", { name: "Mistake patterns" });
}

function sounds(page: Page) {
  return page.getByRole("region", { name: "Sounds" });
}

function calendar(page: Page) {
  return page.getByRole("region", { name: "Practice calendar" });
}

function paceChart(page: Page) {
  return progress(page).getByRole("group", { name: "Speaking pace by conversation" });
}

function centre(locator: Locator) {
  return locator.evaluate((element) => {
    const { left, top, width, height } = element.getBoundingClientRect();
    return { x: left + width / 2, y: top + height / 2 };
  });
}

test("shows the last 30 days in the practice language by default", async ({ page }) => {
  const backend = await mockStats(page);
  await openStats(page);

  await expect(page.getByRole("radio", { name: "30 days" })).toBeChecked();
  await expect(languageFilter(page)).toHaveValue("en");
  await expect.poll(() => backend.statsRequests).toEqual(["en"]);
});

test("picks the practice language from the settings when the URL names none", async ({ page }) => {
  const backend = await mockStats(page, { settings: { practiceLanguage: "fr" } });
  await openStats(page);

  await expect(languageFilter(page)).toHaveValue("fr");
  await expect.poll(() => backend.statsRequests).toEqual(["fr"]);
});

test("reads the filters from the URL and points to Home when a language has no conversations", async ({
  page,
}) => {
  await mockStats(page);
  await openStats(page, "/stats?period=7&language=es");

  await expect(page.getByRole("radio", { name: "7 days" })).toBeChecked();
  await expect(languageFilter(page)).toHaveValue("es");
  await expect(page.getByText("No Spanish conversations yet.")).toBeVisible();
  await page.getByRole("link", { name: "Start one on Home" }).click();

  await expect(page).toHaveURL("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Home");
});

test("keeps the filters in the URL without adding to the history", async ({ page }) => {
  const backend = await mockStats(page);
  await openStats(page, "/");
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Stats" }).click();

  await page.getByText("90 days", { exact: true }).click();
  await expect(page).toHaveURL("/stats?period=90");
  await languageFilter(page).selectOption({ label: "Spanish" });
  await expect(page).toHaveURL("/stats?period=90&language=es");
  await expect.poll(() => backend.statsRequests).toEqual(["en", "es"]);

  await page.goBack();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Home");
});

test("keeps the focus on a period chosen with the arrow keys", async ({ page }) => {
  await mockStats(page, { stats: { en: sampleStats } });
  await openStats(page);
  const ninetyDays = page.getByRole("radio", { name: "90 days" });
  await page.getByRole("radio", { name: "30 days" }).focus();

  await page.keyboard.press("ArrowRight");

  await expect(ninetyDays).toBeChecked();
  await expect(ninetyDays).toBeFocused();
});

test("keeps the last language's stats on screen while the next language's stats load", async ({
  page,
}) => {
  const backend = await mockStats(page, {
    stats: { en: sampleStats, es: oneFailedConversation },
    holdStats: "es",
  });
  await openStats(page);
  const content = page.locator("[aria-busy]");
  const newestConversation = conversations(page).getByRole("link").first();
  await expect(newestConversation).toHaveText("Fri 23 Oct, 09:30");

  await languageFilter(page).selectOption({ label: "Spanish" });
  await expect.poll(() => backend.statsRequests).toContain("es");
  await expect(newestConversation).toHaveText("Fri 23 Oct, 09:30");
  await expect(content).toHaveAttribute("aria-busy", "true");

  backend.releaseStats();
  await expect(newestConversation).toHaveText("Fri 23 Oct, 11:00");
  await expect(content).toHaveAttribute("aria-busy", "false");
});

test("falls back to 30 days for a period it doesn't know", async ({ page }) => {
  await mockStats(page);
  await openStats(page, "/stats?period=12");

  await expect(page.getByRole("radio", { name: "30 days" })).toBeChecked();
});

test("says when the stats can't be loaded", async ({ page }) => {
  await mockStats(page, { failStats: true });
  await openStats(page);

  await expect(page.getByRole("alert")).toHaveText(
    "Couldn't load your stats. Check that the server is running.",
    afterRetries,
  );
});

test("lists the conversations of the last 30 days, newest first", async ({ page }) => {
  await mockStats(page, { stats: { en: sampleStats } });
  await openStats(page);

  const items = conversations(page).getByRole("listitem");
  const today = items.first();
  await expect(conversations(page).getByRole("link")).toHaveCount(8);
  await expect(today.getByRole("link")).toHaveText("Fri 23 Oct, 09:30");
  await expect(today).toContainText("Free conversation");
  await expect(today).toContainText("Feedback on its way");
  await expect(items.nth(1)).toContainText("5 min 58 s of speaking");
  await expect(
    conversations(page).getByText(
      "Explaining to my manager why the release slipped by two weeks and what we will…",
    ),
  ).toBeVisible();
  await expect(items.filter({ hasText: "Returning a jacket that doesn't fit" })).toContainText(
    "Feedback failed",
  );
});

test("shows ten conversations at a time and starts over for another period", async ({ page }) => {
  await mockStats(page, { stats: { en: sampleStats } });
  await openStats(page, "/stats?period=all");

  const links = conversations(page).getByRole("link");
  const showMore = conversations(page).getByRole("button", { name: "Show 4 more" });
  await expect(links).toHaveCount(10);
  await showMore.click();

  await expect(links).toHaveCount(14);
  await expect(showMore).toBeHidden();
  await expect(links.nth(10)).toBeFocused();

  await page.getByText("90 days", { exact: true }).click();
  await expect(links).toHaveCount(10);
  await expect(showMore).toBeVisible();
});

test("opens the report of a conversation from the history", async ({ page }) => {
  await mockStats(page, { stats: { en: sampleStats } });
  await openStats(page);

  await conversations(page).getByRole("link", { name: "Thu 22 Oct, 18:30" }).click();

  await expect(page).toHaveURL("/stats/sessions/00000000-0000-4000-8000-000000000013");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Feedback");
});

test("shows the headline numbers of the last 30 days against the 30 days before", async ({
  page,
}) => {
  await mockStats(page, { stats: { en: sampleStats } });
  await openStats(page);

  await expect(tiles(page)).toMatchAriaSnapshot(`
    - /children: equal
    - term: Conversations
    - definition: "8"
    - definition: Up from 4 in the previous 30 days
    - term: Minutes spoken
    - definition: "30"
    - definition: Up from 11 in the previous 30 days
    - term: Day streak
    - definition: "3"
    - term: Average pace
    - definition: 111 words/min
    - definition: Up from 99 in the previous 30 days
  `);
});

test("updates the headline numbers for another period", async ({ page }) => {
  await mockStats(page, { stats: { en: sampleStats } });
  await openStats(page);

  await page.getByText("7 days", { exact: true }).click();
  await expect(tiles(page)).toMatchAriaSnapshot(`
    - /children: equal
    - term: Conversations
    - definition: "3"
    - definition: Same as the previous 7 days
    - term: Minutes spoken
    - definition: "12"
    - definition: Up from 10 in the previous 7 days
    - term: Day streak
    - definition: "3"
    - term: Average pace
    - definition: 119 words/min
    - definition: Up from 110 in the previous 7 days
  `);

  await page.getByText("All time", { exact: true }).click();
  await expect(tiles(page)).toMatchAriaSnapshot(`
    - /children: equal
    - term: Conversations
    - definition: "14"
    - term: Minutes spoken
    - definition: "47"
    - term: Day streak
    - definition: "3"
    - term: Average pace
    - definition: 104 words/min
  `);
});

test("counts a conversation whose feedback failed and leaves the pace unmeasured", async ({
  page,
}) => {
  await mockStats(page, { stats: { es: oneFailedConversation } });
  await openStats(page, "/stats?language=es");

  await expect(tiles(page)).toMatchAriaSnapshot(`
    - /children: equal
    - term: Conversations
    - definition: "1"
    - definition: Up from 0 in the previous 30 days
    - term: Minutes spoken
    - definition: "0"
    - definition: Same as the previous 30 days
    - term: Day streak
    - definition: "1"
    - term: Average pace
    - definition: not measured yet
  `);
});

test("shows the progress of the speaking pace over the last 30 days", async ({ page }) => {
  await mockStats(page, { stats: { en: sampleStats } });
  await openStats(page);

  await expect(measurePicker(page)).toHaveValue("wpm");
  await expect(measurePicker(page)).toHaveAccessibleDescription(metrics.wpm.hint);
  await expect(progress(page)).toContainText("On average 111 words/min in the last 30 days");
  await expect(progress(page)).toContainText("Better than the previous 30 days (99 words/min)");
  await expect(paceChart(page).getByRole("link")).toHaveCount(6);
});

test("switches to another measure and keeps it in the URL", async ({ page }) => {
  await mockStats(page, { stats: { en: sampleStats } });
  await openStats(page);

  await measurePicker(page).selectOption({ label: "Mistakes" });

  await expect(page).toHaveURL("/stats?metric=errors");
  await expect(progress(page)).toContainText("On average 3.9 per 100 words in the last 30 days");
  await expect(progress(page)).toContainText(
    "Better than the previous 30 days (5.4 per 100 words)",
  );
});

test("draws the average line again for another measure", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await mockStats(page, { stats: { en: sampleStats } });
  await page.clock.install({ time: statsNow });
  await page.goto("/stats");
  const averageLine = progress(page).locator("path[stroke-dasharray]");
  await expect(averageLine).toBeAttached();
  await page.clock.pauseAt(statsNow + pageLoadMs);

  await page.clock.runFor(drawingMs);
  await expect(averageLine).toHaveAttribute("stroke-dashoffset", "0");

  await measurePicker(page).selectOption({ label: "Mistakes" });
  await expect(averageLine).toHaveAttribute("stroke-dashoffset", "1");
  await page.clock.runFor(drawingMs);
  await expect(averageLine).toHaveAttribute("stroke-dashoffset", "0");
});

for (const metric of ["correctSounds", "nonsense"]) {
  test(`falls back to the speaking pace for ?metric=${metric}`, async ({ page }) => {
    await mockStats(page, { stats: { en: sampleStats } });
    await openStats(page, `/stats?metric=${metric}`);

    await expect(measurePicker(page)).toHaveValue("wpm");
    await expect(progress(page)).toContainText("On average 111 words/min in the last 30 days");
  });
}

test("shows the measurements as a table and opens a conversation from it", async ({ page }) => {
  await mockStats(page, { stats: { en: sampleStats } });
  await openStats(page);

  await progress(page).getByRole("button", { name: "Show as a table" }).click();

  const table = progress(page).getByRole("table", {
    name: "Speaking pace (words/min) in the last 30 days",
  });
  await expect(table.getByRole("rowgroup").last()).toMatchAriaSnapshot(`
    - rowgroup:
      - /children: equal
      - row "Sun 27 Sept, 18:30 101 101"
      - row "Sun 4 Oct, 18:30 107 103"
      - row "Sun 11 Oct, 18:30 111 106"
      - row "Wed 14 Oct, 18:30 109 109"
      - row "Wed 21 Oct, 18:30 117 112"
      - row "Thu 22 Oct, 18:30 121 116"
  `);
  await expect(progress(page).getByRole("button", { name: "Show as a chart" })).toBeFocused();
  await table.getByRole("link", { name: "Wed 14 Oct, 18:30" }).click();

  await expect(page).toHaveURL("/stats/sessions/00000000-0000-4000-8000-000000000010");
});

test("goes back from the table to the chart", async ({ page }) => {
  await mockStats(page, { stats: { en: sampleStats } });
  await openStats(page);

  await progress(page).getByRole("button", { name: "Show as a table" }).click();
  await progress(page).getByRole("button", { name: "Show as a chart" }).click();

  await expect(paceChart(page).getByRole("link")).toHaveCount(6);
  await expect(progress(page).getByRole("table")).toBeHidden();
});

test("walks the chart with the arrow keys and opens a conversation with Enter", async ({
  page,
}) => {
  await mockStats(page, { stats: { en: sampleStats } });
  await openStats(page);
  const point = (name: string) => paceChart(page).getByRole("link", { name });
  const newest = point("Thu 22 Oct, 18:30: 121 words/min, average 116");
  const beforeNewest = point("Wed 21 Oct, 18:30: 117 words/min, average 112");
  const oldest = point("Sun 27 Sept, 18:30: 101 words/min, average 101");

  await progress(page).getByRole("button", { name: "Show as a table" }).focus();
  await page.keyboard.press("Tab");
  await expect(newest).toBeFocused();
  await expect(paceChart(page)).toHaveAccessibleDescription(
    "Use the arrow keys to move between conversations and Enter to open one.",
  );

  await page.keyboard.press("ArrowLeft");
  await expect(beforeNewest).toBeFocused();
  await page.keyboard.press("Home");
  await expect(oldest).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(oldest).toBeFocused();
  await page.keyboard.press("End");
  await expect(newest).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(newest).toBeFocused();
  await page.keyboard.press("Shift+ArrowLeft");
  await expect(newest).toBeFocused();

  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("Tab");
  await expect(
    mistakes(page).getByRole("link", { name: "Wed 21 Oct, 18:30" }).first(),
  ).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(beforeNewest).toBeFocused();
  await page.keyboard.press("Enter");

  await expect(page).toHaveURL("/stats/sessions/00000000-0000-4000-8000-000000000012");
  await expect(page.getByRole("heading", { level: 1, name: "Feedback" })).toBeFocused();
});

test("shows a conversation's numbers on hover and on focus", async ({ page }) => {
  await mockStats(page, { stats: { en: sampleStats } });
  await openStats(page);
  const sunday = paceChart(page).getByRole("link", { name: "Sun 11 Oct" });
  const wednesday = paceChart(page).getByRole("link", { name: "Wed 14 Oct" });
  const tooltip = (text: string) => progress(page).getByText(text, { exact: true });

  await sunday.hover();
  await expect(tooltip("Sun 11 Oct, 18:30")).toBeVisible();
  await expect(tooltip("111 words/min")).toBeVisible();
  await expect(tooltip("106 average")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(tooltip("Sun 11 Oct, 18:30")).toBeHidden();

  const from = await centre(sunday);
  const to = await centre(wednesday);
  await page.mouse.move((from.x + 3 * to.x) / 4, Math.max(from.y, to.y) + awayFromPointsPx);
  await expect(tooltip("Wed 14 Oct, 18:30")).toBeVisible();

  await page.mouse.move(0, 0);
  await progress(page).getByRole("button", { name: "Show as a table" }).focus();
  await page.keyboard.press("Tab");
  await expect(tooltip("Thu 22 Oct, 18:30")).toBeVisible();
  await expect(tooltip("121 words/min")).toBeVisible();
  await expect(tooltip("116 average")).toBeVisible();
});

test("says when the period has no measurements", async ({ page }) => {
  await mockStats(page, { stats: { en: sampleStats } });
  await page.clock.setFixedTime(new Date(2026, 9, 30, 12));
  await page.goto("/stats?period=7");

  await expect(progress(page)).toContainText("No measurements in the last 7 days.");
});

test("says when nothing is measured yet", async ({ page }) => {
  await mockStats(page, { stats: { es: oneFailedConversation } });
  await openStats(page, "/stats?language=es");

  await expect(progress(page)).toContainText(
    "Nothing measured yet. Measurements appear once a conversation's feedback is ready.",
  );
  await expect(measurePicker(page)).toBeHidden();
});

test("lists the mistake patterns of the last 30 days, recurring ones first", async ({ page }) => {
  await mockStats(page, { stats: { en: sampleStats } });
  await openStats(page);
  const pastTense = mistakes(page)
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { name: "Past tense for finished events" }) });

  await expect(
    mistakes(page).getByText("Mistakes in the last 30 days, grouped by the rule behind them."),
  ).toBeVisible();
  await expect(mistakes(page).getByRole("heading", { level: 3 })).toHaveText([
    "Articles before singular nouns Recurring",
    "Past tense for finished events Recurring",
    "Comparatives with -er New",
    "Word order in questions New",
    "Prepositions of time Improving",
  ]);
  await expect(pastTense).toMatchAriaSnapshot(`
    - listitem:
      - heading "Past tense for finished events Recurring" [level=3]
      - paragraph: Past simple · 4 times in the last 30 days, 6 in total
      - list:
        - /children: equal
        - listitem:
          - paragraph: "You said: “the team finish the release on Friday” Better: the team finished the release on Friday"
          - link "Thu 22 Oct, 18:30"
        - listitem:
          - paragraph: "You said: “we have a long call yesterday” Better: we had a long call yesterday"
          - link "Sun 11 Oct, 18:30"
        - listitem:
          - paragraph: "You said: “I buy a new laptop last month” Better: I bought a new laptop last month"
          - link "Sun 11 Oct, 18:30"
  `);
  await pastTense.getByRole("link", { name: "Thu 22 Oct, 18:30" }).click();

  await expect(page).toHaveURL("/stats/sessions/00000000-0000-4000-8000-000000000013");
});

test("leaves out a rule that only repeats the pattern's title", async ({ page }) => {
  const patterns = sampleStats.patterns.map((pattern) =>
    pattern.id === 3 ? { ...pattern, rule: "comparatives  with -er" } : pattern,
  );
  await mockStats(page, { stats: { en: { ...sampleStats, patterns } } });
  await openStats(page);
  const comparatives = mistakes(page)
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { name: "Comparatives with -er New" }) });

  await expect(comparatives.getByText("Once in the last 30 days", { exact: true })).toBeVisible();
});

test("shows five patterns at a time and starts over for another period", async ({ page }) => {
  await mockStats(page, { stats: { en: sampleStats } });
  await openStats(page);

  const titles = mistakes(page).getByRole("heading", { level: 3 });
  await expect(titles).toHaveCount(5);
  await mistakes(page).getByRole("button", { name: "Show 1 more" }).click();

  await expect(titles).toHaveCount(6);
  await expect(
    mistakes(page).getByRole("heading", { name: "Third person -s Mastered" }),
  ).toBeFocused();
  await expect(mistakes(page).getByRole("button")).toBeHidden();

  await page.getByText("All time", { exact: true }).click();
  await expect(titles).toHaveCount(5);
  await mistakes(page).getByRole("button", { name: "Show 2 more" }).click();

  await expect(mistakes(page).getByRole("heading", { name: "Make or do Mastered" })).toBeVisible();
  await expect(
    mistakes(page).getByText("Collocations with make and do · Once so far", { exact: true }),
  ).toBeVisible();
});

test("follows the period for the mistake patterns", async ({ page }) => {
  await mockStats(page, { stats: { en: sampleStats } });
  await openStats(page);

  await page.getByText("7 days", { exact: true }).click();

  await expect(mistakes(page).getByRole("heading", { level: 3 })).toHaveText([
    "Articles before singular nouns Recurring",
    "Past tense for finished events Recurring",
    "Comparatives with -er New",
  ]);
  await expect(
    mistakes(page).getByText("Indefinite article · Twice in the last 7 days, 5 in total", {
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    mistakes(page).getByText("Past simple · Once in the last 7 days, 6 in total", { exact: true }),
  ).toBeVisible();
  await expect(mistakes(page).getByRole("button")).toBeHidden();
});

test("says when there are no mistakes to show", async ({ page }) => {
  await mockStats(page, {
    stats: { en: { ...sampleStats, patterns: [] }, es: oneFailedConversation },
  });
  await openStats(page);

  await expect(mistakes(page).getByText("No mistakes in the last 30 days.")).toBeVisible();

  await languageFilter(page).selectOption({ label: "Spanish" });
  await expect(
    mistakes(page).getByText("Mistakes appear once a conversation's feedback is ready."),
  ).toBeVisible();
  await expect(mistakes(page).getByText("grouped by the rule behind them")).toBeHidden();
});

test("says mistakes are coming when none of the period's conversations has feedback yet", async ({
  page,
}) => {
  await mockStats(page, { stats: { en: feedbackOnlyBeforeThisWeek } });
  await openStats(page, "/stats?period=7");

  await expect(
    mistakes(page).getByText("Mistakes appear once a conversation's feedback is ready."),
  ).toBeVisible();

  await page.getByText("30 days", { exact: true }).click();
  await expect(mistakes(page).getByRole("heading", { level: 3 })).toHaveText([
    "Past tense for finished events New",
  ]);
});

test("marks the titles and the examples with their languages", async ({ page }) => {
  await mockStats(page, { settings: { explanationLanguage: "fr" }, stats: { es: sampleStats } });
  await openStats(page, "/stats?language=es");

  await expect(mistakes(page).getByText("Articles before singular nouns")).toHaveAttribute(
    "lang",
    "fr",
  );
  await expect(mistakes(page).getByText("“she is engineer”")).toHaveAttribute("lang", "es");
  await expect(mistakes(page).getByText("she is an engineer", { exact: true })).toHaveAttribute(
    "lang",
    "es",
  );
});

test("leaves out the sounds while no conversation has had a pronunciation check", async ({
  page,
}) => {
  await mockStats(page, { stats: { en: sampleStats } });
  await openStats(page);

  await expect(mistakes(page)).toBeVisible();
  await expect(sounds(page)).toBeHidden();
});

test("lists the sounds that came out differently in the last 30 days, recurring ones first", async ({
  page,
}) => {
  await mockStats(page, { stats: { en: soundStats } });
  await openStats(page);
  const think = sounds(page)
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { name: "th as in think sounds like s" }) });

  await expect(
    sounds(page).getByText("Sounds that came out differently in the last 30 days."),
  ).toBeVisible();
  await expect(sounds(page).getByRole("heading", { level: 3 })).toHaveText([
    "th as in think sounds like s Recurring",
    "w as in want sounds like v Recurring",
    "th as in this sounds like d New",
    "z as in his sounds like s New",
    "short i as in sit sounds like long ee as in see Improving",
  ]);
  await expect(think).toMatchAriaSnapshot(`
    - listitem:
      - heading "th as in think sounds like s Recurring" [level=3]
      - paragraph: 7 times in the last 30 days, 10 in total
      - list:
        - /children: equal
        - listitem:
          - text: think, nothing, both
          - link "Thu 22 Oct, 18:30"
        - listitem:
          - text: thanks, birthday
          - link "Wed 14 Oct, 18:30"
        - listitem:
          - text: thing, month
          - link "Sun 4 Oct, 18:30"
      - paragraph: "Tip: Put the tip of your tongue between your teeth and blow gently. For s it stays behind the teeth."
  `);
  await think.getByRole("link", { name: "Wed 14 Oct, 18:30" }).click();

  await expect(page).toHaveURL("/stats/sessions/00000000-0000-4000-8000-000000000010");
});

test("follows the period for the sounds", async ({ page }) => {
  await mockStats(page, { stats: { en: soundStats } });
  await openStats(page);

  await page.getByText("7 days", { exact: true }).click();

  await expect(sounds(page).getByRole("heading", { level: 3 })).toHaveText([
    "th as in think sounds like s Recurring",
    "w as in want sounds like v Recurring",
    "th as in this sounds like d New",
    "z as in his sounds like s New",
  ]);
  await expect(
    sounds(page).getByText("3 times in the last 7 days, 10 in total", { exact: true }),
  ).toBeVisible();
  await expect(
    sounds(page).getByText("Twice in the last 7 days, 6 in total", { exact: true }),
  ).toBeVisible();
});

test("shows five sounds at a time", async ({ page }) => {
  await mockStats(page, { stats: { en: soundStats } });
  await openStats(page, "/stats?period=all");

  const titles = sounds(page).getByRole("heading", { level: 3 });
  await expect(titles).toHaveCount(5);
  await sounds(page).getByRole("button", { name: "Show 1 more" }).click();

  await expect(titles).toHaveCount(6);
  await expect(
    sounds(page).getByRole("heading", { name: "a as in cat sounds like e as in bed Mastered" }),
  ).toBeFocused();
  await expect(sounds(page).getByRole("button")).toBeHidden();
});

test("says when no sound came out differently in the period", async ({ page }) => {
  await mockStats(page, { stats: { en: cleanChecks } });
  await openStats(page, "/stats?period=7");

  await expect(sounds(page)).toContainText("No sounds came out differently in the last 7 days.");
});

test("says when the period has no pronunciation checks", async ({ page }) => {
  await mockStats(page, { stats: { en: soundStats } });
  await page.clock.setFixedTime(new Date(2026, 9, 30, 12));
  await page.goto("/stats?period=7");

  await expect(sounds(page)).toContainText("No pronunciation checks in the last 7 days.");
});

test("shows the practice days of the last 12 weeks whatever the period", async ({ page }) => {
  await mockStats(page, { stats: { en: sampleStats } });
  await openStats(page);
  const table = calendar(page).getByRole("table", {
    name: "14 practice days in the last 12 weeks",
  });
  const day = (name: string) => table.getByRole("cell", { name, exact: true });

  await expect(table.getByRole("rowgroup")).toMatchAriaSnapshot(`
    - rowgroup:
      - /children: equal
      - row /^Monday/
      - row /^Tuesday/
      - row /^Wednesday/
      - row /^Thursday/
      - row /^Friday/
      - row /^Saturday/
      - row /^Sunday/
  `);
  await expect(day("Tuesday 4 August: 1 conversation, 2 min 32 s of speaking")).toBeVisible();
  await expect(day("Sunday 13 September: 1 conversation")).toBeVisible();
  await expect(day("Thursday 22 October: 1 conversation, 5 min 58 s of speaking")).toBeVisible();
  await expect(day("Friday 23 October: 1 conversation")).toBeVisible();
  await expect(day("Monday 19 October: no practice")).toBeVisible();
  await expect(table.getByRole("cell", { name: /\w/ })).toHaveCount(82);
  const fridays = table.getByRole("row", { name: /^Friday/ }).getByRole("cell");
  await expect(fridays.first()).toHaveAccessibleName("Friday 7 August: no practice");
  await expect(fridays.last()).toHaveAccessibleName("Friday 23 October: 1 conversation");

  await page.getByText("7 days", { exact: true }).click();
  await expect(conversations(page).getByRole("link")).toHaveCount(3);
  await expect(calendar(page).getByRole("table")).toHaveAccessibleName(
    "14 practice days in the last 12 weeks",
  );
});

test("says when there was no practice in the last 12 weeks", async ({ page }) => {
  await mockStats(page, { stats: { en: oneConversationLongAgo } });
  await openStats(page);
  const table = calendar(page).getByRole("table", { name: "No practice in the last 12 weeks" });

  await expect(
    table.getByRole("cell", { name: "Friday 23 October: no practice", exact: true }),
  ).toBeVisible();
});

test("shows the chosen period, the chart dots and the calendar shades in forced colours", async ({
  page,
}) => {
  await page.emulateMedia({ forcedColors: "active" });
  await mockStats(page, { stats: { en: sampleStats } });
  await openStats(page);
  const swatches = calendar(page).getByText("Less").locator("span span");
  const firstDot = paceChart(page).getByRole("link").first().locator("span");

  await expect(page.getByRole("radio", { name: "30 days" })).toBeChecked();
  const unchecked = await page
    .getByText("7 days", { exact: true })
    .evaluate((label) => getComputedStyle(label).backgroundColor);
  await expect(page.getByText("30 days", { exact: true })).not.toHaveCSS(
    "background-color",
    unchecked,
  );
  await expect(firstDot).not.toHaveCSS(
    "background-color",
    await page.locator("body").evaluate((body) => getComputedStyle(body).backgroundColor),
  );
  await expect
    .poll(() =>
      swatches.evaluateAll(
        (spans) => new Set(spans.map((span) => getComputedStyle(span).backgroundColor)).size,
      ),
    )
    .toBe(5);
});
