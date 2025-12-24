import { expect, test } from "@playwright/test";
import { sampleReport } from "../src/report/test-report";
import { mockBackend } from "./backend";

test.use({ timezoneId: "UTC" });

const reportPath = `/stats/sessions/${sampleReport.sessionId}`;

test("follows the analysis until the report is ready", async ({ page }) => {
  await mockBackend(page, { analysis: ["reviewing", "done"] });
  await page.goto(reportPath);

  const liveRegion = page.locator("[aria-live=polite]");
  await expect(liveRegion).toContainText("Reviewing your language");

  await expect(
    page.getByText("12 October 2026 at 18:30 · English · 3 min 34 s of speaking"),
  ).toBeVisible();
  await expect(page.getByText(sampleReport.summary)).toBeVisible();
  for (const section of ["What went well", "Mistakes", "Your numbers"]) {
    await expect(page.getByRole("heading", { level: 2, name: section })).toBeVisible();
  }
  await expect(page.getByText("Last year I worked on a big website")).toBeVisible();
  await expect(liveRegion).toBeEmpty();
});

test("says there's no feedback for a conversation without an analysis", async ({ page }) => {
  await mockBackend(page, { analysis: null });
  await page.goto(reportPath);

  await expect(page.getByText("There's no feedback for this conversation.")).toBeVisible();
});
