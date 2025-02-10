import { expect, test } from "@playwright/test";

const routes = [
  { path: "/", heading: "Home" },
  { path: "/stats", heading: "Stats" },
  { path: "/settings", heading: "Settings" },
];

test("moves between pages through the main nav", async ({ page }) => {
  await page.goto("/settings");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Settings");

  const nav = page.getByRole("navigation", { name: "Main" });

  for (const { path, heading } of routes) {
    await nav.getByRole("link", { name: heading }).click();

    await expect(page).toHaveURL(path);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(heading);
    await expect(nav.getByRole("link", { name: heading })).toHaveAttribute("aria-current", "page");
  }
});
