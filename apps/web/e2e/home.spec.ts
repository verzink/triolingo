import { expect, type Page, test } from "@playwright/test";
import { sampleReport } from "../src/report/test-report";
import { mockBackend, mockSettings } from "./backend";

const opening = "Hi, I'm Alex. What would you like to talk about?";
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

async function startTalking(page: Page, options?: Parameters<typeof mockBackend>[1]) {
  const backend = await mockBackend(page, options);
  await page.goto("/");
  await page.getByRole("button", { name: "Start" }).click();
  await expect(page.getByRole("status")).toHaveText("Listening");
  return backend;
}

function subtitle(page: Page, speaker: string) {
  return page.getByRole("paragraph").filter({ has: page.getByText(speaker, { exact: true }) });
}

test("End saves the recording", async ({ page }) => {
  const backend = await startTalking(page);
  const timeLeft = page.getByText(/^(10:00|9:5\d) left$/);
  const nav = page.getByRole("navigation", { name: "Main" });
  await expect(timeLeft).toBeVisible();
  await expect(nav).toBeHidden();

  await page.getByRole("button", { name: "End" }).click();

  await expect(page.getByRole("status")).toHaveText("Conversation saved");
  await expect(timeLeft).toBeHidden();
  await expect(nav).toBeVisible();
  expect(backend.uploads).toHaveLength(1);
  expect(backend.uploads[0]).toMatchObject({ method: "POST", contentType: "audio/wav" });
  expect(backend.uploads[0]?.body?.toString("latin1", 0, 4)).toBe("RIFF");
});

test("says there was nothing to save when the server keeps nothing", async ({ page }) => {
  await startTalking(page, { kept: false });

  await page.getByRole("button", { name: "End" }).click();

  await expect(page.getByRole("status")).toHaveText("Nothing to save");
  await expect(page.getByText("You didn't say anything this time.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Feedback" })).toBeHidden();
});

test("feedback card retries a failed analysis and opens the report", async ({ page }) => {
  const backend = await startTalking(page, { analysis: ["failed", "transcribing", "done"] });
  await page.getByRole("button", { name: "End" }).click();

  const feedback = page.getByRole("region", { name: "Feedback" });
  const status = feedback.locator("[aria-live=polite]");
  const fullReport = feedback.getByRole("link", { name: "Read the full report" });
  await feedback.getByRole("button", { name: "Try again" }).click();

  await expect(status).toBeFocused();
  await expect(feedback).toContainText("Transcribing what you said");
  await expect(fullReport).toBeHidden();
  await expect(feedback.getByText(sampleReport.summary)).toHaveAttribute(
    "lang",
    sampleReport.explanationLanguage,
  );
  await expect(status).toBeFocused();
  expect(backend.retries).toEqual(["POST"]);

  await fullReport.click();

  await expect(page).toHaveURL(`/stats/sessions/${sampleReport.sessionId}`);
});

test("deleting practice data forgets the finished conversation", async ({ page }) => {
  await startTalking(page, { settings: {}, analysis: ["done"] });
  await page.getByRole("button", { name: "End" }).click();
  await expect(page.getByRole("region", { name: "Feedback" })).toContainText(sampleReport.summary);

  await page.getByRole("link", { name: "Settings" }).click();
  await page.getByRole("button", { name: "Delete all practice data" }).click();
  await page.getByRole("button", { name: "Delete everything" }).click();
  await expect(page.getByRole("status")).toContainText("deleted");
  await page.getByRole("link", { name: "Home" }).click();

  await expect(page.getByRole("status")).toHaveText("Ready when you are");
  await expect(page.getByRole("region", { name: "Feedback" })).toBeHidden();
});

test("blames a missing saved microphone, not the learner's silence", async ({ page }) => {
  await mockBackend(page, { settings: { microphoneId: "unplugged" }, kept: false });
  const settingsLoaded = page.waitForResponse("**/api/settings");
  await page.goto("/");
  await settingsLoaded;

  await page.getByRole("button", { name: "Start" }).click();

  await expect(page.getByRole("alert")).toHaveText(/microphone/);
  await expect(page.getByRole("status")).toHaveText("Nothing to save");
  await expect(page.getByText("You didn't say anything this time.")).toBeHidden();
});

test("saves and explains when the microphone goes away", async ({ page }) => {
  await page.addInitScript(unplugMicrophonesOnCue);
  const backend = await startTalking(page);

  await page.evaluate(() => window.dispatchEvent(new Event("unplug")));

  await expect(page.getByRole("alert")).toHaveText(/microphone/);
  await expect(page.getByRole("status")).toHaveText("Conversation saved");
  expect(backend.uploads).toHaveLength(1);
});

test("explains a failed start and offers to start again", async ({ page }) => {
  await mockBackend(page, { startFails: true });
  await page.goto("/");

  await page.getByRole("button", { name: "Start" }).click();

  await expect(page.getByRole("alert")).toHaveText(/Couldn't start/);
  await expect(page.getByRole("status")).toHaveText("Ready when you are");
  await expect(page.getByRole("button", { name: "Start" })).toBeEnabled();
});

test("re-uploads the same recording after a failed upload", async ({ page }) => {
  const backend = await startTalking(page, { uploadFailsOnce: true });

  await page.getByRole("button", { name: "End" }).click();
  await expect(page.getByRole("status")).toHaveText("Couldn't save the conversation");
  await page.getByRole("button", { name: "Try again" }).click();

  await expect(page.getByRole("status")).toHaveText("Conversation saved");
  const [first, retry] = backend.uploads;
  expect(backend.uploads).toHaveLength(2);
  expect(retry?.body).toEqual(first?.body);
});

test("a double click on the main button counts once", async ({ page }) => {
  const backend = await mockBackend(page);
  await page.goto("/");

  await page.getByRole("button", { name: "Start" }).dblclick({ delay: 100 });
  await expect(page.getByRole("status")).toHaveText("Listening");
  expect(backend.uploads).toEqual([]);

  await page.getByRole("button", { name: "End" }).dblclick({ delay: 100 });
  await expect(page.getByRole("status")).toHaveText("Conversation saved");
  expect(backend.uploads).toHaveLength(1);
});

test("holding Enter presses the main button once", async ({ page }) => {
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

test("draws an edge around the Start button in forced colors", async ({ page }) => {
  await page.emulateMedia({ forcedColors: "active" });
  await mockBackend(page);
  await page.goto("/");
  const start = page.getByRole("button", { name: "Start" });

  await expect(start).toHaveCSS("border-style", "solid");
  await expect(start).toHaveCSS("border-width", "1px");
  await expect(start).not.toHaveCSS("border-color", "rgba(0, 0, 0, 0)");
});

test("answers out loud, with subtitles in the practice language", async ({ page }) => {
  const backend = await startTalking(page, {
    settings: { subtitles: true },
    practiceLanguage: "es",
    replies: ["Qué bien. ¿Adónde fuiste?"],
  });

  backend.learnerSays("Fui a la playa.");

  await expect(page.getByRole("status")).toHaveText("Speaking");
  await expect(subtitle(page, "Alex")).toContainText("Qué bien. ¿Adónde fuiste?");
  await expect(page.getByRole("status")).toHaveText("Listening");
  await expect(subtitle(page, "You")).toContainText("Fui a la playa.");
  await expect(page.getByText("¿Adónde fuiste?")).toHaveAttribute("lang", "es");
  await expect(page.getByText("Fui a la playa.")).toHaveAttribute("lang", "es");
  await expect(page.getByText("You", { exact: true })).not.toHaveAttribute("lang");
  expect(backend.replyRequests).toMatchObject([{ learnerTurns: [{ text: "Fui a la playa." }] }]);
  expect(backend.spoken).toEqual(["Qué bien.", "¿Adónde fuiste?"]);
});

test("drops the failed reply notice when the conversation is over", async ({ page }) => {
  const backend = await startTalking(page);

  backend.learnerSays("I work as a designer.");
  await expect(page.getByRole("alert")).toHaveText("No reply that time. Try saying it again.");
  await page.getByRole("button", { name: "End" }).click();

  await expect(page.getByRole("status")).toHaveText("Conversation saved");
  await expect(page.getByRole("alert")).toBeHidden();
});

test("subtitles follow the setting and the toggle", async ({ page }) => {
  await startTalking(page, {
    settings: { subtitles: false },
    firstSpeaker: "partner",
    replies: [opening],
  });
  await expect(subtitle(page, "Alex")).toBeHidden();

  await page.getByRole("button", { name: "Subtitles", pressed: false }).click();
  await expect(subtitle(page, "Alex")).toContainText(opening);

  await page.getByRole("button", { name: "Subtitles", pressed: true }).click();
  await expect(subtitle(page, "Alex")).toBeHidden();
});

test("holding Space holds the reply until release", async ({ page }) => {
  const backend = await startTalking(page, {
    settings: { subtitles: true },
    replies: ["Nice to meet you. What do you design?"],
  });
  await expect(page.getByRole("button", { name: "End" })).toBeFocused();

  await page.keyboard.down("Space");
  await expect(page.getByRole("status")).toHaveText("Take your time");
  backend.learnerSays("I work as a designer.");
  await expect(subtitle(page, "You")).toContainText("I work as a designer.");
  await expect(page.getByRole("status")).toHaveText("Take your time");
  expect(backend.replyRequests).toEqual([]);

  await page.keyboard.up("Space");

  await expect(page.getByRole("status")).toHaveText("Speaking");
  expect(backend.replyRequests).toMatchObject([
    { learnerTurns: [{ text: "I work as a designer." }] },
  ]);
  expect(backend.uploads).toEqual([]);
});

test("guards the conversation against leaving the page", async ({ page }) => {
  await mockBackend(page);
  await page.goto("/stats");
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Home" }).click();
  await page.getByRole("button", { name: "Start" }).click();
  await expect(page.getByRole("status")).toHaveText("Listening");

  await page.goBack();

  await expect(page).toHaveURL("/");
  await expect(page.getByRole("status")).toHaveText("Listening");
  const dialogShown = page.waitForEvent("dialog");
  await page.close({ runBeforeUnload: true });
  const dialog = await dialogShown;
  expect(dialog.type()).toBe("beforeunload");
  await dialog.dismiss();
});

test("quick setup saves the language, topic and length", async ({ page }) => {
  const backend = await mockSettings(page);
  await page.goto("/");
  const quickSetup = page.getByRole("button", { name: "Quick setup" });
  await quickSetup.click();

  const dialog = page.getByRole("dialog", { name: "Quick setup" });
  await dialog.getByRole("combobox", { name: "Practice language" }).selectOption("Spanish");
  await dialog.getByRole("textbox", { name: "Topic or situation" }).fill("Booking a table");
  await dialog.getByRole("radio", { name: "15 minutes" }).click();
  await dialog.getByRole("button", { name: "Done" }).click();

  await expect(dialog).toBeHidden();
  await expect(quickSetup).toBeFocused();
  await expect
    .poll(() => backend.patches)
    .toEqual([{ practiceLanguage: "es" }, { context: "Booking a table" }, { sessionMinutes: 15 }]);
});

test("quick setup keeps a typed topic when it closes with Escape", async ({ page }) => {
  const backend = await mockSettings(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Quick setup" }).click();

  await page.getByRole("textbox", { name: "Topic or situation" }).fill("Booking a table");
  await page.keyboard.press("Escape");

  await expect(page.getByRole("dialog")).toBeHidden();
  await expect.poll(() => backend.patches).toEqual([{ context: "Booking a table" }]);
});

test("quick setup says when a change didn't save", async ({ page }) => {
  const backend = await mockSettings(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Quick setup" }).click();
  backend.failNextSave();

  await page.getByRole("radio", { name: "5 minutes", exact: true }).click();

  await expect(page.getByRole("alert")).toHaveText(/Couldn't save/);
  await expect(page.getByRole("radio", { name: "10 minutes" })).toBeChecked();
});
