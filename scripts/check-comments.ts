import { $ } from "bun";
import { existsSync, readFileSync } from "node:fs";
import { extname } from "node:path";
import { parseSync } from "oxc-parser";

const parsedExtensions = new Set([".ts", ".tsx", ".mts", ".cts", ".js", ".jsx", ".mjs", ".cjs"]);
const jsonExtensions = new Set([".json", ".webmanifest"]);
const markupExtensions = new Set([".html", ".svg"]);
const inlineScripts = /(<script\b[^>]*>)([\s\S]*?)<\/script>/gi;
const inlineStyles = /(<style\b[^>]*>)([\s\S]*?)<\/style>/gi;
const cdataSection = /^(\s*)(<!\[CDATA\[)([\s\S]*)(\]\]>)(\s*)$/;

async function listFiles(): Promise<string[]> {
  const output = await $`git ls-files -z --cached --others --exclude-standard`.text();
  return output.split("\0").filter((path) => path !== "" && existsSync(path));
}

export function shouldCheck(path: string): boolean {
  if (path.endsWith(".gen.ts")) {
    return false;
  }
  const extension = extname(path);
  return (
    extension === ".css" ||
    jsonExtensions.has(extension) ||
    parsedExtensions.has(extension) ||
    markupExtensions.has(extension)
  );
}

function offsetsOf(source: string, marker: string): number[] {
  const offsets: number[] = [];
  for (let at = source.indexOf(marker); at !== -1; at = source.indexOf(marker, at + 1)) {
    offsets.push(at);
  }
  return offsets;
}

function scriptComments(path: string, source: string): number[] {
  return parseSync(path, source).comments.map((comment) => comment.start);
}

function blankCdataMarkers(body: string): string {
  const section = cdataSection.exec(body);
  if (section === null) {
    return body;
  }
  const [, before = "", opening = "", code = "", closing = "", after = ""] = section;
  return `${before}${" ".repeat(opening.length)}${code}${" ".repeat(closing.length)}${after}`;
}

function inlineComments(
  source: string,
  blocks: RegExp,
  find: (body: string) => number[],
): number[] {
  return [...source.matchAll(blocks)].flatMap((match) => {
    const [, opening = "", body = ""] = match;
    return find(body).map((offset) => match.index + opening.length + offset);
  });
}

function markupComments(source: string): number[] {
  return [
    ...offsetsOf(source, "<!--"),
    ...inlineComments(source, inlineScripts, (body) =>
      scriptComments("inline.js", blankCdataMarkers(body)),
    ),
    ...inlineComments(source, inlineStyles, (body) => offsetsOf(body, "/*")),
  ];
}

function commentOffsets(path: string, source: string): number[] {
  const extension = extname(path);
  if (markupExtensions.has(extension)) {
    return markupComments(source);
  }
  return extension === ".css" ? offsetsOf(source, "/*") : scriptComments(path, source);
}

function lineNumberAt(source: string, offset: number): number {
  return source.slice(0, offset).split("\n").length;
}

function isStrictJson(source: string): boolean {
  try {
    JSON.parse(source);
    return true;
  } catch {
    return false;
  }
}

export function commentLocations(path: string, source: string): string[] {
  if (jsonExtensions.has(extname(path))) {
    return isStrictJson(source) ? [] : [path];
  }
  const lines = new Set(commentOffsets(path, source).map((offset) => lineNumberAt(source, offset)));
  return [...lines].toSorted((a, b) => a - b).map((line) => `${path}:${line}`);
}

if (import.meta.main) {
  const findings = (await listFiles())
    .filter(shouldCheck)
    .flatMap((path) => commentLocations(path, readFileSync(path, "utf8")));

  if (findings.length > 0) {
    console.log(findings.join("\n"));
    process.exitCode = 1;
  }
}
