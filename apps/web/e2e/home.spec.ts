import { expect, type Page, test } from "@playwright/test";
import { sampleReport } from "../src/report/test-report";
import { mockBackend } from "./backend";

const opening = "Hi, I'm Alex. What would you like to talk about?";
const microphoneFailed =
  "Couldn't use the microphone. Check that it's connected and that your browser is allowed to use it, then try again.";
const unplugMicrophonesOnCue = `{
  const { mediaDevices } = navigator;
  const getUserMedia = mediaDevices.getUserMedia.bind(mediaDevices);
  mediaDevices.getUserMedia = async (constraints) => {
    const stream = await getUserMedia(constraints);
    window.addEventListener("unplug", () => {
      for (const track of stream.getTracks()) {
        track.dispatchEvent(new Event("ended"));
      }
    });
    return stream;
  };
}`;

async function startTalking(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start" }).click();
  await expect(page.getByRole("status")).toHaveText("Listening");
}

function subtitle(page: Page, speaker: string) {
  return page.getByRole("paragraph").filter({ has: page.getByText(speaker, { exact: true }) });
}

test("uploads the recording when the learner ends the conversation", async ({ page }) => {
  const backend = await mockBackend(page);
  await startTalking(page);

  await page.getByRole("button", { name: "End" }).click();

  await expect(page.getByRole("status")).toHaveText("Conversation saved");
  await expect(page.getByText("Getting your feedback ready")).toBeVisible();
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
  await expect(page.getByRole("heading", { name: "Feedback" })).toBeHidden();
});

test("follows the analysis after the conversation until the summary is ready", async ({ page }) => {
  await mockBackend(page, { analysis: ["transcribing", "reviewing", "done"] });
  await startTalking(page);

  await page.getByRole("button", { name: "End" }).click();

  const feedback = page.getByRole("region", { name: "Feedback" });
  const fullReport = feedback.getByRole("link", { name: "Read the full report" });
  await expect(feedback).toContainText("Transcribing what you said");
  await expect(fullReport).toBeHidden();
  await expect(feedback).toContainText("Reviewing your language");
  await expect(feedback).toContainText(sampleReport.summary);
  await expect(feedback.getByText(sampleReport.summary)).toHaveAttribute(
    "lang",
    sampleReport.explanationLanguage,
  );
  await expect(fullReport).toBeVisible();
});

test("retries a failed analysis from the feedback card", async ({ page }) => {
  const backend = await mockBackend(page, { analysis: ["failed", "done"] });
  await startTalking(page);
  await page.getByRole("button", { name: "End" }).click();

  const feedback = page.getByRole("region", { name: "Feedback" });
  const status = feedback.locator("[aria-live=polite]");
  await expect(feedback).toContainText("Your feedback didn't come through.");
  await feedback.getByRole("button", { name: "Try again" }).click();

  await expect(status).toBeFocused();
  await expect(feedback).toContainText(sampleReport.summary);
  await expect(status).toBeFocused();
  expect(backend.retries).toEqual(["POST"]);
});

test("opens the full report from the feedback card", async ({ page }) => {
  await mockBackend(page, { analysis: ["done"] });
  await startTalking(page);
  await page.getByRole("button", { name: "End" }).click();

  const feedback = page.getByRole("region", { name: "Feedback" });
  await expect(feedback).toContainText(sampleReport.summary);
  await feedback.getByRole("link", { name: "Read the full report" }).click();

  await expect(page).toHaveURL(`/stats/sessions/${sampleReport.sessionId}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Feedback");
  await expect(page).toHaveTitle("Feedback · triolingo");
  await expect(page.getByText(sampleReport.summary)).toBeVisible();
  await expect(
    page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Stats" }),
  ).toHaveAttribute("aria-current", "page");
});

test("forgets the finished conversation once all practice data is deleted", async ({ page }) => {
  await mockBackend(page, { settings: {}, analysis: ["done"] });
  await startTalking(page);
  await page.getByRole("button", { name: "End" }).click();
  await expect(page.getByRole("region", { name: "Feedback" })).toContainText(sampleReport.summary);

  await page.getByRole("link", { name: "Settings" }).click();
  await page.getByRole("button", { name: "Delete all practice data" }).click();
  await page.getByRole("button", { name: "Delete everything" }).click();
  await expect(page.getByRole("status")).toHaveText("Your practice data has been deleted.");
  await page.getByRole("link", { name: "Home" }).click();

  await expect(page.getByRole("status")).toHaveText("Ready when you are");
  await expect(page.getByRole("region", { name: "Feedback" })).toBeHidden();
});

test("blames the missing saved microphone, not the learner's silence", async ({ page }) => {
  await mockBackend(page, { settings: { microphoneId: "unplugged" }, kept: false });
  const settingsLoaded = page.waitForResponse("**/api/settings");
  await page.goto("/");
  await settingsLoaded;

  await page.getByRole("button", { name: "Start" }).click();

  await expect(page.getByRole("alert")).toHaveText(microphoneFailed);
  await expect(page.getByRole("status")).toHaveText("Nothing to save");
  await expect(page.getByText("You didn't say anything this time.")).toBeHidden();
});

test("saves the conversation and says why when the microphone goes away", async ({ page }) => {
  await page.addInitScript(unplugMicrophonesOnCue);
  const backend = await mockBackend(page);
  await startTalking(page);

  await page.evaluate(() => window.dispatchEvent(new Event("unplug")));

  await expect(page.getByRole("alert")).toHaveText(microphoneFailed);
  await expect(page.getByRole("status")).toHaveText("Conversation saved");
  expect(backend.uploads).toHaveLength(1);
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

test("treats a double click on the main button as a single press", async ({ page }) => {
  const backend = await mockBackend(page);
  await page.goto("/");

  await page.getByRole("button", { name: "Start" }).dblclick({ delay: 100 });
  await expect(page.getByRole("status")).toHaveText("Listening");
  expect(backend.uploads).toEqual([]);

  await page.getByRole("button", { name: "End" }).dblclick({ delay: 100 });
  await expect(page.getByRole("status")).toHaveText("Conversation saved");
  expect(backend.uploads).toHaveLength(1);
});

test("presses the main button once while Enter is held down", async ({ page }) => {
  const backend = await mockBackend(page, { replies: ["Nice to meet you. What do you design?"] });
  await page.goto("/");
  await page.getByRole("button", { name: "Start" }).focus();

  await page.keyboard.down("Enter");
  await expect(page.getByRole("status")).toHaveText("Listening");
  await page.keyboard.down("Enter");
  await page.keyboard.up("Enter");
  backend.learnerSays("I work as a designer.");

  await expect(page.getByRole("status")).toHaveText("Speaking");
  expect(backend.uploads).toEqual([]);
});

test("draws an edge around the Start button in forced colours", async ({ page }) => {
  await page.emulateMedia({ forcedColors: "active" });
  await mockBackend(page);
  await page.goto("/");
  const start = page.getByRole("button", { name: "Start" });

  await expect(start).toHaveCSS("border-style", "solid");
  await expect(start).toHaveCSS("border-width", "1px");
  await expect(start).not.toHaveCSS("border-color", "rgba(0, 0, 0, 0)");
});

test("answers the learner out loud and shows both sides as subtitles", async ({ page }) => {
  const backend = await mockBackend(page, { replies: ["Nice to meet you. What do you design?"] });
  await startTalking(page);

  backend.learnerSays("I work as a designer.");

  await expect(page.getByRole("status")).toHaveText("Speaking");
  await expect(subtitle(page, "Alex")).toContainText("Nice to meet you. What do you design?");
  await expect(page.getByRole("status")).toHaveText("Listening");
  await expect(subtitle(page, "You")).toContainText("I work as a designer.");
  expect(backend.replyRequests).toMatchObject([
    { learnerTurns: [{ text: "I work as a designer.", trigger: "model" }], wrapUp: false },
  ]);
  expect(backend.spoken).toEqual(["Nice to meet you.", "What do you design?"]);
});

test("drops the failed reply notice once the conversation is over", async ({ page }) => {
  const backend = await mockBackend(page);
  await startTalking(page);

  backend.learnerSays("I work as a designer.");
  await expect(page.getByRole("alert")).toHaveText(
    "Your partner couldn't answer that time. Try saying it again.",
  );
  await page.getByRole("button", { name: "End" }).click();

  await expect(page.getByRole("status")).toHaveText("Conversation saved");
  await expect(page.getByRole("alert")).toBeHidden();
});

test("lets the partner open the conversation", async ({ page }) => {
  const backend = await mockBackend(page, { firstSpeaker: "partner", replies: [opening] });
  await page.goto("/");

  await page.getByRole("button", { name: "Start" }).click();

  await expect(page.getByRole("status")).toHaveText("Speaking");
  await expect(subtitle(page, "Alex")).toContainText(opening);
  await expect(page.getByRole("status")).toHaveText("Listening");
  expect(backend.replyRequests).toEqual([{ learnerTurns: [], wrapUp: false }]);
  expect(backend.spoken).toEqual(["Hi, I'm Alex.", "What would you like to talk about?"]);
  await expect(subtitle(page, "You")).toHaveCount(0);
});

test("hides and shows the subtitles with the toggle", async ({ page }) => {
  await mockBackend(page, { firstSpeaker: "partner", replies: [opening] });
  await page.goto("/");
  await page.getByRole("button", { name: "Start" }).click();
  await expect(subtitle(page, "Alex")).toContainText(opening);

  await page.getByRole("button", { name: "Subtitles", pressed: true }).click();
  await expect(subtitle(page, "Alex")).toBeHidden();

  await page.getByRole("button", { name: "Subtitles", pressed: false }).click();
  await expect(subtitle(page, "Alex")).toContainText(opening);
});

test("starts with the subtitles hidden when the settings turn them off", async ({ page }) => {
  await mockBackend(page, {
    settings: { subtitles: false },
    firstSpeaker: "partner",
    replies: [opening],
  });
  await startTalking(page);

  await expect(page.getByRole("button", { name: "Subtitles", pressed: false })).toBeVisible();
  await expect(subtitle(page, "Alex")).toBeHidden();

  await page.getByRole("button", { name: "Subtitles" }).click();
  await expect(subtitle(page, "Alex")).toContainText(opening);
});

test("marks the subtitles with the language of the conversation", async ({ page }) => {
  const backend = await mockBackend(page, {
    practiceLanguage: "es",
    firstSpeaker: "partner",
    replies: ["¡Hola! ¿De qué quieres hablar hoy?"],
  });
  await startTalking(page);
  await expect(page.getByText("¿De qué quieres hablar hoy?")).toHaveAttribute("lang", "es");

  backend.learnerSays("Quiero hablar de mi viaje.");

  await expect(page.getByText("Quiero hablar de mi viaje.")).toHaveAttribute("lang", "es");
  await expect(page.getByText("You", { exact: true })).not.toHaveAttribute("lang");
});

test("waits for the learner while Space is held and answers once it is released", async ({
  page,
}) => {
  const backend = await mockBackend(page, { replies: ["Nice to meet you. What do you design?"] });
  await startTalking(page);
  await expect(page.getByRole("button", { name: "End" })).toBeFocused();

  await page.keyboard.down("Space");
  await expect(page.getByRole("status")).toHaveText("Take your time");
  backend.learnerSays("I work as a designer.");
  await expect(subtitle(page, "You")).toContainText("I work as a designer.");
  await expect(page.getByRole("status")).toHaveText("Take your time");
  expect(backend.replyRequests).toEqual([]);

  await page.keyboard.up("Space");

  await expect
    .poll(() => backend.replyRequests)
    .toMatchObject([{ learnerTurns: [{ text: "I work as a designer." }] }]);
  await expect(page.getByRole("status")).toHaveText("Speaking");
  await expect(page.getByRole("status")).toHaveText("Listening");
  expect(backend.uploads).toEqual([]);
});

test("shows the time left while the conversation runs", async ({ page }) => {
  await mockBackend(page);
  await startTalking(page);

  const timeLeft = page.getByText(/^(10:00|9:5\d) left$/);
  await expect(timeLeft).toBeVisible();

  await page.getByRole("button", { name: "End" }).click();
  await expect(page.getByRole("status")).toHaveText("Conversation saved");
  await expect(timeLeft).toBeHidden();
});

test("hides the main nav until the conversation is saved", async ({ page }) => {
  await mockBackend(page);
  await startTalking(page);

  const nav = page.getByRole("navigation", { name: "Main" });
  await expect(nav).toBeHidden();

  await page.getByRole("button", { name: "End" }).click();
  await expect(page.getByRole("status")).toHaveText("Conversation saved");
  await expect(nav).toBeVisible();
});

test("asks before the page closes during the conversation", async ({ page }) => {
  await mockBackend(page);
  await startTalking(page);

  const dialogShown = page.waitForEvent("dialog");
  await page.close({ runBeforeUnload: true });

  const dialog = await dialogShown;
  expect(dialog.type()).toBe("beforeunload");
  await dialog.dismiss();
});

test("stays on Home when the browser goes back during the conversation", async ({ page }) => {
  await mockBackend(page);
  await page.goto("/stats");
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Home" }).click();
  await page.getByRole("button", { name: "Start" }).click();
  await expect(page.getByRole("status")).toHaveText("Listening");

  await page.goBack();

  await expect(page).toHaveURL("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Home");
  await expect(page.getByRole("status")).toHaveText("Listening");
});
