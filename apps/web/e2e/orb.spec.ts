import { expect, type Locator, test } from "@playwright/test";

const idleOrb = "Partner ready to talk";

test.beforeEach(async ({ page }) => {
  await page.route("**/api/**", (route) => route.abort());
});

async function expectStill(orb: Locator) {
  await expect(async () => {
    const before = await orb.screenshot();
    await orb.page().waitForTimeout(500);
    expect(await orb.screenshot()).toEqual(before);
  }).toPass({ timeout: 5000 });
}

test("the orb on Home moves on its own", async ({ page }) => {
  await page.goto("/");
  const orb = page.getByRole("img", { name: idleOrb });
  await expect(orb).toBeVisible();

  const first = await orb.screenshot();

  await expect.poll(() => orb.screenshot()).not.toEqual(first);
});

test("holds still as soon as the system asks for reduced motion", async ({ page }) => {
  await page.goto("/");
  const orb = page.getByRole("img", { name: idleOrb });
  await expect(orb).toBeVisible();

  await page.emulateMedia({ reducedMotion: "reduce" });

  await expectStill(orb);
});

test("holds still while the settings load if reduced motion was saved", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.route("**/api/settings", (route) => route.fulfill({ json: { reduceMotion: true } }));
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-motion", "reduce");
  await page.route("**/api/settings", () => {});

  await page.reload();

  const orb = page.getByRole("img", { name: idleOrb });
  await expect(orb).toBeVisible();
  await expectStill(orb);
});
