import { expect, test } from "@playwright/test";
import { mockSettings } from "./backend";

test("shows the saved settings", async ({ page }) => {
  await mockSettings(page, {
    name: "Lena",
    level: "B2",
    practiceLanguage: "fr",
    sessionMinutes: 20,
    firstSpeaker: "learner",
  });
  await page.goto("/settings");

  await expect(page.getByRole("textbox", { name: "Your name" })).toHaveValue("Lena");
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
