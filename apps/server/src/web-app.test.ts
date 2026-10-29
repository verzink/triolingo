import { expect, test } from "bun:test";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { localHeaders, temporaryDataDir, testApp } from "./test-app";

const indexHtml = "<!doctype html><title>triolingo</title>";

async function builtWebApp() {
  const folder = await temporaryDataDir();
  const webDir = join(folder.path, "dist");
  await mkdir(join(webDir, "assets"), { recursive: true });
  await writeFile(join(webDir, "index.html"), indexHtml);
  await writeFile(join(webDir, "assets", "app-1a2b.js"), "console.log('app')");
  await writeFile(join(webDir, "icon.svg"), '<svg xmlns="http://www.w3.org/2000/svg"/>');
  await writeFile(join(folder.path, "dist-secret.txt"), "secret");
  return { webDir, app: testApp({ webDir }), [Symbol.asyncDispose]: folder[Symbol.asyncDispose] };
}

test("the start page is index.html, checked again on every load", async () => {
  await using web = await builtWebApp();

  const response = await web.app.request("/", { headers: localHeaders });

  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toStartWith("text/html");
  expect(response.headers.get("cache-control")).toBe("no-cache");
  expect(await response.text()).toBe(indexHtml);
});

test("a web folder written with a trailing slash serves the app too", async () => {
  await using web = await builtWebApp();
  const app = testApp({ webDir: `${web.webDir}/` });

  const page = await app.request("/", { headers: localHeaders });
  const asset = await app.request("/assets/app-1a2b.js", { headers: localHeaders });

  expect(await page.text()).toBe(indexHtml);
  expect(asset.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
});

test.each(["/stats/sessions/abc", "/assets", "/%00"])(
  "%s gets index.html so the app can show the page",
  async (path) => {
    await using web = await builtWebApp();

    const response = await web.app.request(path, { headers: localHeaders });

    expect(response.status).toBe(200);
    expect(await response.text()).toBe(indexHtml);
  },
);

test("a built asset is served with its type and cached for good", async () => {
  await using web = await builtWebApp();

  const response = await web.app.request("/assets/app-1a2b.js", { headers: localHeaders });

  expect(response.headers.get("content-type")).toStartWith("text/javascript");
  expect(response.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
  expect(await response.text()).toBe("console.log('app')");
});

test("any other file is served with its type and checked again on every load", async () => {
  await using web = await builtWebApp();

  const response = await web.app.request("/icon.svg", { headers: localHeaders });

  expect(response.headers.get("content-type")).toStartWith("image/svg+xml");
  expect(response.headers.get("cache-control")).toBe("no-cache");
});

test.each(["/assets/app-9z9z.js", "/robots.txt", "/api/missing", "/%E0%A4%A"])(
  "%s is a JSON 404, never the start page",
  async (path) => {
    await using web = await builtWebApp();

    const response = await web.app.request(path, { headers: localHeaders });

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "Not found" });
  },
);

test.each([
  "/..%2fdist-secret.txt",
  "/%2e%2e/dist-secret.txt",
  "/assets/..%5c..%5cdist-secret.txt",
  "//..%2fdist-secret.txt",
])("%s can't reach a file next to the web folder", async (path) => {
  await using web = await builtWebApp();

  const response = await web.app.request(path, { headers: localHeaders });

  expect(response.status).toBe(404);
  expect(await response.text()).not.toContain("secret");
});

test("a foreign host is turned away before any file is read", async () => {
  await using web = await builtWebApp();

  const response = await web.app.request("/", { headers: { Host: "attacker.example:8787" } });

  expect(response.status).toBe(403);
});

test("only GET reaches the web app", async () => {
  await using web = await builtWebApp();

  const response = await web.app.request("/", { method: "POST", headers: localHeaders });

  expect(response.status).toBe(404);
});

test("without a built web app a page is a JSON 404", async () => {
  await using empty = await temporaryDataDir();

  for (const webDir of [null, empty.path]) {
    const response = await testApp({ webDir }).request("/stats", { headers: localHeaders });

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "Not found" });
  }
});
