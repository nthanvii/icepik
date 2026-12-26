// The translation helper, without React: t() and tp() for code outside
// components (alerts, metadata, lib/), and the current language, which
// lib/i18n/react.tsx follows. No package: texts are flat maps from key to
// text (messages/en.json), with {placeholders} and, for rich text, named
// tags (<b>…</b>) that tr() in react.tsx turns into elements.
//
// A key missing from another language falls back to English, so a
// half-translated file still shows every text. The English texts themselves
// are not imported here: in the browser the terms show before they are
// needed (english.ts).

import type en from "@/messages/en.json";
import { numberFormat, pluralRules } from "./formatters";
import { DEFAULT_LANG, languageInfo, type LangCode, type Messages } from "./languages";

export type { Messages };

// Every key of messages/en.json.
export type MessageKey = keyof typeof en;
// The base of a plural key: time.daysAgo for time.daysAgo.one/.other.
export type PluralKey = MessageKey extends infer K ? (K extends `${infer Base}.other` ? Base : never) : never;
export type Values = Record<string, string | number>;

export type ActiveLanguage = {
  lang: LangCode;
  // The format locale (lib/i18n/languages.ts).
  locale: string;
  messages: Messages;
};

// No texts until english.ts registers them.
let english = languageFor(DEFAULT_LANG, {});

export function registerEnglish(messages: Messages) {
  english = languageFor(DEFAULT_LANG, messages);
}

// The browser's language. Never set on the server, which answers many people
// at once: what it renders names its language (startLanguage, translate).
let active: ActiveLanguage | null = null;
const listeners = new Set<() => void>();

export function activeLanguage(): ActiveLanguage {
  return active ?? english;
}

// The language the page came in, with the texts it brought. In the browser it
// is the current one until another is activated.
export function startLanguage(lang: LangCode, messages: Messages): ActiveLanguage {
  const language = languageFor(lang, messages);
  if (typeof window !== "undefined") active ??= language;
  return language;
}

export function subscribeLanguage(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

// Makes a language current. messages: its file, already loaded, with any
// development override merged in.
export function activate(lang: LangCode, messages: Messages) {
  active = languageFor(lang, messages);
  listeners.forEach((listener) => listener());
}

export function languageFor(lang: LangCode, messages: Messages): ActiveLanguage {
  return { lang, locale: languageInfo(lang).formatLocale, messages };
}

// Fills {name} placeholders; an unknown one stays as it is.
export function fill(text: string, values: Values = {}) {
  return text.replace(/\{(\w+)\}/g, (match, name: string) => (name in values ? String(values[name]) : match));
}

// The text as it is in the file, in English if the language lacks it.
export function rawText(language: ActiveLanguage, key: string) {
  return language.messages[key] ?? english.messages[key] ?? key;
}

export function translate(language: ActiveLanguage, key: MessageKey, values?: Values) {
  return fill(rawText(language, key), values);
}

// The plural form's key for count: the language's own category, else .other.
// When the language lacks the key altogether, English and its rules.
export function pluralText(language: ActiveLanguage, key: PluralKey, count: number) {
  const own = `${key}.other` in language.messages ? language : english;
  const category = pluralRules(own.locale).select(count);
  return own.messages[`${key}.${category}`] ?? own.messages[`${key}.other`] ?? key;
}

export function translatePlural(language: ActiveLanguage, key: PluralKey, count: number, values: Values = {}) {
  return fill(pluralText(language, key, count), {
    ...values,
    count: numberFormat(language.locale).format(count),
  });
}

// The text in the current language.
export function t(key: MessageKey, values?: Values) {
  return translate(activeLanguage(), key, values);
}

// The plural text for count in the current language; {count} is formatted.
export function tp(key: PluralKey, count: number, values?: Values) {
  return translatePlural(activeLanguage(), key, count, values);
}
