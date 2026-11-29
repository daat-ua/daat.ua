// The built site (dist/) for the browser checks (tests/mobile, tests/csp): served the way Caddy serves it, /path
// from /path.html, on the loopback only. Run `npm run build` first.

import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, resolve, sep } from "node:path";
import { globSync } from "node:fs";

const DIST = resolve(import.meta.dirname, "../dist");

const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".woff2": "font/woff2",
  ".mp4": "video/mp4",
  ".m3u8": "application/vnd.apple.mpegurl",
  ".ts": "video/mp2t",
  ".json": "application/json",
  ".xml": "application/xml",
};

/** every built page but the redirect stubs (a meta refresh and nothing else), as "uk-UA/atlas" */
export const builtPages = () =>
  globSync("**/*.html", { cwd: DIST })
    .map((f) => f.replace(/\.html$/, ""))
    .filter((p) => p !== "index" && p !== "uk-UA" && p !== "sitemap" && p !== "delivery-management");

/** serves dist/; resolves to its origin and a way to stop it */
export async function serveDist() {
  const server = createServer(async (req, res) => {
    let path;
    try {
      path = decodeURIComponent(new URL(req.url, "http://x").pathname);
    } catch {
      return res.writeHead(400).end();
    }
    // only files inside dist/: a decoded "../" mustn't reach the rest of the disk
    const inside = (file) => file === DIST || file.startsWith(DIST + sep);
    const candidates = [join(DIST, path), join(DIST, `${path}.html`), join(DIST, path, "index.html")].filter(inside);
    for (const file of candidates) {
      try {
        if ((await stat(file)).isFile()) {
          res.writeHead(200, { "content-type": types[extname(file)] ?? "application/octet-stream" });
          return res.end(await readFile(file));
        }
      } catch {}
    }
    res.writeHead(404).end();
  });
  // loopback only: nothing else on the network reaches the test server
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  return { origin: `http://127.0.0.1:${server.address().port}`, close: () => server.close() };
}
