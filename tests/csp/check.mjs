// Content Security Policy check on the built site (DAA-248): opens every page in Chrome, scrolls it to the end
// (lazy images, videos, the reveals) and starts what loads on demand (an episode's YouTube player, a testimonial's
// video), then reports everything the policy blocked. The policy is the <meta> Astro writes (astro.config.mjs),
// so this is the only place it's tried before it reaches visitors: `astro dev` doesn't apply it.
//
//   npm run build && npm run test:csp
//   npm run test:csp -- --pages=uk-UA/atlas,uk-UA/daat-talks
//
// Third-party hosts (Ahrefs, Sanity's CDN, YouTube, R2) are reached for real, so run it online.
// Uses the locally installed Google Chrome (playwright-core, no browser download), like tests/mobile.

import { chromium } from "playwright-core";
import { builtPages, serveDist } from "../serve-dist.mjs";

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, ...v] = a.replace(/^--/, "").split("=");
    return [k, v.join("=") || true];
  }),
);
const pages = args.pages ? String(args.pages).split(",") : builtPages();

const { origin, close } = await serveDist();
const browser = await chromium.launch({ channel: "chrome" });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
// every violation the page sees, kept on the window (a page's own listener, before any of its scripts)
await ctx.addInitScript(() => {
  window.__csp = [];
  document.addEventListener("securitypolicyviolation", (e) =>
    window.__csp.push(`${e.effectiveDirective} blocked ${e.blockedURI || "inline"}${e.sample ? ` (${e.sample})` : ""}`),
  );
});

const failures = [];
let missing = 0;
for (const p of pages) {
  const page = await ctx.newPage();
  // what Chrome reports in the console, for what is refused before the listener can see it
  const logged = [];
  page.on("console", (m) => {
    if (m.type() === "error" && /Content Security Policy/i.test(m.text())) logged.push(m.text().slice(0, 220));
  });
  await page.goto(`${origin}/${p}`, { waitUntil: "load" });
  if (!(await page.$('meta[http-equiv="content-security-policy"]'))) {
    missing++;
    failures.push(`${p}: no CSP <meta>`);
  }
  // down the page, so lazy images, posters and the reveals' scripts load
  await page.evaluate(async () => {
    for (let y = 0; y < document.documentElement.scrollHeight; y += 700) {
      scrollTo({ top: y, behavior: "instant" });
      await new Promise((r) => setTimeout(r, 120));
    }
  });
  // what loads on demand: the YouTube player (an episode), a testimonial's HLS video
  const player = await page.$(".talk-player a");
  if (player) await player.click();
  const testimonial = await page.$(".vt .is-open .vt__control");
  if (testimonial) await testimonial.evaluate((b) => b.click());
  await page.waitForTimeout(player || testimonial ? 3000 : 800);

  const seen = [...new Set([...(await page.evaluate(() => window.__csp)), ...logged])];
  for (const v of seen) failures.push(`${p}: ${v}`);
  console.log(`${seen.length ? "✕" : "✓"} ${p}${seen.length ? ` (${seen.length})` : ""}`);
  await page.close();
}

await browser.close();
close();
if (failures.length) console.log(`\n${failures.map((f) => `  ✕ ${f}`).join("\n")}\n\n${failures.length} problem(s)`);
else console.log(`\nCSP check passed: ${pages.length} pages, nothing blocked`);
process.exit(failures.length || missing ? 1 : 0);
