// The languages ICEPik knows: the only list of them. Adding a language takes
// one entry here and one file in messages/ (its `load` line imports it), then
// `enabled: true` once its texts are checked (scripts/i18n/check.mjs).
//
// formatLocale is what times, numbers and distances follow. Spanish uses
// es-US (10:05 a.m., 1,234.5), not plain es (1234,5). Indonesian uses id
// (10.05, 1.234,5); change it here if its readers prefer another.

export type Messages = Record<string, string>;

export type LoadTexts = (part: "first" | "later") => Promise<Messages>;

export type LanguageInfo = {
  // Its name in its own language, for the language picker.
  name: string;
  formatLocale: string;
  // Miles or kilometers until the person picks one (lib/units.ts). Spanish is
  // for readers in the U.S. (es-US), where the road signs are in miles.
  units: "mi" | "km";
  // Only enabled languages are picked from the phone's or browser's settings.
  enabled: boolean;
  // Its file, in the two parts of text-parts.cjs. English has none here: its
  // texts are what the others fall back to (english.ts). A phone downloads only
  // its own language, once that has every text (next.config.ts).
  load?: LoadTexts;
};

const BASE = {
  en: { name: "English", formatLocale: "en-US", units: "mi", enabled: true },
  es: { name: "Español", formatLocale: "es-US", units: "mi", enabled: true, load: (part) => (part === "first" ? import("@/messages/es.json?first") : import("@/messages/es.json?later")).then((m) => m.default) },
  id: { name: "Bahasa Indonesia", formatLocale: "id", units: "km", enabled: true, load: (part) => (part === "first" ? import("@/messages/id.json?first") : import("@/messages/id.json?later")).then((m) => m.default) },
} satisfies Record<string, LanguageInfo>;

export type LangCode = keyof typeof BASE;

// Development builds (NEXT_PUBLIC_I18N_DEV=1) add a fake language for layout
// tests here at run time (lib/i18n/dev.ts); other builds never load that file.
export const LANGUAGES: Partial<Record<LangCode, LanguageInfo>> = { ...BASE };

export const DEFAULT_LANG: LangCode = "en";

export function languageInfo(code: LangCode): LanguageInfo {
  return LANGUAGES[code] ?? BASE.en;
}

export function enabledLanguages(): LangCode[] {
  return (Object.keys(LANGUAGES) as LangCode[]).filter((code) => LANGUAGES[code]?.enabled);
}

export function isLangCode(value: unknown): value is LangCode {
  return typeof value === "string" && Object.hasOwn(LANGUAGES, value);
}
