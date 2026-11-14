import { describe, expect, test } from "bun:test";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expectError, get, localHeaders, temporaryDataDir, testApp } from "./test-app";

const indexHtml = "<!doctype html><title>Triolingo</title>";
const immutable = "public, max-age=31536000, immutable";
const missing = ["/assets/app-9z9z.js", "/robots.txt", "/api/missing", "/%E0%A4%A"];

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

describe("web app", () => {
  test("serves index.html and rechecks it on every load", async () => {
    await using web = await builtWebApp();

    const response = await get(web.app, "/");

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toStartWith("text/html");
    expect(response.headers.get("cache-control")).toBe("no-cache");
    expect(await response.text()).toBe(indexHtml);
  });

  test.each([
    ["/assets/app-1a2b.js", "text/javascript", immutable],
    ["/icon.svg", "image/svg+xml", "no-cache"],
  ])("%s is served as %s, cached as %s", async (path, type, cacheControl) => {
    await using web = await builtWebApp();

    const response = await get(web.app, path);

    expect(response.headers.get("content-type")).toStartWith(type);
    expect(response.headers.get("cache-control")).toBe(cacheControl);
  });

  test.each(["/stats/sessions/abc", "/assets", "/%00"])("%s serves index.html", async (path) => {
    await using web = await builtWebApp();

    const response = await get(web.app, path);

    expect(response.status).toBe(200);
    expect(await response.text()).toBe(indexHtml);
  });

  test.each(missing)("%s is a JSON 404", async (path) => {
    await using web = await builtWebApp();

    await expectError(await get(web.app, path), 404, "Not found");
  });

  test.each([
    "/..%2fdist-secret.txt",
    "/%2e%2e/dist-secret.txt",
    "/assets/..%5c..%5cdist-secret.txt",
    "//..%2fdist-secret.txt",
  ])("%s can't reach files outside the web dir", async (path) => {
    await using web = await builtWebApp();

    const response = await get(web.app, path);

    expect(response.status).toBe(404);
    expect(await response.text()).not.toContain("secret");
  });

  test("only GET reaches it", async () => {
    await using web = await builtWebApp();

    const response = await web.app.request("/", { method: "POST", headers: localHeaders });

    expect(response.status).toBe(404);
  });

  test("a page is a JSON 404 without a built app", async () => {
    await using empty = await temporaryDataDir();

    for (const webDir of [null, empty.path]) {
      await expectError(await get(testApp({ webDir }), "/stats"), 404, "Not found");
    }
  });
});
