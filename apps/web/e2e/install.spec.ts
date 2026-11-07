import { expect, test } from "@playwright/test";

const icons = [
  { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
  { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
  { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
  { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
];

test.beforeEach(async ({ page }) => {
  await page.route("**/api/**", (route) => route.abort());
});

test("serves a manifest whose four icons all load", async ({ request }) => {
  const manifest = await request.get("/manifest.webmanifest");

  expect(manifest.headers()["content-type"]).toBe("application/manifest+json");
  expect(await manifest.json()).toMatchObject({ icons });
  for (const { src, type } of icons) {
    const icon = await request.get(src);
    await expect(icon).toBeOK();
    expect(icon.headers()["content-type"]).toBe(type);
  }
});

test("gives Chrome a manifest it can install the app from", async ({ page }) => {
  await page.goto("/");
  const session = await page.context().newCDPSession(page);

  const { errors, manifest } = await session.send("Page.getAppManifest");

  expect(errors).toEqual([]);
  expect(manifest).toMatchObject({
    name: "triolingo",
    display: "kStandalone",
    icons: icons.map(({ src, type }) => ({ url: new URL(src, page.url()).href, type })),
  });
});

test("points the browser tab at an icon that loads", async ({ page }) => {
  await page.goto("/");
  const href = await page
    .locator('link[rel="icon"]')
    .evaluate((link: HTMLLinkElement) => link.href);

  const icon = await page.request.get(href);

  await expect(icon).toBeOK();
  expect(icon.headers()["content-type"]).toBe("image/svg+xml");
});
