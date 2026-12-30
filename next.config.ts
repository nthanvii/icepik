import { readdirSync, readFileSync } from "node:fs";
import type { NextConfig } from "next";

// The CARTO key is built into the page, so a production build without it would
// ship a map that reads "API KEY REQUIRED". Stop the build instead; Vercel then
// keeps the current deployment live.
if (process.env.VERCEL_ENV === "production" && !process.env.NEXT_PUBLIC_CARTO_KEY?.trim()) {
  throw new Error(
    "NEXT_PUBLIC_CARTO_KEY is missing. Add it in Vercel (Settings > Environment Variables), then redeploy.",
  );
}

// CAPTCHA is required in Supabase. ICEPik's Turnstile site key is built into
// app/_components/captcha.tsx, and NEXT_PUBLIC_TURNSTILE_SITE_KEY set to an
// empty value turns the check off (for local checks). In production that
// would make every sign-in fail, so stop the build instead.
if (
  process.env.VERCEL_ENV === "production" &&
  process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY !== undefined &&
  !process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY.trim()
) {
  throw new Error(
    "NEXT_PUBLIC_TURNSTILE_SITE_KEY is set to an empty value, which turns the CAPTCHA check off. Delete it in Vercel (Settings > Environment Variables) to use the built-in key, then redeploy.",
  );
}

// The languages whose file has every text, so a phone that shows one of them
// needn't download the English texts too (lib/i18n/react.tsx). While a new
// text isn't translated yet, that language is left out here, and the text shows
// in English. A language without a plural's .one has its .other for it.
const texts = (code: string) => JSON.parse(readFileSync(`messages/${code}.json`, "utf8")) as Record<string, string>;
const english = Object.keys(texts("en"));
const files = readdirSync("messages").flatMap((file) => /^([a-z]{2})\.json$/.exec(file)?.[1] ?? []);
const completeLanguages = files.filter((code) => {
  const own = texts(code);
  return english.every((key) => key in own || (key.endsWith(".one") && `${key.slice(0, -4)}.other` in own));
});

const nextConfig: NextConfig = {
  // Always defined, so builds without it treat it as a constant "" and leave
  // out what only NEXT_PUBLIC_I18N_DEV=1 builds have: the fake language en-XA
  // and the translation override (lib/i18n/languages.ts, react.tsx).
  // NEXT_PUBLIC_FEATURES_FOR_CHECKS (lib/features.ts) turns on features that
  // ship switched off, for the checks only: never in a production build.
  env: {
    NEXT_PUBLIC_I18N_DEV: process.env.NEXT_PUBLIC_I18N_DEV ?? "",
    NEXT_PUBLIC_COMPLETE_LANGUAGES: completeLanguages.join(","),
    // For app/global-error.tsx, which can't count on any file of texts.
    NEXT_PUBLIC_CRASH_TEXTS: JSON.stringify(
      Object.fromEntries(
        files.map((code) => {
          const own = { ...texts("en"), ...texts(code) };
          return [code, { sentence: own["error.generic"], retry: own["map.list.retry"] }];
        }),
      ),
    ),
    NEXT_PUBLIC_FEATURES_FOR_CHECKS:
      process.env.VERCEL_ENV === "production" ? "" : (process.env.NEXT_PUBLIC_FEATURES_FOR_CHECKS ?? ""),
  },
  turbopack: {
    // Only the parts of Leaflet that the map uses.
    resolveAlias: { leaflet: "./lib/leaflet-parts.js" },
    // A language's texts in two downloads. If this ever stops matching, both
    // are the whole file: nothing is missing, but the first pins come later.
    rules: {
      "*.json": ["first", "later"].map((part) => ({
        condition: { query: `?${part}` },
        // A build starts from the last one's work, and notices a change of the
        // loader's own file (its list) only because it is among the options.
        loaders: [{ loader: "./lib/i18n/text-parts.cjs", options: { part, loader: readFileSync("lib/i18n/text-parts.cjs", "utf8") } }],
      })),
    },
  },
  // `next dev` logs every Server Function call with its arguments by default,
  // which would print places, push keys and device secrets to the terminal
  // (AGENTS.md: never log them). Production never logs them.
  logging: { serverFunctions: false },
  async headers() {
    return [
      {
        // MapLibre's worker, which loads the vector map's tiles, is a static
        // file, so the page's Content-Security-Policy (proxy.ts) doesn't
        // reach it. Give it its own: it may only contact CARTO's vector map
        // hosts.
        source: "/_next/static/media/:file(maplibre-gl-worker\\..*\\.mjs)",
        headers: [
          {
            key: "Content-Security-Policy",
            value:
              "default-src 'none'; connect-src https://basemaps.cartocdn.com https://tiles.basemaps.cartocdn.com",
          },
        ],
      },
      {
        // The push alerts' service worker (public/sw.js). The proxy skips it,
        // so it gets neither the page's policy nor a session refresh. It is
        // never cached, so a fix reaches every phone on its next check.
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Security-Policy", value: "default-src 'self'; script-src 'self'" },
        ],
      },
    ];
  },
};

export default nextConfig;
