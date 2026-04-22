import { expect, type Page, test } from "@playwright/test";
import { statsNow } from "../src/stats/test-stats";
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
