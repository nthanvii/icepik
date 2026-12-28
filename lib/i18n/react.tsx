// The translation helper for components: useT(), tr(), and
// useLanguageSetup(), which the app shell (icepik-app.tsx) calls once.
//
// The page comes in the language the server picked from Accept-Language, with
// the texts of the terms (server.ts). The phone has the last word: its choice
// and its settings are read only here, never on the server. All the texts of
// its language come with the map screen's code (loadLanguage).

import {
  createContext,
  Fragment,
  use,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { readAcceptedPolicyVersion, readStoredLanguage, rememberLanguage, useStoredLanguage } from "@/lib/device-storage";
import { later } from "@/lib/later";
import {
  activate,
  activeLanguage,
  fill,
  rawText,
  startLanguage,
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
const dev = DEV ? later(() => import("./dev")) : null;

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

// Rich text in the current language, as React nodes.
export function tr(key: MessageKey, values?: Values, tags?: Tags) {
  return richText(rawText(activeLanguage(), key), values, tags);
}

// --- useT ----------------------------------------------------------------------

// The language the page came in: what the server renders, and what the
// browser starts from. The app shell provides it.
export const PageLanguageContext = createContext<ActiveLanguage | null>(null);

export function useActiveLanguage() {
  const page = use(PageLanguageContext);
  return useSyncExternalStore(subscribeLanguage, activeLanguage, () => page ?? activeLanguage());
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

// The language this phone should show: the stored choice when it is enabled,
// else the first enabled match in navigator.languages, else English. In
// development builds the override comes first (dev.ts, once it is here).
function wantedLanguage(stored: string | null, preferred: string) {
  const tools = dev?.get();
  const raw = tools?.readDevOverrideRaw() ?? null;
  const override = tools?.parseDevOverride(raw);
  const lang =
    override?.lang ?? pickLang(stored, preferred ? preferred.split(",") : [], enabledLanguages(), DEFAULT_LANG);
  return { lang, texts: override?.texts, key: `${lang}|${raw ?? ""}` };
}

// The wanted language that is current with all its texts; null while the
// page's own are all there is.
let complete: string | null = null;

// Makes this phone's language current, with all its texts: its own file, and
// English, which it falls back to. Fails if English can't be downloaded; if
// only the language's own file can't, the app goes on in English.
export async function loadLanguage(): Promise<void> {
  if (dev) await dev.load();
  const wanted = wantedLanguage(readStoredLanguage(), navigatorLanguages());
  if (wanted.key === complete) return;
  const [{ EN }, own] = await Promise.all([
    import("./english"),
    languageInfo(wanted.lang)
      .load?.()
      .catch(() => null),
  ]);
  // Another choice was made while the files were on their way.
  if (wantedLanguage(readStoredLanguage(), navigatorLanguages()).key !== wanted.key) return loadLanguage();
  if (wanted.key === complete) return;
  // Without its own file the next call asks for it again.
  complete = own === null ? null : wanted.key;
  const lang = own ? wanted.lang : DEFAULT_LANG;
  // Copying close to a thousand texts takes a slow phone 30 ms: only for an
  // override.
  activate(lang, wanted.texts ? { ...(own ?? EN), ...wanted.texts } : (own ?? EN));
  syncHtmlLang(lang);
}

// For the app shell, once. language: for PageLanguageContext. ready: the texts
// on screen are in this phone's language; at once if the server picked the
// same. A later change keeps the old language on screen until the new one has
// loaded, so nothing open is lost.
export function useLanguageSetup(page: { lang: LangCode; messages: Messages }) {
  const [language] = useState(() => startLanguage(page.lang, page.messages));
  const stored = useStoredLanguage();
  const preferred = useSyncExternalStore(subscribeNavigator, navigatorLanguages, () => undefined);
  const shown = useSyncExternalStore(
    subscribeLanguage,
    () => activeLanguage().lang,
    () => page.lang,
  );
  const wanted = stored === undefined || preferred === undefined ? undefined : wantedLanguage(stored, preferred).lang;
  const [ready, setReady] = useState(false);
  if (!ready && !DEV && wanted === shown) setReady(true);

  useEffect(() => {
    if (wanted === undefined) return;
    if (!DEV && wanted === activeLanguage().lang) return syncHtmlLang(wanted);
    void loadLanguage()
      // Offline: the page's language stays.
      .catch(() => {})
      .then(() => setReady(true));
  }, [wanted]);

  return { language, ready };
}

// The language picked in ICEPik (null: the device's own), and the one the
// device asks for. For language-choice.tsx.
export function useLanguageChoice() {
  const stored = useStoredLanguage();
  const preferred = useSyncExternalStore(subscribeNavigator, navigatorLanguages, () => "");
  const choice = enabledLanguages().find((code) => code === stored) ?? null;
  return { choice, device: deviceLanguage(preferred) };
}

const deviceLanguage = (preferred: string) =>
  pickLang(null, preferred ? preferred.split(",") : [], enabledLanguages(), DEFAULT_LANG);

let choices = 0;

// Picks a language for this device (null: the device's own) and shows it.
// It is remembered only once its texts are here: until then, and when they
// can't be downloaded (false), the language on screen stays, not English.
export async function chooseLanguage(code: LangCode | null): Promise<boolean> {
  const turn = ++choices;
  try {
    await Promise.all([import("./english"), languageInfo(code ?? deviceLanguage(navigatorLanguages())).load?.()]);
  } catch {
    return false;
  }
  // Only the last one picked counts, and none once this device was cleared
  // ("Clear this device", also in another tab).
  if (turn !== choices || readAcceptedPolicyVersion() === null) return true;
  rememberLanguage(code);
  // Also when the wanted language stays the same: its file may have failed
  // before, and then English is on screen.
  await loadLanguage().catch(() => {});
  return true;
}

// The server set <html lang> from Accept-Language; correct it when the
// phone's choice differs.
function syncHtmlLang(lang: LangCode) {
  if (document.documentElement.lang !== lang) document.documentElement.lang = lang;
}
