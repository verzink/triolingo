import { expect, test } from "@playwright/test";

const routes = [
  { path: "/", heading: "Home", title: "triolingo" },
  { path: "/stats", heading: "Stats", title: "Stats · triolingo" },
  { path: "/settings", heading: "Settings", title: "Settings · triolingo" },
];

const idlePartner = "Your partner is ready to talk";

test.beforeEach(async ({ page }) => {
  await page.route("**/api/**", (route) => route.abort());
});

test("moves between pages through the main nav", async ({ page }) => {
  await page.goto("/settings");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Settings");
  await expect(page).toHaveTitle("Settings · triolingo");

  const nav = page.getByRole("navigation", { name: "Main" });

  for (const { path, heading, title } of routes) {
    await nav.getByRole("link", { name: heading }).click();

    await expect(page).toHaveURL(path);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(heading);
    await expect(page).toHaveTitle(title);
    await expect(nav.getByRole("link", { name: heading })).toHaveAttribute("aria-current", "page");
  }
});

test("shows the not-found page for an unknown path", async ({ page }) => {
  await page.goto("/missing");

  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Page not found");
  await expect(page).toHaveTitle("Page not found · triolingo");
});

test("shows the partner on Home with an outline that moves on its own", async ({ page }) => {
  await page.route("**/api/settings", (route) => route.abort());
  await page.goto("/");

  const outline = page.getByRole("img", { name: idlePartner }).locator("path").first();
  const before = await outline.getAttribute("d");

  expect(before).toMatch(/^M /);
  await expect.poll(() => outline.getAttribute("d")).not.toBe(before);
});

test("holds the partner still as soon as the system asks for reduced motion", async ({ page }) => {
  await page.route("**/api/settings", (route) => route.abort());
  await page.goto("/");
  const avatar = page.getByRole("img", { name: idlePartner });
  await expect(avatar).toBeVisible();

  await page.emulateMedia({ reducedMotion: "reduce" });

  await expect(async () => {
    const before = await avatar.innerHTML();
    await page.waitForTimeout(500);
    expect(await avatar.innerHTML()).toBe(before);
  }).toPass({ timeout: 5000 });
});

test("applies the saved theme and motion settings over the system ones", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.route("**/api/settings", (route) =>
    route.fulfill({ json: { theme: "dark", reduceMotion: true } }),
  );
  await page.goto("/");

  const html = page.locator("html");
  await expect(html).toHaveAttribute("data-theme", "dark");
  await expect(html).toHaveAttribute("data-motion", "reduce");
  await expect(page.locator("body")).toHaveCSS("background-color", "oklch(0.185 0.009 260)");
  await expect(page.locator('head > meta[name="theme-color"]')).toHaveAttribute(
    "content",
    "#101317",
  );
});

test("starts with the theme and motion saved last time while the settings load", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.route("**/api/settings", (route) =>
    route.fulfill({ json: { theme: "dark", reduceMotion: true } }),
  );
  await page.goto("/");
  const html = page.locator("html");
  await expect(html).toHaveAttribute("data-theme", "dark");
  await expect(html).toHaveAttribute("data-motion", "reduce");
  await page.route("**/api/settings", () => {});

  await page.reload();

  await expect(html).toHaveAttribute("data-theme", "dark");
  await expect(html).toHaveAttribute("data-motion", "reduce");
  await expect(page.locator("body")).toHaveCSS("background-color", "oklch(0.185 0.009 260)");
  await expect(page.locator('head > meta[name="theme-color"]')).toHaveAttribute(
    "content",
    "#101317",
  );
});

test("holds the partner still while the settings load when reduced motion was saved last time", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.route("**/api/settings", (route) =>
    route.fulfill({ json: { theme: "system", reduceMotion: true } }),
  );
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-motion", "reduce");
  await page.route("**/api/settings", () => {});

  await page.reload();

  const avatar = page.getByRole("img", { name: idlePartner });
  await expect(avatar).toBeVisible();
  await expect(async () => {
    const before = await avatar.innerHTML();
    await page.waitForTimeout(500);
    expect(await avatar.innerHTML()).toBe(before);
  }).toPass({ timeout: 5000 });
});

test("forgets the saved theme and motion once the settings follow the system again", async ({
  page,
}) => {
  let saved = { theme: "dark", reduceMotion: true };
  await page.route("**/api/settings", (route) => route.fulfill({ json: saved }));
  await page.goto("/");
  const html = page.locator("html");
  await expect(html).toHaveAttribute("data-theme", "dark");
  saved = { theme: "system", reduceMotion: false };
  await page.reload();
  await expect(html).not.toHaveAttribute("data-theme");
  await page.route("**/api/settings", () => {});

  await page.reload();

  await expect(html).not.toHaveAttribute("data-theme");
  await expect(html).not.toHaveAttribute("data-motion");
});

test("matches the browser bar to the system theme while no theme is saved", async ({ page }) => {
  await page.goto("/");

  await expect(
    page.locator('head > meta[name="theme-color"][media="(prefers-color-scheme: dark)"]'),
  ).toHaveAttribute("content", "#101317");
});
