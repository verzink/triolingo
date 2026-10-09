import { expect, test } from "@playwright/test";
import { sampleCheck, sampleReport } from "../src/report/test-report";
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
  await expect(liveRegion).toHaveText("Your feedback is ready.");
});

test("says there's no feedback for a conversation without an analysis", async ({ page }) => {
  await mockBackend(page, { analysis: null });
  await page.goto(reportPath);

  await expect(page.getByText("There's no feedback for this conversation.")).toBeVisible();
});

test("keeps the focus on the status while a retried analysis runs", async ({ page }) => {
  const backend = await mockBackend(page, { analysis: ["failed", "done"] });
  await page.goto(reportPath);

  const status = page.locator("[aria-live=polite]");
  await page.getByRole("button", { name: "Try again" }).click();

  await expect(status).toBeFocused();
  await expect(page.getByText(sampleReport.summary)).toBeVisible();
  await expect(status).toBeFocused();
  expect(backend.retries).toEqual(["POST"]);
});

test("plays what the learner said for a mistake until the clip ends", async ({ page }) => {
  const backend = await mockBackend(page, { analysis: ["done"] });
  await page.goto(reportPath);

  const play = page.getByRole("button", { name: "Play “Last year I work on a big website”" });
  const stop = page.getByRole("button", { name: "Stop “Last year I work on a big website”" });
  await expect(page.getByRole("button", { name: /^Play/ })).toHaveCount(1);
  await play.click();

  await expect(stop).toBeVisible();
  await expect.poll(() => backend.snippets).toEqual([{ startMs: "41200", endMs: "43900" }]);
  await expect(play).toBeVisible();
});

test("stops the clip when the learner presses stop", async ({ page }) => {
  await mockBackend(page, { analysis: ["done"], clipSeconds: 30 });
  await page.goto(reportPath);

  const play = page.getByRole("button", { name: "Play “Last year I work on a big website”" });
  await play.click();
  await page.getByRole("button", { name: "Stop “Last year I work on a big website”" }).click();

  await expect(play).toBeVisible();
});

test("shows the pronunciation check and plays a word from it", async ({ page }) => {
  const backend = await mockBackend(page, {
    analysis: ["done"],
    report: { ...sampleReport, pronunciation: sampleCheck },
  });
  await page.goto(reportPath);

  await expect(page.getByRole("heading", { level: 2, name: "Pronunciation" })).toBeVisible();
  await expect(page.getByText("87.5% of the 160 sounds checked came out right.")).toBeVisible();
  await page.getByRole("button", { name: "Play “think”" }).click();

  await expect.poll(() => backend.snippets).toEqual([{ startMs: "27160", endMs: "27710" }]);
});

test("says how to install the pronunciation model while the check waits for it", async ({
  page,
}) => {
  await mockBackend(page, {
    analysis: ["done"],
    report: { ...sampleReport, pronunciation: { status: "pending" } },
    pronunciationModel: false,
  });
  await page.goto(reportPath);

  await expect(
    page.getByText(
      "Your pronunciation will be checked once the pronunciation model is installed: run bun run setup:model in the triolingo folder, then reload this page.",
    ),
  ).toBeVisible();
});
