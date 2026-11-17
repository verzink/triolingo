import { expect, type Locator } from "@playwright/test";

export async function expectStill(element: Locator) {
  await expect(async () => {
    const before = await element.screenshot();
    await element.page().waitForTimeout(500);
    expect(await element.screenshot()).toEqual(before);
  }).toPass({ timeout: 5000 });
}
