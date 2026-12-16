// The texts of push alerts live in messages/en.json under alerts.*, each
// with a note in messages/en.notes.json saying where it appears and how much
// room it has. This file reads them.
//
// {category}, {distance}, {place} and {limit} are filled in where the text
// is used. The service worker (public/sw.js) can't import anything: the page
// writes serviceWorkerTexts() into the alerts' IndexedDB copy
// (lib/alerts/idb.ts), and sw.js keeps an English copy as its fallback.
// scripts/i18n/check.mjs checks that the two stay in step.

import { activeLanguage, t, translate, type ActiveLanguage, type MessageKey, type Values } from "@/lib/i18n/core";
import { formatMiles as formatMilesIn, METERS_PER_MILE } from "@/lib/i18n/format";

export { METERS_PER_MILE };

// The name after "alerts.": alertText("turnedOn") is alerts.turnedOn.
export type AlertStringKey = MessageKey extends infer K ? (K extends `alerts.${infer Name}` ? Name : never) : never;

// The text of an entry in the current language, with its {placeholders}
// filled in.
export function alertText(key: AlertStringKey, values: Values = {}) {
  return t(`alerts.${key}` as MessageKey, values);
}

// The categories alerts name: lib/sightings.ts's labels, except "Other",
// which reads badly as "Other reported" (alerts.fallbackCategory instead).
const ALERT_CATEGORIES = ["patrol", "vehicle", "checkpoint", "raid"] as const;

function categoryKey(category: string) {
  return (ALERT_CATEGORIES as readonly string[]).includes(category)
    ? (`alerts.category.${category}` as MessageKey)
    : "alerts.fallbackCategory";
}

export function alertCategory(category: string) {
  return t(categoryKey(category));
}

// "0.4 mi": miles with one decimal, at least 0.1.
export function formatMiles(meters: number) {
  return formatMilesIn(meters);
}

// What the service worker needs, already in the chosen language, stored in
// IndexedDB as "texts". The version lets sw.js ignore a copy it can't read.
// locale: the format locale for distances; sw.js copies made before it
// existed have none, and sw.js then formats as it always did.
export type ServiceWorkerTexts = {
  v: 1;
  locale?: string;
  categories: Record<string, string>;
  fallbackCategory: string;
  privateTitle: string;
  privateBody: string;
  detailTitle: string;
  detailBodyNear: string;
  detailBodyFar: string;
  noPlaceTitle: string;
  noPlaceBody: string;
  brokenTitle: string;
  lastPlace: string;
  distanceMiles: string;
};

// language: the current one unless given.
export function serviceWorkerTexts(language: ActiveLanguage = activeLanguage()): ServiceWorkerTexts {
  const text = (key: AlertStringKey) => translate(language, `alerts.${key}` as MessageKey);
  return {
    v: 1,
    locale: language.locale,
    categories: Object.fromEntries(
      ALERT_CATEGORIES.map((category) => [category, translate(language, categoryKey(category))]),
    ),
    fallbackCategory: text("fallbackCategory"),
    privateTitle: text("privateTitle"),
    privateBody: text("privateBody"),
    detailTitle: text("detailTitle"),
    detailBodyNear: text("detailBodyNear"),
    detailBodyFar: text("detailBodyFar"),
    noPlaceTitle: text("noPlaceTitle"),
    noPlaceBody: text("noPlaceBody"),
    brokenTitle: text("brokenTitle"),
    lastPlace: text("lastPlace"),
    distanceMiles: text("distanceMiles"),
  };
}
