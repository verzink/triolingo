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

async function talkAndEnd(page: Page) {
  await page.getByRole("button", { name: "Start" }).click();
  await expect(page.getByRole("status")).toHaveText("Listening");
  await page.getByRole("button", { name: "End" }).click();
}

test("looks for waiting checks on open and again at the review", async ({ page }) => {
  await mockBackend(page, { pronunciationModel: true, analysis: ["queued", "reviewing"] });
  const paths = requestedPaths(page);

  await page.goto("/");
  await expect.poll(() => paths).toContain(pendingPath);
  await talkAndEnd(page);

  await expect.poll(() => pathsAfter(paths, analysisPath, 2)).toContain(pendingPath);
});

test("never looks while the pronunciation model is missing", async ({ page }) => {
  await mockBackend(page, { pronunciationModel: false });
  const paths = requestedPaths(page);

  await page.goto("/");
  await talkAndEnd(page);

  await expect.poll(() => pathsAfter(paths, uploadPath, 1)).toContain("/api/health");
  expect(paths).not.toContain(pendingPath);
});
