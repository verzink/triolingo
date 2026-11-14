import { type APIRequestContext, expect, type Page, test } from "@playwright/test";
import { defaultSettings } from "@triolingo/shared/settings";
import { mockVoice } from "./backend";

test.use({ reducedMotion: "reduce" });

const exchanges = [
  {
    line: "I go to the beach every weekend.",
    reply: "That sounds lovely. What else do you do there?",
  },
  {
    line: "We swim and then we eat ice cream.",
    reply: "Nice! How long do you usually stay?",
  },
  {
    line: "Next time I want to stay more long.",
    reply: "That makes sense. What would you do with the extra time?",
  },
];

const reviewSummary = "You talked easily about your weekend";

const clipUrl = /\/api\/sessions\/[\w-]+\/audio\?startMs=\d+&endMs=\d+$/;

function opening(partnerName: string): string {
  return `Hi, I'm ${partnerName}. What would you like to talk about?`;
}

function subtitle(page: Page, speaker: string) {
  return page.getByRole("paragraph").filter({ has: page.getByText(speaker, { exact: true }) });
}

async function startFresh(request: APIRequestContext) {
  await expect(await request.delete("/api/data")).toBeOK();
  await expect(await request.patch("/api/settings", { data: defaultSettings })).toBeOK();
}

test("takes a conversation from the first word to the report, the stats and a renamed partner", async ({
  page,
  request,
}) => {
  await startFresh(request);
  const voice = await mockVoice(page);
  const status = page.getByRole("status");
  const nav = page.getByRole("navigation", { name: "Main" });

  await test.step("the partner opens the conversation", async () => {
    await page.goto("/");
    await page.getByRole("button", { name: "Start" }).click();

    await expect(status).toHaveText("Speaking");
    await expect(subtitle(page, "Alex")).toContainText(opening("Alex"));
    await expect(status).toHaveText("Listening");
    expect(voice.spoken).toEqual(["Hi, I'm Alex.", "What would you like to talk about?"]);
  });

  await test.step("the partner answers each of the learner's turns", async () => {
    for (const { line, reply } of exchanges) {
      voice.learnerSays(line);

      await expect(subtitle(page, "Alex")).toContainText(reply);
      await expect(status).toHaveText("Listening");
    }
  });

  await test.step("the saved conversation gets its feedback", async () => {
    await page.getByRole("button", { name: "End" }).click();

    await expect(status).toHaveText("Conversation saved");
    await expect(page.getByRole("region", { name: "Feedback" })).toContainText(reviewSummary);
  });

  const reportUrl = await test.step("the report plays back what the learner said", async () => {
    await page.getByRole("link", { name: "Read the full report" }).click();

    const play = page.getByRole("button", { name: "Play “I go to the beach”" });
    await expect(page.getByText(reviewSummary)).toBeVisible();
    await expect(page.getByText("I went to the beach")).toBeVisible();
    await expect(play).toBeVisible();
    const clip = page.waitForResponse(clipUrl);
    await play.click();
    const response = await clip;
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toBe("audio/wav");
    return page.url();
  });

  await test.step("the stats count the conversation and link to its report", async () => {
    await nav.getByRole("link", { name: "Stats" }).click();

    await expect(page.locator("dl")).toMatchAriaSnapshot(`
      - term: Conversations
      - definition: "1"
      - term: Minutes spoken
    `);
    const conversations = page.getByRole("region", { name: "Conversations" }).getByRole("link");
    await expect(conversations).toHaveCount(1);
    await conversations.click();
    await expect(page).toHaveURL(reportUrl);
  });

  await test.step("the settings keep the partner's new name", async () => {
    await nav.getByRole("link", { name: "Settings" }).click();
    const partnerName = page.getByRole("textbox", { name: "Your partner's name" });

    await partnerName.fill("Sam");
    const saved = page.waitForResponse(
      (response) =>
        response.request().method() === "PATCH" && response.url().endsWith("/api/settings"),
    );
    await partnerName.press("Tab");

    expect((await saved).ok()).toBe(true);
    await page.reload();
    await expect(partnerName).toHaveValue("Sam");
  });

  await test.step("the next conversation opens with the new name", async () => {
    await nav.getByRole("link", { name: "Home" }).click();
    await page.getByRole("button", { name: "Start" }).click();

    await expect(subtitle(page, "Sam")).toContainText(opening("Sam"));
    await expect(status).toHaveText("Listening");
    await page.getByRole("button", { name: "End" }).click();
    await expect(status).toHaveText("Nothing to save");
  });
});
