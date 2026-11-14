import { expect, test } from "bun:test";
import { commentLocations, shouldCheck } from "./check-comments";

test("a comment in a page's script or style is found on its line", () => {
  const page = [
    "<!doctype html>",
    "<script>",
    '  const home = "http://localhost:8787"; // the start page',
    "</script>",
    "<style>",
    "  /* full width */ body { margin: 0 }",
    "</style>",
  ].join("\n");

  expect(commentLocations("index.html", page)).toEqual(["index.html:3", "index.html:6"]);
});

test("a comment inside an svg script's CDATA section is found too", () => {
  const icon = [
    '<svg xmlns="http://www.w3.org/2000/svg">',
    "<script><![CDATA[",
    "  const size = 16; // pixels",
    "]]></script>",
    "</svg>",
  ].join("\n");

  expect(commentLocations("icon.svg", icon)).toEqual(["icon.svg:3"]);
});

test("script and style tags are read whatever their case", () => {
  const page = [
    "<SCRIPT>",
    "  let count = 1; // one",
    "</SCRIPT>",
    '<Style type="text/css">',
    "  /* two */ p { margin: 0 }",
    "</STYLE>",
  ].join("\n");

  expect(commentLocations("index.html", page)).toEqual(["index.html:2", "index.html:5"]);
});

test("slashes in links, attributes and strings are not comments", () => {
  const page = [
    '<a href="https://example.com//docs">docs</a>',
    '<input type="file" accept="image/*" />',
    '<script>const files = "src/*.ts";</script>',
  ].join("\n");

  expect(commentLocations("index.html", page)).toEqual([]);
});

test("every kind of script file is checked", () => {
  for (const path of ["a.ts", "a.tsx", "a.mts", "a.cts", "a.js", "a.jsx", "a.mjs", "a.cjs"]) {
    expect(shouldCheck(path)).toBe(true);
    expect(commentLocations(path, "let a = 1; // one")).toEqual([`${path}:1`]);
  }
});
