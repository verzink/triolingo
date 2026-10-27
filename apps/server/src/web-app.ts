import { stat } from "node:fs/promises";
import { extname, join, sep } from "node:path";
import { createMiddleware } from "hono/factory";

const assetCache = "public, max-age=31536000, immutable";
const pageCache = "no-cache";

function decodedPath(pathname: string): string | null {
  try {
    return decodeURIComponent(pathname);
  } catch {
    return null;
  }
}

function isInside(dir: string, path: string): boolean {
  return path.startsWith(join(dir, sep));
}

function isFile(path: string): Promise<boolean> {
  return stat(path).then(
    (stats) => stats.isFile(),
    () => false,
  );
}

function fileResponse(path: string, cacheControl: string): Response {
  return new Response(Bun.file(path), { headers: { "Cache-Control": cacheControl } });
}

export function serveWebApp(webDir: string | null) {
  return createMiddleware(async (context, next) => {
    const path = decodedPath(new URL(context.req.url).pathname);
    if (webDir === null || path === null || path.startsWith("/api/")) {
      return next();
    }
    const filePath = join(webDir, path);
    if (!isInside(webDir, filePath)) {
      return next();
    }
    if (await isFile(filePath)) {
      const cacheControl = isInside(join(webDir, "assets"), filePath) ? assetCache : pageCache;
      return fileResponse(filePath, cacheControl);
    }
    const indexPath = join(webDir, "index.html");
    if (extname(path) === "" && (await isFile(indexPath))) {
      return fileResponse(indexPath, pageCache);
    }
    return next();
  });
}
