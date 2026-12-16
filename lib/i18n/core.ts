// The translation helper, without React: t() and tp() for code outside
// components (alerts, metadata, lib/), and the current language, which
// lib/i18n/react.tsx follows. No package: texts are flat maps from key to
// text (messages/en.json), with {placeholders} and, for rich text, named
// tags (<b>…</b>) that tr() in react.tsx turns into elements.
//
// English is bundled. A key missing from another language falls back to
// English, so a half-translated file still shows every text.

import en from "@/messages/en.json";
import { DEFAULT_LANG, languageInfo, type LangCode, type Messages } from "./languages";

export const EN: Messages = en;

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

const ENGLISH: ActiveLanguage = { lang: DEFAULT_LANG, locale: languageInfo(DEFAULT_LANG).formatLocale, messages: EN };

// The server always works in English here: it renders no visible text, and
// what it does translate (metadata) names its language explicitly.
let active: ActiveLanguage = ENGLISH;
const listeners = new Set<() => void>();

export function activeLanguage() {
  return active;
}

export function englishLanguage() {
  return ENGLISH;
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
  active = { lang, locale: languageInfo(lang).formatLocale, messages };
  listeners.forEach((listener) => listener());
}

export function languageFor(lang: LangCode, messages: Messages): ActiveLanguage {
  return { lang, locale: languageInfo(lang).formatLocale, messages };
}

// Fills {name} placeholders; an unknown one stays as it is.
export function fill(text: string, values: Values = {}) {
  return text.replace(/\{(\w+)\}/g, (match, name: string) => (name in values ? String(values[name]) : match));
}

function raw(language: ActiveLanguage, key: string) {
  return language.messages[key] ?? EN[key] ?? key;
}

export function translate(language: ActiveLanguage, key: MessageKey, values?: Values) {
  return fill(raw(language, key), values);
}

// The plural form's key for count: the language's own category, else .other.
// When the language lacks the key altogether, English and its rules.
export function pluralText(language: ActiveLanguage, key: PluralKey, count: number) {
  const own = `${key}.other` in language.messages ? language : ENGLISH;
  const category = new Intl.PluralRules(own.locale).select(count);
  return own.messages[`${key}.${category}`] ?? own.messages[`${key}.other`] ?? key;
}

export function translatePlural(language: ActiveLanguage, key: PluralKey, count: number, values: Values = {}) {
  return fill(pluralText(language, key, count), {
    ...values,
    count: new Intl.NumberFormat(language.locale).format(count),
  });
}

// The text in the current language.
export function t(key: MessageKey, values?: Values) {
  return translate(active, key, values);
}

// The plural text for count in the current language; {count} is formatted.
export function tp(key: PluralKey, count: number, values?: Values) {
  return translatePlural(active, key, count, values);
}
