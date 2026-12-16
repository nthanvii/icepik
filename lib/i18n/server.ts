// The language for what the server renders: <html lang> and the page's
// metadata. Chosen from the Accept-Language header among the enabled
// languages; nothing is stored, and the phone corrects <html lang> when its
// own choice differs (lib/i18n/react.tsx).

import { headers } from "next/headers";
import { EN, languageFor, type ActiveLanguage } from "./core";
import { DEFAULT_LANG, enabledLanguages, languageInfo, type LangCode } from "./languages";
import { parseAcceptLanguage, pickLang } from "./pick";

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
    return languageFor(lang, await load());
  } catch {
    return languageFor(DEFAULT_LANG, EN);
  }
}
