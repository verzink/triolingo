import { expect, type Page, test } from "@playwright/test";
import { sampleStats, statsNow } from "../src/stats/test-stats";
import { mockStats } from "./backend";

test.use({ timezoneId: Intl.DateTimeFormat().resolvedOptions().timeZone });

const afterRetries = { timeout: 15_000 };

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
