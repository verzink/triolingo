import { expect, type Locator, type Page, test } from "@playwright/test";
import { metrics } from "@triolingo/shared/metrics";
import type { Stats } from "@triolingo/shared/stats";
import { sampleStats, soundStats, statsNow } from "../src/stats/test-stats";
import { mockStats } from "./backend";

test.use({
  timezoneId: Intl.DateTimeFormat().resolvedOptions().timeZone,
  reducedMotion: "reduce",
});

type Conversation = Stats["conversations"][number];

const hourMs = 3_600_000;
const awayFromPointsPx = 48;
const weekLater = new Date(2026, 9, 30, 12);

const sessionId = (number: number) => `00000000-0000-4000-8000-${String(number).padStart(12, "0")}`;

function conversation(number: number, hoursAgo: number, analysis: Conversation["analysis"]) {
  const startedAt = statsNow - hoursAgo * hourMs;
  return { id: sessionId(number), startedAt, topic: "", analysis, speakingMs: null, metrics: null };
}

const oneFailedConversation: Stats = {
  conversations: [conversation(101, 1, "failed")],
  patterns: [],
  sounds: [],
};

const feedbackOnlyBeforeThisWeek: Stats = {
  conversations: [conversation(103, 20 * 24, "done"), conversation(104, 1, "reviewing")],
  patterns: [],
  sounds: [],
};

async function openStats(
  page: Page,
  path = "/stats",
  options: NonNullable<Parameters<typeof mockStats>[1]> = { stats: { en: sampleStats } },
) {
  const backend = await mockStats(page, options);
  await page.clock.setFixedTime(statsNow);
  await page.goto(path);
  return backend;
}

const region = (page: Page, name: string) => page.getByRole("region", { name });
const conversations = (page: Page) => region(page, "Conversations");
const progress = (page: Page) => region(page, "Progress");
const mistakes = (page: Page) => region(page, "Mistake patterns");
const sounds = (page: Page) => region(page, "Sounds");
const calendar = (page: Page) => region(page, "Practice calendar");
const tiles = (page: Page) => page.locator("dl");
const languageFilter = (page: Page) => page.getByRole("combobox", { name: "Language" });
const measurePicker = (page: Page) => progress(page).getByRole("combobox", { name: "Measure" });
const paceChart = (page: Page) =>
  progress(page).getByRole("group", { name: "Speaking pace by conversation" });

function background(locator: Locator) {
  return locator.evaluate((element) => getComputedStyle(element).backgroundColor);
}

function center(locator: Locator) {
  return locator.evaluate((element) => {
    const { left, top, width, height } = element.getBoundingClientRect();
    return { x: left + width / 2, y: top + height / 2 };
  });
}

test("filters live in the URL and default to the practice language", async ({ page }) => {
  const backend = await openStats(page, "/", { settings: { practiceLanguage: "fr" } });
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Stats" }).click();
  const ninetyDays = page.getByRole("radio", { name: "90 days" });

  await expect(page.getByRole("radio", { name: "30 days" })).toBeChecked();
  await expect(languageFilter(page)).toHaveValue("fr");
  await page.getByRole("radio", { name: "30 days" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(ninetyDays).toBeChecked();
  await expect(ninetyDays).toBeFocused();
  await expect(page).toHaveURL("/stats?period=90");
  await languageFilter(page).selectOption({ label: "Spanish" });
  await expect(page).toHaveURL("/stats?period=90&language=es");
  await expect.poll(() => backend.statsRequests).toEqual(["fr", "es"]);

  await page.goBack();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Home");
});

test("reads the URL filters and links to Home when empty", async ({ page }) => {
  await openStats(page, "/stats?period=7&language=es");

  await expect(page.getByRole("radio", { name: "7 days" })).toBeChecked();
  await expect(languageFilter(page)).toHaveValue("es");
  await expect(page.getByText("No Spanish conversations yet.")).toBeVisible();
  await page.getByRole("link", { name: "Start one on Home" }).click();

  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Home");
});

test("keeps the last language's stats on screen while the next one loads", async ({ page }) => {
  const backend = await openStats(page, "/stats", {
    stats: { en: sampleStats, es: oneFailedConversation },
    holdStats: "es",
  });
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

test("says when the stats can't be loaded", async ({ page }) => {
  await openStats(page, "/stats", { failStats: true });

  await expect(page.getByRole("alert")).toBeVisible({ timeout: 15_000 });
});

test("lists the period's conversations ten at a time and sums them up", async ({ page }) => {
  await openStats(page);
  const items = conversations(page).getByRole("listitem");
  const showMore = conversations(page).getByRole("button", { name: "Show 4 more" });
  const values = tiles(page).getByRole("definition").filter({ hasText: /^\d/ });

  await expect(items).toHaveCount(8);
  await expect(items.first().getByRole("link")).toHaveText("Fri 23 Oct, 09:30");
  await expect(values).toHaveText(["8", "30", "3", "111 words/min"]);

  await page.getByText("All time", { exact: true }).click();
  await expect(values).toHaveText(["14", "47", "3", "104 words/min"]);
  await expect(items).toHaveCount(10);
  await showMore.click();
  await expect(items).toHaveCount(14);
  await expect(showMore).toBeHidden();
  await expect(items.nth(10).getByRole("link")).toBeFocused();

  await page.getByText("90 days", { exact: true }).click();
  await expect(items).toHaveCount(10);
  await expect(showMore).toBeVisible();
});

test("shows what isn't measured yet", async ({ page }) => {
  await openStats(page, "/stats?language=es", { stats: { es: oneFailedConversation } });

  await expect(tiles(page).getByRole("definition").last()).toHaveText(/not measured yet/);
  await expect(progress(page)).toContainText("Nothing measured yet.");
  await expect(measurePicker(page)).toBeHidden();
});

test("falls back to the pace and keeps a chosen measure in the URL", async ({ page }) => {
  await openStats(page, "/stats?metric=correctSounds");

  await expect(measurePicker(page)).toHaveValue("wpm");
  await expect(measurePicker(page)).toHaveAccessibleDescription(metrics.wpm.hint);
  await expect(paceChart(page).getByRole("link")).toHaveCount(6);

  await measurePicker(page).selectOption({ label: "Mistakes" });
  await expect(page).toHaveURL("/stats?metric=errors");
});

test("switches between the chart and a table", async ({ page }) => {
  await openStats(page);
  const toggle = progress(page).getByRole("button", { name: /^Show as a/ });
  const table = progress(page).getByRole("table", {
    name: "Speaking pace (words/min) in the last 30 days",
  });

  await toggle.click();
  await expect(table.getByRole("row")).toHaveCount(7);
  await expect(table.getByRole("row", { name: "Wed 21 Oct, 18:30 117 112" })).toBeVisible();
  await expect(toggle).toHaveText("Show as a chart");
  await expect(toggle).toBeFocused();

  await toggle.click();
  await expect(paceChart(page).getByRole("link")).toHaveCount(6);
  await expect(table).toBeHidden();
});

test("walks the chart with the arrow keys and opens one with Enter", async ({ page }) => {
  await openStats(page);
  const points = paceChart(page).getByRole("link");
  const [oldest, beforeNewest, newest] = [points.first(), points.nth(-2), points.last()];

  await progress(page).getByRole("button", { name: "Show as a table" }).focus();
  await page.keyboard.press("Tab");
  await expect(newest).toBeFocused();
  await expect(progress(page).getByText("Thu 22 Oct, 18:30", { exact: true })).toBeVisible();
  await expect(paceChart(page)).toHaveAccessibleDescription(/arrow keys/);

  for (const [key, focused] of [
    ["ArrowLeft", beforeNewest],
    ["Home", oldest],
    ["ArrowLeft", oldest],
    ["End", newest],
    ["ArrowRight", newest],
    ["Shift+ArrowLeft", newest],
  ] as const) {
    await page.keyboard.press(key);
    await expect(focused).toBeFocused();
  }

  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("Tab");
  await expect(mistakes(page).getByRole("link").first()).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(beforeNewest).toBeFocused();
  await page.keyboard.press("Enter");

  await expect(page).toHaveURL(`/stats/sessions/${sessionId(12)}`);
  await expect(page.getByRole("heading", { level: 1, name: "Feedback" })).toBeFocused();
});

test("shows a conversation's numbers on hover", async ({ page }) => {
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

  const from = await center(sunday);
  const to = await center(wednesday);
  await page.mouse.move((from.x + 3 * to.x) / 4, Math.max(from.y, to.y) + awayFromPointsPx);
  await expect(tooltip("Wed 14 Oct, 18:30")).toBeVisible();
});

test("explains an empty week of progress and sounds", async ({ page }) => {
  await mockStats(page, { stats: { en: { ...soundStats, sounds: [] } } });
  await page.clock.setFixedTime(weekLater);
  await page.goto("/stats?period=7");

  await expect(progress(page)).toContainText("No measurements in the last 7 days.");
  await expect(mistakes(page)).toContainText("No mistakes in the last 7 days.");
  await expect(sounds(page)).toContainText("No pronunciation checks in the last 7 days.");

  await page.getByText("30 days", { exact: true }).click();
  await expect(sounds(page)).toContainText("No sounds came out differently in the last 30 days.");
});

test("lists the period's mistake patterns with their shares", async ({ page }) => {
  const patterns = sampleStats.patterns.map((pattern) =>
    pattern.id === 3 ? { ...pattern, rule: "comparatives  with -er" } : pattern,
  );
  await openStats(page, "/stats", { stats: { en: { ...sampleStats, patterns } } });
  const pattern = (name: string) =>
    mistakes(page)
      .getByRole("listitem")
      .filter({ has: page.getByRole("heading", { name }) });
  const pastTense = pattern("Past tense for finished events");

  await expect(
    mistakes(page).getByRole("list", { name: "Share of mistakes" }).getByRole("listitem"),
  ).toHaveCount(6);
  await expect(sounds(page)).toBeHidden();
  await expect(pastTense).toMatchAriaSnapshot(`
    - listitem:
      - heading "Past tense for finished events Recurring" [level=3]
      - paragraph: Past simple · 4 times in the last 30 days, 6 in total
      - list:
        - listitem:
          - paragraph: "You said: “the team finish the release on Friday” Better: the team finished the release on Friday"
          - link "Thu 22 Oct, 18:30"
  `);
  // A rule that matches the title up to case and spacing isn't repeated next to the counts.
  await expect(
    pattern("Comparatives with -er").getByText("Once in the last 30 days", { exact: true }),
  ).toBeVisible();
  await pastTense.getByRole("link", { name: "Thu 22 Oct, 18:30" }).click();

  await expect(page).toHaveURL(`/stats/sessions/${sessionId(13)}`);
});

test("pages patterns by five and resets with the period", async ({ page }) => {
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
});

test("holds the mistakes back until a conversation has feedback", async ({ page }) => {
  await openStats(page, "/stats?period=7", { stats: { en: feedbackOnlyBeforeThisWeek } });

  await expect(mistakes(page)).toContainText("feedback is ready");
});

test("marks the titles and the examples with their languages", async ({ page }) => {
  await openStats(page, "/stats?language=es", {
    settings: { explanationLanguage: "fr" },
    stats: { es: sampleStats },
  });
  const titles = mistakes(page).getByText("Articles before singular nouns", { exact: true });

  await expect(titles).toHaveCount(2);
  await expect(titles.first()).toHaveAttribute("lang", "fr");
  await expect(titles.last()).toHaveAttribute("lang", "fr");
  await expect(mistakes(page).getByText("“she is engineer”")).toHaveAttribute("lang", "es");
  await expect(mistakes(page).getByText("she is an engineer", { exact: true })).toHaveAttribute(
    "lang",
    "es",
  );
});

test("lists the sounds that came out differently, five at a time", async ({ page }) => {
  await openStats(page, "/stats", { stats: { en: soundStats } });
  const titles = sounds(page).getByRole("heading", { level: 3 });
  const think = sounds(page)
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { name: "th as in think sounds like s" }) });

  await expect(think).toMatchAriaSnapshot(`
    - listitem:
      - heading "th as in think sounds like s Recurring" [level=3]
      - list:
        - listitem:
          - text: think, nothing, both
          - link "Thu 22 Oct, 18:30"
      - paragraph: "Tip: Put the tip of your tongue between your teeth and blow gently. For s it stays behind the teeth."
  `);

  await page.getByText("All time", { exact: true }).click();
  await expect(titles).toHaveCount(5);
  await sounds(page).getByRole("button", { name: "Show 1 more" }).click();
  await expect(titles).toHaveCount(6);

  await think.getByRole("link", { name: "Wed 14 Oct, 18:30" }).click();
  await expect(page).toHaveURL(`/stats/sessions/${sessionId(10)}`);
});

test("the calendar always covers 12 weeks", async ({ page }) => {
  await openStats(page);
  const table = calendar(page).getByRole("table", {
    name: "14 practice days in the last 12 weeks",
  });
  const fridays = table.getByRole("row", { name: /^Friday/ }).getByRole("cell");

  await expect(table.getByRole("row")).toHaveCount(7);
  await expect(table.getByRole("row").first()).toHaveAccessibleName(/^Monday/);
  await expect(table.getByRole("cell", { name: /\w/ })).toHaveCount(82);
  await expect(fridays.last()).toHaveAccessibleName("Friday 23 October: 1 conversation");

  await page.getByText("7 days", { exact: true }).click();
  await expect(conversations(page).getByRole("link")).toHaveCount(3);
  await expect(table).toBeVisible();
});

test("stays readable in forced colors", async ({ page }) => {
  await page.emulateMedia({ forcedColors: "active" });
  await openStats(page);
  const swatches = calendar(page).getByText("Less").locator("span span");
  const firstDot = paceChart(page).getByRole("link").first().locator("span");

  await expect(page.getByRole("radio", { name: "30 days" })).toBeChecked();
  const unchecked = await background(page.getByText("7 days", { exact: true }));
  await expect(page.getByText("30 days", { exact: true })).not.toHaveCSS(
    "background-color",
    unchecked,
  );
  const body = await background(page.locator("body"));
  await expect(firstDot).not.toHaveCSS("background-color", body);
  await expect
    .poll(() =>
      swatches.evaluateAll(
        (spans) => new Set(spans.map((span) => getComputedStyle(span).backgroundColor)).size,
      ),
    )
    .toBe(5);
});
