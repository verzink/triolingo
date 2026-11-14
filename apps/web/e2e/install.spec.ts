import { expect, test } from "@playwright/test";

const icons = [
  { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
  { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
  { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
  { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
];

test("serves the manifest and its icons", async ({ request }) => {
  const manifest = await request.get("/manifest.webmanifest");

  expect(manifest.headers()["content-type"]).toBe("application/manifest+json");
  expect(await manifest.json()).toMatchObject({
    name: "Triolingo",
    display: "standalone",
    background_color: "#04081a",
    theme_color: "#04081a",
    icons,
  });
  for (const { src, type } of icons) {
    const icon = await request.get(src);
    await expect(icon).toBeOK();
    expect(icon.headers()["content-type"]).toBe(type);
  }
});

test("is installable in a fresh Chrome profile", async ({ playwright, baseURL }) => {
  await using context = await playwright.chromium.launchPersistentContext("", {
    channel: "chrome",
  });
  const page = await context.newPage();
  await page.route("**/api/**", (route) => route.abort());
  await page.goto(new URL("/", baseURL).href);
  const session = await context.newCDPSession(page);

  const { installabilityErrors } = await session.send("Page.getInstallabilityErrors");

  expect(installabilityErrors).toEqual([]);
  await expect(page.locator('head > link[rel="icon"]')).toHaveAttribute("href", "/icon.svg");
});
