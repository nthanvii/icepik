// Translation tools for builds with NEXT_PUBLIC_I18N_DEV=1 only. Nothing
// imports this file statically: lib/i18n/react.tsx loads it with import()
// inside a branch that is false in every other build, so it is left out of
// them altogether.
//
// - The fake language en-XA (scripts/i18n/pseudo.mjs builds its file), for
//   layout tests: bracketed, accented and longer than English.
// - The override: a test script sets localStorage "icepik.dev.i18n-override"
//   (for example with Playwright's addInitScript) to
//   { "lang": "es", "texts": { "key": "text" } } to try a language, or new
//   wording, without a rebuild.

import { isLangCode, LANGUAGES, type LangCode, type Messages } from "./languages";

const DEV_OVERRIDE_KEY = "icepik.dev.i18n-override";
const PSEUDO_LANG = "en-XA" as LangCode;

LANGUAGES[PSEUDO_LANG] = {
  name: "[Éñglíšh]",
  formatLocale: "en-US",
  units: "mi",
  enabled: true,
  // All of it at once: the later texts are in it already.
  load: (part) => (part === "first" ? import("@/messages/en-XA.json").then((m) => m.default as Messages) : Promise.resolve({})),
};

export type DevOverride = { lang: LangCode | null; texts: Messages };

// The raw stored value: a string compares by value.
export function readDevOverrideRaw(): string | null {
  try {
    return window.localStorage.getItem(DEV_OVERRIDE_KEY);
  } catch {
    return null;
  }
}

export function parseDevOverride(raw: string | null): DevOverride | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as { lang?: unknown; texts?: unknown };
    const texts: Messages = {};
    if (value.texts && typeof value.texts === "object") {
      for (const [key, text] of Object.entries(value.texts as Record<string, unknown>)) {
        if (typeof text === "string") texts[key] = text;
      }
    }
    return { lang: isLangCode(value.lang) ? value.lang : null, texts };
  } catch {
    return null;
  }
}
