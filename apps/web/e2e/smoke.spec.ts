import { expect, test } from "@playwright/test";

const pages = [
  { path: "/", heading: "Home" },
  { path: "/stats", heading: "Stats" },
  { path: "/settings", heading: "Settings" },
] as const;

for (const { path, heading } of pages) {
  test(`opens ${path} directly`, async ({ page }) => {
    await page.goto(path);

    await expect(page.getByRole("heading", { level: 1 })).toHaveText(heading);
  });
}

test("moves between pages through the main nav", async ({ page }) => {
  await page.goto("/settings");
  const nav = page.getByRole("navigation", { name: "Main" });

  for (const { path, heading } of pages) {
    await nav.getByRole("link", { name: heading }).click();

    await expect(page).toHaveURL(path);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(heading);
    await expect(nav.getByRole("link", { name: heading })).toHaveAttribute("aria-current", "page");
  }
});
