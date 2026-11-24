import { expect, type Locator, type Page, test } from "@playwright/test";
import { defaultSettings, type Settings } from "@triolingo/shared/settings";
import { allAvailable } from "../src/api/test-health";
import { mockHealth, mockSettings } from "./backend";
import { expectStill } from "./motion";

const microphoneHelp = "The one you'll talk into.";
const hiddenMicrophonesHelp = `${microphoneHelp} Others show up once you allow microphone access.`;
const hideMicrophonesUntilOneOpens = `{
  const { mediaDevices } = navigator;
  const enumerateDevices = mediaDevices.enumerateDevices.bind(mediaDevices);
  const getUserMedia = mediaDevices.getUserMedia.bind(mediaDevices);
  let opened = false;
  mediaDevices.enumerateDevices = async () =>
    opened ? enumerateDevices() : [{ deviceId: "", kind: "audioinput", label: "" }];
  mediaDevices.getUserMedia = async (constraints) => {
    const stream = await getUserMedia(constraints);
    opened = true;
    return stream;
  };
}`;

function backgroundOf(element: Locator) {
  return element.evaluate((node) => getComputedStyle(node).backgroundColor);
}

function borderOf(element: Locator) {
  return element.evaluate((node) => getComputedStyle(node).borderColor);
}

function hiddenUnderTheNotice(control: Locator) {
  return control.evaluate((element) => {
    const notice = document.querySelector("[role=alert]")?.getBoundingClientRect();
    const box = element.getBoundingClientRect();
    return (
      notice !== undefined &&
      box.top >= notice.top &&
      box.bottom <= notice.bottom &&
      box.left >= notice.left &&
      box.right <= notice.right
    );
  });
}

async function openSettings(page: Page, settings?: Partial<Settings>) {
  const backend = await mockSettings(page, settings);
  await page.goto("/settings");
  return backend;
}

function sectionLink(page: Page, name: string) {
  return page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name });
}

function modelTile(page: Page, name: string) {
  return page.locator("label", { has: page.getByRole("radio", { name }) });
}

test("saves each change right away and keeps it after a reload", async ({ page }) => {
  const backend = await openSettings(page);
  const name = page.getByRole("textbox", { name: "Your name" });
  const travel = page.getByRole("checkbox", { name: "Travel" });
  const fifteenMinutes = page.getByRole("radio", { name: "15 minutes" });
  const memory = page.getByRole("switch", { name: "Memory" });
  const feedbackLanguage = page.getByRole("combobox", { name: "Feedback language" });

  await name.fill("Mia");
  await name.press("Tab");
  await travel.click();
  await fifteenMinutes.click();
  await memory.click();
  await feedbackLanguage.selectOption({ label: "Ukrainian" });

  await expect
    .poll(() => backend.patches)
    .toEqual([
      { name: "Mia" },
      { goals: ["travel"] },
      { sessionMinutes: 15 },
      { memory: false },
      { explanationLanguage: "uk" },
    ]);
  await page.reload();
  await expect(name).toHaveValue("Mia");
  await expect(name).toHaveAttribute("autocomplete", "given-name");
  for (const checked of [travel, fifteenMinutes]) {
    await expect(checked).toBeChecked();
  }
  await expect(memory).not.toBeChecked();
  await expect(feedbackLanguage).toHaveValue("uk");
});

test("rolls back a failed save without covering a tab stop", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const backend = await openSettings(page);
  const alert = page.getByRole("alert");
  const focused = page.locator("main :focus");
  backend.failNextSave();
  await page.getByRole("radio", { name: "20 minutes" }).click();
  await expect(alert).toBeVisible();
  await expect(page.getByRole("radio", { name: "10 minutes" })).toBeChecked();
  await page.getByRole("heading", { level: 1 }).click();

  const reached: string[] = [];
  const hidden: string[] = [];
  await page.keyboard.press("Tab");
  while ((await focused.count()) > 0) {
    const name = await focused.ariaSnapshot();
    reached.push(name);
    if (await hiddenUnderTheNotice(focused)) {
      hidden.push(name);
    }
    await page.keyboard.press("Tab");
  }

  expect(reached.at(-1)).toBe('- button "Delete all practice data"');
  expect(hidden).toEqual([]);
  await page.getByRole("radio", { name: "15 minutes" }).click();
  await expect(alert).toBeHidden();
  await expect(page.getByRole("radio", { name: "15 minutes" })).toBeChecked();
});

test("jumps to a section and marks the one in view", async ({ page }) => {
  await openSettings(page);
  await expect(sectionLink(page, "Model")).toHaveAttribute("data-current");

  await sectionLink(page, "Partner").click();

  await expect(page).toHaveURL(/#partner$/);
  await expect(page.getByRole("heading", { name: "Partner" })).toBeInViewport();
  await expect(sectionLink(page, "Partner")).toHaveAttribute("data-current");
  await page.keyboard.press("End");
  await expect(sectionLink(page, "App")).toHaveAttribute("data-current");
  await expect(sectionLink(page, "Partner")).not.toHaveAttribute("data-current");
});

test("saves the partner model and keeps it after a reload", async ({ page }) => {
  const backend = await openSettings(page);
  const sonnet = page.getByRole("radio", { name: "Claude Sonnet 5.5" });

  await expect(page.getByRole("radio", { name: "GPT-6.2 Astra" })).toBeChecked();
  await modelTile(page, "Claude Sonnet 5.5").click();

  await expect.poll(() => backend.patches).toEqual([{ partnerModel: "claude-sonnet-5-5" }]);
  await page.reload();
  await expect(sonnet).toBeChecked();
  await expect(sonnet).toHaveAccessibleDescription("Fastest");
});

test("shows Gemini 4 Carbon as coming soon and skips it with the arrow keys", async ({ page }) => {
  const backend = await openSettings(page);
  const gemini = page.getByRole("radio", { name: "Gemini 4 Carbon" });
  const geminiTile = modelTile(page, "Gemini 4 Carbon");
  const astra = page.getByRole("radio", { name: "GPT-6.2 Astra" });

  await expect(gemini).toBeDisabled();
  await expect(gemini).toHaveAccessibleDescription("Smartest Coming soon");
  await expect(geminiTile).toHaveCSS("cursor", "default");
  await expect(geminiTile.locator("canvas")).toHaveCount(1);
  await geminiTile.click({ force: true });
  await expect(gemini).not.toBeChecked();
  await astra.focus();
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByRole("radio", { name: "Claude Sonnet 5.5" })).toBeChecked();
  await page.keyboard.press("ArrowRight");

  await expect(astra).toBeChecked();
  await expect
    .poll(() => backend.patches)
    .toEqual([{ partnerModel: "claude-sonnet-5-5" }, { partnerModel: "gpt-6-astra" }]);
});

test("greys out a model without its key", async ({ page }) => {
  const backend = await openSettings(page);
  await mockHealth(page, true, { ...allAvailable, "gpt-6-astra": false });
  await page.reload();
  const astra = page.getByRole("radio", { name: "GPT-6.2 Astra" });

  await expect(astra).toBeDisabled();
  await expect(astra).toHaveAccessibleDescription("Temporarily unavailable");
  await expect(modelTile(page, "GPT-6.2 Astra").locator("canvas")).toHaveCount(0);
  await modelTile(page, "GPT-6.2 Astra").click({ force: true });

  await expect(astra).not.toBeChecked();
  expect(backend.patches).toEqual([]);
});

test("lets the snow drift and holds it still with reduced motion", async ({ page }) => {
  await openSettings(page);
  const astra = modelTile(page, "GPT-6.2 Astra");
  const first = await astra.screenshot();

  await expect.poll(() => astra.screenshot()).not.toEqual(first);
  await page.getByRole("switch", { name: "Reduce motion" }).click();
  await expectStill(astra);
});

test("saves the voice for the practice language and plays its sample", async ({ page }) => {
  const backend = await openSettings(page, { practiceLanguage: "es" });
  const play = page.getByRole("button", { name: "Play a sample" });

  await page.getByRole("combobox", { name: "Voice" }).selectOption({ label: "Javier · Mexican" });
  await expect
    .poll(() => backend.patches)
    .toEqual([{ voices: { ...defaultSettings.voices, es: "aura-2-javier-es" } }]);
  await play.click();

  await expect(page.getByRole("button", { name: "Stop the sample" })).toBeVisible();
  await expect.poll(() => backend.samples).toEqual(["https://samples.test/aura-2-javier-es.wav"]);
  await expect(play).toBeVisible();
});

test("saves the speaking speed and hides it for French", async ({ page }) => {
  const backend = await openSettings(page);
  const faster = page.getByRole("radio", { name: "A little faster" });

  await faster.click();
  await page.getByRole("combobox", { name: "Practice language" }).selectOption({ label: "French" });

  await expect.poll(() => backend.patches).toEqual([{ speed: 1.1 }, { practiceLanguage: "fr" }]);
  await expect(faster).toBeHidden();
  await expect(page.getByRole("combobox", { name: "Voice" })).toHaveValue("aura-2-agathe-fr");
});

test("offers to download the model only while it's missing", async ({ page }) => {
  await openSettings(page);
  const pronunciation = page.getByRole("switch", { name: "Check my pronunciation" });
  const download = page.getByRole("button", { name: "Download it now" });
  await expect(pronunciation).toBeChecked();
  await expect(pronunciation).toHaveAccessibleDescription(/like Chrome\.$/);

  await mockHealth(page, false);
  await page.reload();
  await expect(pronunciation).toHaveAccessibleDescription(/model isn't installed yet\.$/);
  await expect(download).toBeVisible();

  await mockHealth(page, true);
  await page.getByRole("link", { name: "Home" }).click();
  await expect(pronunciation).toBeHidden();
  await page.getByRole("link", { name: "Settings" }).click();
  await expect(pronunciation).toHaveAccessibleDescription(/like Chrome\.$/);
  await expect(download).toBeHidden();
});

test("applies reduced motion right away and saves the app switches", async ({ page }) => {
  const backend = await openSettings(page);

  await page.getByRole("switch", { name: "Reduce motion" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-motion", "reduce");
  await page.getByRole("switch", { name: "Subtitles" }).click();

  await expect.poll(() => backend.patches).toEqual([{ reduceMotion: true }, { subtitles: true }]);
});

test("lists the microphones and keeps the chosen one", async ({ page }) => {
  const backend = await openSettings(page);
  const microphone = page.getByRole("combobox", { name: "Microphone" });

  await expect(microphone.getByRole("option")).toHaveText([
    "System default",
    "Fake Audio Input 1",
    "Fake Audio Input 2",
  ]);
  const secondId = await microphone
    .getByRole("option", { name: "Fake Audio Input 2" })
    .getAttribute("value");
  await microphone.selectOption({ label: "Fake Audio Input 2" });

  await expect.poll(() => backend.patches).toEqual([{ microphoneId: secondId }]);
  await page.reload();
  await expect(microphone.getByRole("option", { selected: true })).toHaveText("Fake Audio Input 2");
});

test("tests the microphone without saving and names the microphones", async ({ page }) => {
  await page.addInitScript(hideMicrophonesUntilOneOpens);
  const backend = await openSettings(page);
  const microphone = page.getByRole("combobox", { name: "Microphone" });
  const meter = page.getByRole("meter", { name: "Microphone level" });

  await expect(microphone.getByRole("option")).toHaveText(["System default"]);
  await expect(microphone).toHaveAccessibleDescription(hiddenMicrophonesHelp);
  await page.getByRole("button", { name: "Test the microphone" }).click();

  await expect(meter).toBeVisible();
  await expect(microphone.getByRole("option")).toHaveCount(3);
  await expect(microphone).toHaveAccessibleDescription(microphoneHelp);
  await expect
    .poll(async () => Number(await meter.getAttribute("aria-valuenow")), { intervals: [20] })
    .toBeGreaterThan(0);
  await page.getByRole("button", { name: "Stop the test" }).click();

  await expect(meter).toBeHidden();
  expect(backend.patches).toEqual([]);
});

test("keeps states visible in forced colors", async ({ page }) => {
  await page.emulateMedia({ forcedColors: "active" });
  await openSettings(page, { memory: true, reduceMotion: false });
  await expect(page.getByRole("radio", { name: "Gemini 4 Carbon" })).toBeDisabled();
  const on = page.getByRole("switch", { name: "Memory" });
  const off = page.getByRole("switch", { name: "Reduce motion" });
  const tileBorders = await Promise.all(
    ["Claude Sonnet 5.5", "GPT-6.2 Astra", "Gemini 4 Carbon"].map((name) =>
      borderOf(modelTile(page, name)),
    ),
  );

  expect(new Set(tileBorders).size).toBe(3);
  await expect(modelTile(page, "GPT-6.2 Astra").locator("canvas")).toBeHidden();

  await expect(on).not.toHaveCSS("background-color", await backgroundOf(off));
  await expect(on.locator("span")).not.toHaveCSS(
    "background-color",
    await backgroundOf(off.locator("span")),
  );
  expect(await borderOf(sectionLink(page, "Model"))).not.toBe(
    await borderOf(sectionLink(page, "About you")),
  );
  await page.getByRole("button", { name: "Test the microphone" }).click();

  await expect(
    page.getByRole("meter", { name: "Microphone level" }).locator(":scope > div > div"),
  ).not.toHaveCSS("background-color", await backgroundOf(page.locator("body")));
});

test("warns about a missing saved microphone", async ({ page }) => {
  const backend = await openSettings(page, { microphoneId: "unplugged" });
  const microphone = page.getByRole("combobox", { name: "Microphone" });
  const alert = page.getByRole("alert");

  await expect(microphone.getByRole("option", { selected: true })).toHaveText(
    "Saved microphone (not connected)",
  );
  await page.getByRole("button", { name: "Test the microphone" }).click();

  await expect(alert).toBeVisible();
  await expect(page.getByRole("meter")).toBeHidden();
  await microphone.selectOption({ label: "System default" });

  await expect.poll(() => backend.patches).toEqual([{ microphoneId: null }]);
  await expect(alert).toBeHidden();
});

test("asks before deleting all practice data", async ({ page }) => {
  const backend = await openSettings(page);
  const deleteAll = page.getByRole("button", { name: "Delete all practice data" });
  const dialog = page.getByRole("alertdialog", { name: "Delete all practice data?" });

  await deleteAll.click();
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(deleteAll).toBeFocused();
  expect(backend.dataRequests).toEqual([]);

  await deleteAll.click();
  await dialog.getByRole("button", { name: "Delete everything" }).click();

  await expect(page.getByRole("status")).toHaveText("Your practice data has been deleted.");
  await expect.poll(() => backend.dataRequests).toEqual(["DELETE"]);
  expect(backend.patches).toEqual([]);
});
