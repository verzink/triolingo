import { expect, type Page, test } from "@playwright/test";
import { sampleReport } from "../src/report/test-report";
import { mockBackend } from "./backend";

const pendingPath = "/api/pronunciation/pending";
const analysisPath = `/api/sessions/${sampleReport.sessionId}/analysis`;
const uploadPath = `/api/sessions/${sampleReport.sessionId}/end`;

function requestedPaths(page: Page): string[] {
  const paths: string[] = [];
  page.on("request", (request) => {
    paths.push(new URL(request.url()).pathname);
  });
  return paths;
}

function pathsAfter(paths: string[], path: string, occurrence: number): string[] {
  const positions = paths.flatMap((requested, index) => (requested === path ? [index] : []));
  const position = positions.at(occurrence - 1);
  return position === undefined ? [] : paths.slice(position + 1);
}

async function startTalking(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start" }).click();
  await expect(page.getByRole("status")).toHaveText("Listening");
}

test("looks for waiting pronunciation checks as soon as the app opens", async ({ page }) => {
  await mockBackend(page, { pronunciationModel: true });
  const paths = requestedPaths(page);

  await page.goto("/");

  await expect.poll(() => paths).toContain(pendingPath);
});

test("looks again once the saved conversation's analysis reaches the review", async ({ page }) => {
  await mockBackend(page, { pronunciationModel: true, analysis: ["queued", "reviewing"] });
  const paths = requestedPaths(page);
  await startTalking(page);

  await page.getByRole("button", { name: "End" }).click();

  await expect.poll(() => pathsAfter(paths, analysisPath, 2)).toContain(pendingPath);
});

test("never looks for waiting checks while the pronunciation model is missing", async ({
  page,
}) => {
  await mockBackend(page, { pronunciationModel: false });
  const paths = requestedPaths(page);
  await startTalking(page);

  await page.getByRole("button", { name: "End" }).click();

  await expect.poll(() => pathsAfter(paths, uploadPath, 1)).toContain("/api/health");
  expect(paths).not.toContain(pendingPath);
});
