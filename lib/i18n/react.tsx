// The translation helper for components: useT(), tr(), and
// useLanguageSetup(), which the app shell (icepik-app.tsx) calls once.
//
// The language is resolved only on the phone, in a store read with
// useSyncExternalStore, as useAcceptedPolicyVersion() is: never while
// rendering on the server, where there is no navigator or localStorage.

import { Fragment, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { useStoredLanguage } from "@/lib/device-storage";
import {
  activate,
  activeLanguage,
  EN,
  englishLanguage,
  fill,
  subscribeLanguage,
  translate,
  translatePlural,
  type ActiveLanguage,
  type MessageKey,
  type PluralKey,
  type Values,
} from "./core";
import { DEFAULT_LANG, enabledLanguages, languageInfo, type LangCode, type Messages } from "./languages";
import { pickLang } from "./pick";

// Builds with NEXT_PUBLIC_I18N_DEV=1 load lib/i18n/dev.ts (the fake language
// and the override). In every other build this is false when the app is
// built, so that file is left out.
const DEV = process.env.NEXT_PUBLIC_I18N_DEV === "1";
type DevTools = typeof import("./dev");

// --- Rich text ---------------------------------------------------------------

// Named tags only, not nested: "Read <link>the policy</link>." with
// { link: (chunks) => <a href="/policy">{chunks}</a> }. Placeholders are
// filled inside each piece, so a value can never add a tag.
export type Tags = Record<string, (chunks: ReactNode) => ReactNode>;

export function richText(text: string, values: Values = {}, tags: Tags = {}): ReactNode[] {
  const out: ReactNode[] = [];
  const pattern = /<(\w+)>([\s\S]*?)<\/\1>/g;
  let last = 0;
  let index = 0;
  for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
    if (match.index > last) out.push(fill(text.slice(last, match.index), values));
    const render = tags[match[1]];
    const inner = fill(match[2], values);
    out.push(<Fragment key={index++}>{render ? render(inner) : inner}</Fragment>);
    last = pattern.lastIndex;
  }
  if (last < text.length) out.push(fill(text.slice(last), values));
  return out;
}

function rawText(language: ActiveLanguage, key: MessageKey) {
  return language.messages[key] ?? EN[key] ?? key;
}

// Rich text in the current language, as React nodes.
export function tr(key: MessageKey, values?: Values, tags?: Tags) {
  return richText(rawText(activeLanguage(), key), values, tags);
}

// --- useT ----------------------------------------------------------------------

export function useActiveLanguage() {
  return useSyncExternalStore(subscribeLanguage, activeLanguage, englishLanguage);
}

// t, tp and tr in the current language; components re-render when it changes.
export function useT() {
  const language = useActiveLanguage();
  return useMemo(
    () => ({
      lang: language.lang,
      locale: language.locale,
      language,
      t: (key: MessageKey, values?: Values) => translate(language, key, values),
      tp: (key: PluralKey, count: number, values?: Values) => translatePlural(language, key, count, values),
      tr: (key: MessageKey, values?: Values, tags?: Tags) => richText(rawText(language, key), values, tags),
    }),
    [language],
  );
}

// --- Choosing and loading the language ------------------------------------------

function subscribeNavigator(listener: () => void) {
  window.addEventListener("languagechange", listener);
  return () => window.removeEventListener("languagechange", listener);
}

// A string, so the snapshot compares by value.
const navigatorLanguages = () => (navigator.languages ?? [navigator.language]).join(",");

const loaded = new Map<LangCode, Messages>([[DEFAULT_LANG, EN]]);

async function loadMessages(lang: LangCode): Promise<Messages | null> {
  const cached = loaded.get(lang);
  if (cached) return cached;
  const load = languageInfo(lang).load;
  if (!load) return null;
  try {
    const messages = await load();
    loaded.set(lang, messages);
    return messages;
  } catch {
    // Offline, or the file couldn't load: English, which is bundled.
    return null;
  }
}

// What is applied: the language, and in development builds the override.
let appliedKey: string | null = DEV ? null : DEFAULT_LANG;
// Whether the first language is in place.
let started = false;

// The language this phone should show: the stored choice when it is enabled,
// else the first enabled match in navigator.languages, else English.
// Returns true once the first language's texts are in place; the shell shows
// the splash until then. For English, at once. A later change keeps the old
// language on screen until the new one has loaded, so nothing open is lost.
export function useLanguageSetup(): boolean {
  const stored = useStoredLanguage();
  const preferred = useSyncExternalStore(subscribeNavigator, navigatorLanguages, () => undefined);
  // Re-render when a language is applied.
  useActiveLanguage();
  const [dev, setDev] = useState<DevTools | null>(null);
  useEffect(() => {
    if (DEV) void import("./dev").then(setDev);
  }, []);

  // In development builds, read once dev.ts is in place.
  const overrideRaw = DEV && dev ? dev.readDevOverrideRaw() : null;
  let wanted: LangCode | undefined;
  if (stored !== undefined && preferred !== undefined && (!DEV || dev)) {
    const override = DEV && dev ? dev.parseDevOverride(overrideRaw) : null;
    wanted = override?.lang ?? pickLang(stored, preferred ? preferred.split(",") : [], enabledLanguages(), DEFAULT_LANG);
  }
  const wantedKey = wanted === undefined ? undefined : DEV ? `${wanted}|${overrideRaw ?? ""}` : wanted;

  useEffect(() => {
    if (wanted === undefined || wantedKey === undefined) return;
    if (wantedKey === appliedKey) {
      started = true;
      syncHtmlLang(activeLanguage().lang);
      return;
    }
    let cancelled = false;
    void loadMessages(wanted).then((messages) => {
      if (cancelled) return;
      const override = DEV && dev ? dev.parseDevOverride(overrideRaw) : null;
      const lang = messages ? wanted : DEFAULT_LANG;
      appliedKey = wantedKey;
      started = true;
      activate(lang, { ...(messages ?? EN), ...(override?.texts ?? {}) });
      syncHtmlLang(lang);
    });
    return () => {
      cancelled = true;
    };
  }, [wanted, wantedKey, overrideRaw, dev]);

  return started || (wantedKey !== undefined && wantedKey === appliedKey);
}

// The server set <html lang> from Accept-Language; correct it when the
// phone's choice differs.
function syncHtmlLang(lang: LangCode) {
  if (document.documentElement.lang !== lang) document.documentElement.lang = lang;
}
