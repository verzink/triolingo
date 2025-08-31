import { expect, type Page, test } from "@playwright/test";
import { mockBackend } from "./backend";

async function startTalking(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start" }).click();
  await expect(page.getByRole("status")).toHaveText("Listening");
}

test("uploads the recording when the learner ends the conversation", async ({ page }) => {
  const backend = await mockBackend(page);
  await startTalking(page);

  await page.getByRole("button", { name: "End" }).click();

  await expect(page.getByRole("status")).toHaveText("Conversation saved");
  await expect(page.getByText("Your feedback will show up here.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Start" })).toBeEnabled();
  expect(backend.uploads).toHaveLength(1);
  expect(backend.uploads[0]).toMatchObject({ method: "POST", contentType: "audio/wav" });
  expect(backend.uploads[0]?.body?.toString("latin1", 0, 4)).toBe("RIFF");
});

test("says there was nothing to save when the server keeps nothing", async ({ page }) => {
  await mockBackend(page, { kept: false });
  await startTalking(page);

  await page.getByRole("button", { name: "End" }).click();

  await expect(page.getByRole("status")).toHaveText("Nothing to save");
  await expect(page.getByText("You didn't say anything this time.")).toBeVisible();
});

test("explains a failed start and offers to start again", async ({ page }) => {
  await mockBackend(page, { startFails: true });
  await page.goto("/");

  await page.getByRole("button", { name: "Start" }).click();

  await expect(page.getByRole("alert")).toHaveText(
    "Couldn't start the conversation. Check that the server is running and try again.",
  );
  await expect(page.getByRole("status")).toHaveText("Ready when you are");
  await expect(page.getByRole("button", { name: "Start" })).toBeEnabled();
});

test("uploads the same recording again after a failed upload", async ({ page }) => {
  const backend = await mockBackend(page, { uploadFailsOnce: true });
  await startTalking(page);

  await page.getByRole("button", { name: "End" }).click();
  await expect(page.getByRole("status")).toHaveText("Couldn't save the conversation");
  await page.getByRole("button", { name: "Try again" }).click();

  await expect(page.getByRole("status")).toHaveText("Conversation saved");
  const [first, retry] = backend.uploads;
  expect(backend.uploads).toHaveLength(2);
  expect(retry?.body?.toString("latin1", 0, 4)).toBe("RIFF");
  expect(retry?.body).toEqual(first?.body);
});
