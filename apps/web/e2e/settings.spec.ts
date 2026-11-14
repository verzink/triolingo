import { expect, type Locator, test } from "@playwright/test";
import { defaultSettings } from "@triolingo/shared/settings";
import { mockHealth, mockSettings } from "./backend";

const installCommand = /bun run setup:model/;
const microphoneHelp = "Your partner hears you through this one.";
const hiddenMicrophonesHelp = `${microphoneHelp} Your browser shows your microphones here once you let it use one.`;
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

test("shows the saved settings", async ({ page }) => {
  await mockSettings(page, {
    name: "Lena",
    level: "B2",
    practiceLanguage: "fr",
    sessionMinutes: 20,
    firstSpeaker: "learner",
  });
  await page.goto("/settings");
  const name = page.getByRole("textbox", { name: "Your name" });

  await expect(name).toHaveValue("Lena");
  await expect(name).toHaveAttribute("autocomplete", "given-name");
  await expect(page.getByRole("textbox", { name: "Your partner's name" })).toHaveAttribute(
    "autocomplete",
    "off",
  );
  await expect(page.getByRole("combobox", { name: "Your level" })).toHaveValue("B2");
  await expect(page.getByRole("combobox", { name: "Language", exact: true })).toHaveValue("fr");
  await expect(page.getByRole("radio", { name: "20 minutes" })).toBeChecked();
  await expect(page.getByRole("radio", { name: "You", exact: true })).toBeChecked();
});

test("saves each choice right away and keeps it after a reload", async ({ page }) => {
  const backend = await mockSettings(page);
  await page.goto("/settings");
  const language = page.getByRole("combobox", { name: "Language", exact: true });
  const fifteenMinutes = page.getByRole("radio", { name: "15 minutes" });

  await language.selectOption({ label: "Spanish" });
  await fifteenMinutes.click();

  await expect
    .poll(() => backend.patches)
    .toEqual([{ practiceLanguage: "es" }, { sessionMinutes: 15 }]);
  await page.reload();
  await expect(language).toHaveValue("es");
  await expect(fifteenMinutes).toBeChecked();
});

test("saves a text field once, when it loses focus", async ({ page }) => {
  const backend = await mockSettings(page);
  await page.goto("/settings");
  const name = page.getByRole("textbox", { name: "Your name" });

  await name.pressSequentially("  Mia ");
  await name.press("Tab");
  await expect.poll(() => backend.patches).toEqual([{ name: "Mia" }]);

  await name.click();
  await name.press("Tab");
  await page.getByRole("radio", { name: "15 minutes" }).click();
  await expect.poll(() => backend.patches).toEqual([{ name: "Mia" }, { sessionMinutes: 15 }]);
});

test("saves the goals in the same order whichever is ticked first", async ({ page }) => {
  const backend = await mockSettings(page);
  await page.goto("/settings");
  const travel = page.getByRole("checkbox", { name: "Travel" });

  await travel.click();
  await expect(travel).toBeChecked();
  await page.getByRole("checkbox", { name: "Work" }).click();

  await expect
    .poll(() => backend.patches)
    .toEqual([{ goals: ["travel"] }, { goals: ["work", "travel"] }]);
});

test("says when a change couldn't be saved and shows the saved value again", async ({ page }) => {
  const backend = await mockSettings(page);
  await page.goto("/settings");
  const alert = page.getByRole("alert");

  backend.failNextSave();
  await page.getByRole("radio", { name: "20 minutes" }).click();

  await expect(alert).toHaveText(
    "Couldn't save your last change. Check that the server is running and try again.",
  );
  await expect(page.getByRole("radio", { name: "10 minutes" })).toBeChecked();

  await page.getByRole("radio", { name: "15 minutes" }).click();

  await expect(alert).toBeHidden();
  await expect(page.getByRole("radio", { name: "15 minutes" })).toBeChecked();
});

test("never lets the failed-save notice hide a control the keyboard reaches on a small screen", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const backend = await mockSettings(page);
  await page.goto("/settings");
  const focused = page.locator("main :focus");
  backend.failNextSave();
  await page.getByRole("radio", { name: "20 minutes" }).click();
  await expect(page.getByRole("alert")).toBeVisible();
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
});

test("saves the partner's personality and memory and keeps them after a reload", async ({
  page,
}) => {
  const backend = await mockSettings(page);
  await page.goto("/settings");
  const curious = page.getByRole("radio", { name: "Curious" });
  const memory = page.getByRole("switch", { name: "Memory" });

  await curious.click();
  await memory.click();

  await expect.poll(() => backend.patches).toEqual([{ personality: "curious" }, { memory: false }]);
  await page.reload();
  await expect(curious).toBeChecked();
  await expect(memory).not.toBeChecked();
});

test("asks for the partner's name instead of saving a blank one", async ({ page }) => {
  const backend = await mockSettings(page);
  await page.goto("/settings");
  const partnerName = page.getByRole("textbox", { name: "Your partner's name" });
  const alert = page.getByRole("alert");

  await partnerName.clear();
  await partnerName.press("Tab");
  await expect(alert).toHaveText("Your partner needs a name.");
  await page.getByRole("radio", { name: "Very patient" }).click();
  await expect.poll(() => backend.patches).toEqual([{ patience: "veryPatient" }]);

  await partnerName.fill("Sam");
  await partnerName.press("Tab");

  await expect
    .poll(() => backend.patches)
    .toEqual([{ patience: "veryPatient" }, { partnerName: "Sam" }]);
  await expect(alert).toBeHidden();
});

test("saves the voice for the practice language and plays its sample", async ({ page }) => {
  const backend = await mockSettings(page, { practiceLanguage: "es" });
  await page.goto("/settings");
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

test("saves the speaking speed and says French voices keep their normal speed", async ({
  page,
}) => {
  const backend = await mockSettings(page);
  await page.goto("/settings");
  const faster = page.getByRole("radio", { name: "A little faster" });

  await faster.click();
  await expect.poll(() => backend.patches).toEqual([{ speed: 1.1 }]);
  await page
    .getByRole("combobox", { name: "Language", exact: true })
    .selectOption({ label: "French" });

  await expect.poll(() => backend.patches).toEqual([{ speed: 1.1 }, { practiceLanguage: "fr" }]);
  await expect(faster).toBeHidden();
  await expect(page.getByText("French voices always speak at their normal speed.")).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Voice" })).toHaveValue("aura-2-agathe-fr");
});

test("saves the feedback language and strictness and keeps them after a reload", async ({
  page,
}) => {
  const backend = await mockSettings(page);
  await page.goto("/settings");
  const feedbackLanguage = page.getByRole("combobox", { name: "Feedback language" });
  const allMistakes = page.getByRole("radio", { name: "All of them" });

  await feedbackLanguage.selectOption({ label: "Ukrainian" });
  await expect.poll(() => backend.patches).toEqual([{ explanationLanguage: "uk" }]);
  await allMistakes.click();

  await expect
    .poll(() => backend.patches)
    .toEqual([{ explanationLanguage: "uk" }, { strictness: "everything" }]);
  await page.reload();
  await expect(feedbackLanguage).toHaveValue("uk");
  await expect(allMistakes).toBeChecked();
});

test("turns the pronunciation check on and keeps it on after a reload", async ({ page }) => {
  const backend = await mockSettings(page);
  await page.goto("/settings");
  const pronunciationCheck = page.getByRole("switch", { name: "Check my pronunciation" });

  await expect(pronunciationCheck).not.toBeChecked();
  await pronunciationCheck.click();

  await expect.poll(() => backend.patches).toEqual([{ pronunciationCheck: true }]);
  await page.reload();
  await expect(pronunciationCheck).toBeChecked();
});

test("says how to install the pronunciation model until it's installed", async ({ page }) => {
  await mockSettings(page, {}, { pronunciationModel: false });
  await page.goto("/settings");
  const pronunciationCheck = page.getByRole("switch", { name: "Check my pronunciation" });

  await expect(pronunciationCheck).toHaveAccessibleDescription(installCommand);
  await expect(page.getByRole("code")).toHaveText("bun run setup:model");
  await mockHealth(page, true);
  await page.getByRole("link", { name: "Home" }).click();
  await expect(pronunciationCheck).toBeHidden();
  await page.getByRole("link", { name: "Settings" }).click();

  await expect(pronunciationCheck).not.toHaveAccessibleDescription(installCommand);
});

test("leaves the install note out while the server hasn't said the model is missing", async ({
  page,
}) => {
  await mockSettings(page);
  await page.goto("/settings");

  await expect(
    page.getByRole("switch", { name: "Check my pronunciation" }),
  ).toHaveAccessibleDescription(/such as Chrome\.$/);
});

test("applies the theme and reduced motion at once and saves the app choices", async ({ page }) => {
  const backend = await mockSettings(page);
  await page.goto("/settings");
  const html = page.locator("html");

  await page.getByRole("radio", { name: "Dark" }).click();
  await expect.poll(() => backend.patches).toEqual([{ theme: "dark" }]);
  await page.getByRole("switch", { name: "Reduce motion" }).click();

  await expect(html).toHaveAttribute("data-theme", "dark");
  await expect(html).toHaveAttribute("data-motion", "reduce");
  await expect.poll(() => backend.patches).toEqual([{ theme: "dark" }, { reduceMotion: true }]);

  await page.getByRole("radio", { name: "Match your system" }).click();
  await expect(html).not.toHaveAttribute("data-theme");
  await expect.poll(() => backend.patches.at(-1)).toEqual({ theme: "system" });
  await page.getByRole("switch", { name: "Subtitles" }).click();

  await expect.poll(() => backend.patches.at(-1)).toEqual({ subtitles: false });
});

test("lists the microphones and keeps the chosen one after a reload", async ({ page }) => {
  const backend = await mockSettings(page);
  await page.goto("/settings");
  const microphone = page.getByRole("combobox", { name: "Microphone" });
  const secondFake = microphone.getByRole("option", { name: "Fake Audio Input 2" });

  await expect(microphone.getByRole("option")).toHaveText([
    "System default",
    "Fake Audio Input 1",
    "Fake Audio Input 2",
  ]);
  await expect(microphone).toHaveAccessibleDescription(microphoneHelp);
  const secondFakeId = await secondFake.getAttribute("value");
  await microphone.selectOption({ label: "Fake Audio Input 2" });

  await expect.poll(() => backend.patches).toEqual([{ microphoneId: secondFakeId }]);
  await page.reload();
  await expect(microphone.getByRole("option", { selected: true })).toHaveText("Fake Audio Input 2");
});

test("keeps a saved microphone the browser hasn't named yet and goes back to the system default", async ({
  page,
}) => {
  await page.addInitScript(hideMicrophonesUntilOneOpens);
  const backend = await mockSettings(page, { microphoneId: "unplugged" });
  await page.goto("/settings");
  const microphone = page.getByRole("combobox", { name: "Microphone" });

  await expect(microphone.getByRole("option", { selected: true })).toHaveText("Saved microphone");
  await expect(microphone).toHaveAccessibleDescription(hiddenMicrophonesHelp);
  await microphone.selectOption({ label: "System default" });

  await expect.poll(() => backend.patches).toEqual([{ microphoneId: null }]);
});

test("tests the microphone without saving and names the microphones once one opens", async ({
  page,
}) => {
  await page.addInitScript(hideMicrophonesUntilOneOpens);
  const backend = await mockSettings(page);
  await page.goto("/settings");
  const microphone = page.getByRole("combobox", { name: "Microphone" });
  const meter = page.getByRole("meter", { name: "Microphone level" });

  await expect(microphone.getByRole("option")).toHaveText(["System default"]);
  await expect(microphone).toHaveAccessibleDescription(hiddenMicrophonesHelp);
  await page.getByRole("button", { name: "Test the microphone" }).click();

  await expect(meter).toBeVisible();
  await expect(microphone.getByRole("option")).toHaveText([
    "System default",
    "Fake Audio Input 1",
    "Fake Audio Input 2",
  ]);
  await expect(microphone).toHaveAccessibleDescription(microphoneHelp);
  await expect
    .poll(async () => Number(await meter.getAttribute("aria-valuenow")), { intervals: [20] })
    .toBeGreaterThan(0);
  await page.getByRole("button", { name: "Stop the test" }).click();

  await expect(meter).toBeHidden();
  await expect(page.getByRole("button", { name: "Test the microphone" })).toBeVisible();
  expect(backend.patches).toEqual([]);
});

test("shows which switches are on and the microphone level in forced colours", async ({ page }) => {
  await page.emulateMedia({ forcedColors: "active" });
  await mockSettings(page, { memory: true, reduceMotion: false });
  await page.goto("/settings");
  const on = page.getByRole("switch", { name: "Memory" });
  const off = page.getByRole("switch", { name: "Reduce motion" });
  const meter = page.getByRole("meter", { name: "Microphone level" });

  await expect(on).toBeChecked();
  await expect(off).not.toBeChecked();
  await expect(on).not.toHaveCSS("background-color", await backgroundOf(off));
  await expect(on.locator("span")).not.toHaveCSS(
    "background-color",
    await backgroundOf(off.locator("span")),
  );
  await page.getByRole("button", { name: "Test the microphone" }).click();

  await expect(meter.locator(":scope > div > div")).not.toHaveCSS(
    "background-color",
    await backgroundOf(meter.locator(":scope > div")),
  );
});

test("says when the saved microphone can't be used until another one is chosen", async ({
  page,
}) => {
  const backend = await mockSettings(page, { microphoneId: "unplugged" });
  await page.goto("/settings");
  const microphone = page.getByRole("combobox", { name: "Microphone" });
  const alert = page.getByRole("alert");

  await expect(microphone.getByRole("option", { selected: true })).toHaveText(
    "Saved microphone (not connected)",
  );
  await page.getByRole("button", { name: "Test the microphone" }).click();

  await expect(alert).toHaveText(
    "Couldn't use this microphone. Check that it's connected and that your browser is allowed to use it.",
  );
  await expect(page.getByRole("button", { name: "Test the microphone" })).toBeVisible();
  await expect(page.getByRole("meter")).toBeHidden();
  await microphone.selectOption({ label: "System default" });

  await expect.poll(() => backend.patches).toEqual([{ microphoneId: null }]);
  await expect(alert).toBeHidden();
});

test("asks before deleting all practice data and deletes it once confirmed", async ({ page }) => {
  const backend = await mockSettings(page);
  await page.goto("/settings");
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

  await expect(dialog).toBeHidden();
  await expect(page.getByRole("status")).toHaveText("Your practice data has been deleted.");
  await expect.poll(() => backend.dataRequests).toEqual(["DELETE"]);
  expect(backend.patches).toEqual([]);
});
