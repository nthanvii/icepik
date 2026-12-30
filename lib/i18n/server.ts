// The language for what the server renders: <html lang>, the page's metadata
// and the terms. Chosen from the Accept-Language header among the enabled
// languages; nothing is stored, and the phone corrects <html lang> when its
// own choice differs (lib/i18n/react.tsx).

import { headers } from "next/headers";
import en from "@/messages/en.json";
import { languageFor, rawText, registerEnglish, type ActiveLanguage, type MessageKey, type Messages } from "./core";
import { DEFAULT_LANG, enabledLanguages, languageInfo, type LangCode } from "./languages";
import { parseAcceptLanguage, pickLang } from "./pick";

const EN: Messages = en;
registerEnglish(EN);

export async function serverLang(): Promise<LangCode> {
  const header = (await headers()).get("accept-language");
  return pickLang(null, parseAcceptLanguage(header), enabledLanguages(), DEFAULT_LANG);
}

// The language's texts, for t-like calls on the server (translate()).
export async function serverLanguage(): Promise<ActiveLanguage> {
  const lang = await serverLang();
  const load = languageInfo(lang).load;
  if (lang === DEFAULT_LANG || !load) return languageFor(DEFAULT_LANG, EN);
  try {
    const [first, later] = await Promise.all([load("first"), load("later")]);
    return languageFor(lang, { ...first, ...later });
  } catch {
    return languageFor(DEFAULT_LANG, EN);
  }
}

// The texts the page needs before the map screen's code is here: the terms,
// and the screen for when that code can't be downloaded (icepik-app.tsx).
const TERMS_TEXTS = /^(policy|consent|lava)\./;
const MORE_TEXTS: string[] = [
  "page.title",
  "error.consentScrollFirst",
  "error.generic",
  "error.siteDataBlocked",
  "error.listLoadFailedTitle",
  "error.listLoadFailed",
  "map.list.retry",
  "map.list.retrying",
] satisfies MessageKey[];

export type PageLanguage = { lang: LangCode; messages: Messages };

export async function pageLanguage(): Promise<PageLanguage> {
  const language = await serverLanguage();
  const keys = Object.keys(EN).filter((key) => TERMS_TEXTS.test(key) || MORE_TEXTS.includes(key));
  return {
    lang: language.lang,
    messages: Object.fromEntries(keys.map((key) => [key, rawText(language, key)])),
  };
}
