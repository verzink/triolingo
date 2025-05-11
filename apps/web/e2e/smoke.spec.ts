import { expect, test } from "@playwright/test";

const routes = [
  { path: "/", heading: "Home", title: "triolingo" },
  { path: "/stats", heading: "Stats", title: "Stats · triolingo" },
  { path: "/settings", heading: "Settings", title: "Settings · triolingo" },
];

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
