import { $ } from "bun";
import { existsSync, readFileSync } from "node:fs";
import { extname } from "node:path";
import { parseSync } from "oxc-parser";

const parsedExtensions = new Set([".ts", ".tsx", ".js", ".mjs", ".cjs"]);
const jsonExtensions = new Set([".json", ".webmanifest"]);
const commentMarkers = new Map([
  [".css", "/*"],
  [".html", "<!--"],
  [".svg", "<!--"],
]);

async function listFiles(): Promise<string[]> {
  const output = await $`git ls-files -z --cached --others --exclude-standard`.text();
  return output.split("\0").filter((path) => path !== "" && existsSync(path));
}

function shouldCheck(path: string): boolean {
  if (path.endsWith(".gen.ts")) {
    return false;
  }
  const extension = extname(path);
  return (
    jsonExtensions.has(extension) ||
    parsedExtensions.has(extension) ||
    commentMarkers.has(extension)
  );
}

function lineNumberAt(source: string, offset: number): number {
  return source.slice(0, offset).split("\n").length;
}

function commentLines(path: string, source: string): number[] {
  const marker = commentMarkers.get(extname(path));
  if (marker === undefined) {
    return parseSync(path, source).comments.map((comment) => lineNumberAt(source, comment.start));
  }
  return source.split("\n").flatMap((line, index) => (line.includes(marker) ? [index + 1] : []));
}

function isStrictJson(source: string): boolean {
  try {
    JSON.parse(source);
    return true;
  } catch {
    return false;
  }
}

function commentLocations(path: string): string[] {
  const source = readFileSync(path, "utf8");
  if (jsonExtensions.has(extname(path))) {
    return isStrictJson(source) ? [] : [path];
  }
  return commentLines(path, source).map((line) => `${path}:${line}`);
}

const findings = (await listFiles()).filter(shouldCheck).flatMap(commentLocations);

if (findings.length > 0) {
  console.log(findings.join("\n"));
  process.exitCode = 1;
}
