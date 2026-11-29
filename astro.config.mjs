// @ts-check
import { defineConfig, envField, fontProviders } from "astro/config";
import tailwindcss from "@tailwindcss/vite";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { loadEnv } from "vite";
import sitemap from "./src/integrations/sitemap";
import seoToolbar from "./src/integrations/seo-toolbar";

/**
 * One weight of a local woff2 font.
 * @param {string} file path under src/assets/fonts
 * @param {number} weight
 */
const variant = (file, weight) => ({
  src: /** @type {[string]} */ ([`./src/assets/fonts/${file}.woff2`]),
  weight,
  style: /** @type {const} */ ("normal"),
});
/** @param {string} name @param {number} weight */
const turns = (name, weight) => variant(`TT_Turns_Trial_${name}`, weight);
/** @param {string} name @param {number} weight */
const commons = (name, weight) => variant(`TTCommons-${name}`, weight);

// The contact form's endpoint (a Worker on its own origin): its requests need a place in the CSP's connect-src.
// From the build's environment on Railway (the Dockerfile's ARG), or the .env files of the mode Astro runs in, so
// it's the same value astro:env gives the page: its --mode flag, else production for a build, development for dev
const argv = process.argv.slice(2);
const modeAt = argv.indexOf("--mode");
const modeFlag =
  argv.find((a) => a.startsWith("--mode="))?.slice("--mode=".length) ?? (modeAt >= 0 ? argv[modeAt + 1] : undefined);
const mode = modeFlag ?? (argv.includes("build") ? "production" : "development");
const { PUBLIC_CONTACT_FORM_URL } = loadEnv(mode, process.cwd(), "PUBLIC_");
const contactFormOrigin = PUBLIC_CONTACT_FORM_URL ? ` ${new URL(PUBLIC_CONTACT_FORM_URL).origin}` : "";
// Astro hashes the scripts it bundles, not an inline one: the page transition's first part (Base.astro inlines
// it as it is in this file), so its hash for the CSP's script-src comes from the same file
const earlyTransition = readFileSync("./src/scripts/page-transition-early.js", "utf8");
const earlyTransitionHash = /** @type {const} */ (
  `sha256-${createHash("sha256").update(earlyTransition).digest("base64")}`
);

// Static site (no adapter): `astro build` writes dist/, which Caddy serves on Railway (see Dockerfile).
export default defineConfig({
  site: "https://daat.ua",
  output: "static",
  // URLs without a trailing slash (/uk-UA/atlas), each page built as one .html file
  trailingSlash: "never",
  compressHTML: true,
  // the next page loads while the pointer rests on its link, so a page transition (DAA-243) rarely waits for it
  prefetch: { prefetchAll: true, defaultStrategy: "hover" },
  // One locale for now, always in the URL (/uk-UA/…), so more can be added without moving pages
  i18n: {
    locales: ["uk-UA"],
    defaultLocale: "uk-UA",
    routing: {
      prefixDefaultLocale: true,
      // the root goes to the ATLAS page (below), not to /uk-UA/
      redirectToDefaultLocale: false,
    },
  },
  // Static redirect pages (meta refresh + canonical); Caddy answers these with real HTTP redirects
  redirects: {
    "/": "/uk-UA/atlas",
    "/uk-UA": "/uk-UA/atlas",
    "/sitemap": "/uk-UA/sitemap",
    "/delivery-management": "/uk-UA/delivery-management",
  },
  build: {
    format: "file",
    // one page: inline its CSS (~9 KB gzipped) rather than block rendering on a stylesheet request
    inlineStylesheets: "always",
  },
  image: {
    // optimised images get srcset/sizes and no-layout-shift styles by default
    layout: "constrained",
    responsiveStyles: true,
  },
  // Local woff2 files (Latin + Cyrillic subsets). Astro adds font-display: swap and metric-matched
  // fallbacks, so text keeps its size while the fonts load. TODO: TT Turns is a trial licence.
  fonts: [
    {
      provider: fontProviders.local(),
      name: "TT Turns",
      cssVariable: "--font-turns",
      fallbacks: ["sans-serif"],
      options: { variants: [turns("Light", 300), turns("Medium", 500), turns("DemiBold", 600)] },
    },
    {
      provider: fontProviders.local(),
      name: "TT Commons",
      cssVariable: "--font-commons",
      fallbacks: ["sans-serif"],
      options: {
        variants: [commons("Regular", 400), commons("Medium", 500), commons("DemiBold", 600), commons("Bold", 700)],
      },
    },
  ],
  // Booking a call with the founders (findings' founders block, DAA-226): Cal.com's public API v2 is called
  // from the browser, so these are public identifiers, not secrets. Unset, a build shows only a link to
  // the booking page (and the dev server simulates the flow). See .env.example.
  env: {
    schema: {
      // a string, checked in FoundersCta: Astro's number parsing would read "123abc" as 123
      PUBLIC_CAL_EVENT_TYPE_ID: envField.string({ context: "client", access: "public", optional: true }),
      // the founders' public booking page: where the block sends readers when slots can't be loaded
      PUBLIC_CAL_BOOKING_URL: envField.string({
        context: "client",
        access: "public",
        url: true,
        default: "https://cal.com/serhii-herasymov-qrn95u/30min",
      }),
      // where the contact page's form posts its request (JSON): the contact-form Worker (workers/contact-form)
      PUBLIC_CONTACT_FORM_URL: envField.string({ context: "client", access: "public", url: true, optional: true }),
    },
  },
  // sitemap.xml from the built pages, without the noindex ones (src/integrations/sitemap.ts); the dev toolbar's
  // SEO app: search and share previews, SEO checks (dev only, src/integrations/seo-toolbar.ts)
  integrations: [sitemap(), seoToolbar()],
  // no Markdown pages or code blocks: Shiki's inline styles would need the CSP loosened
  markdown: { syntaxHighlight: false },
  vite: {
    plugins: [tailwindcss()],
  },
  // Content Security Policy (DAA-248): a <meta> on every page. Astro hashes the scripts and styles it renders, so
  // only those run; everything else comes from this site or the hosts below. Not in `astro dev` (build and
  // serve dist/ to see it); `npm run test:csp` opens every page and reports what it blocks.
  // A <meta> can't carry frame-ancestors: framing is refused by Caddy's X-Frame-Options.
  security: {
    csp: {
      directives: [
        "default-src 'self'",
        // Sanity's images and logos; the testimonials' posters (R2); YouTube's cover when an episode has no cover
        "img-src 'self' data: blob: https://cdn.sanity.io https://assets.daat.ua https://i.ytimg.com",
        // the testimonials' HLS (R2), played through hls.js from blob: URLs
        "media-src 'self' blob: https://assets.daat.ua",
        // hls.js's segments; booking (Cal.com's API); Ahrefs' events; the contact form's Worker
        `connect-src 'self' https://assets.daat.ua https://api.cal.com https://analytics.ahrefs.com${contactFormOrigin}`,
        // the episodes' player, YouTube's privacy-enhanced domain
        "frame-src https://www.youtube-nocookie.com",
        // hls.js parses in a worker it builds from a blob:
        "worker-src 'self' blob:",
        "font-src 'self'",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
      ],
      scriptDirective: {
        // Ahrefs Web Analytics (Base.astro)
        resources: ["'self'", "https://analytics.ahrefs.com"],
        hashes: [earlyTransitionHash],
      },
      styleDirective: {
        // <style> and stylesheets: this site's, and the hashes Astro adds; style="" attributes (custom properties
        // set in markup: a scale's level, a delay…) are allowed as they are
        resources: [
          { resource: "'self'", kind: "element" },
          { resource: "'unsafe-inline'", kind: "attribute" },
        ],
      },
    },
  },
});
