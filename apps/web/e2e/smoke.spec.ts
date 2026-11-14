import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.route("**/api/**", (route) => route.abort());
});

test("dark page and browser bar", async ({ page }) => {
  await page.goto("/");

  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(4, 8, 26)");
  await expect(page.locator('head > meta[name="theme-color"]')).toHaveAttribute(
    "content",
    "#04081a",
  );
});

test("keeps reduced motion for the next load, until it's turned off", async ({ page }) => {
  let saved: { reduceMotion: boolean } | null = { reduceMotion: true };
  await page.route("**/api/settings", (route) => saved && route.fulfill({ json: saved }));
  await page.goto("/");
  const html = page.locator("html");
  await expect(html).toHaveAttribute("data-motion", "reduce");

  saved = null;
  await page.reload();
  await expect(html).toHaveAttribute("data-motion", "reduce");

  saved = { reduceMotion: false };
  await page.reload();
  await expect(html).not.toHaveAttribute("data-motion");

  saved = null;
  await page.reload();
  await expect(html).not.toHaveAttribute("data-motion");
});
