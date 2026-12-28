// The texts of push alerts live in messages/en.json under alerts.*, each
// with a note in messages/en.notes.json saying where it appears and how much
// room it has. This file reads them.
//
// {category}, {distance} and {place} are filled in where the text
// is used. The service worker (public/sw.js) can't import anything: the page
// writes serviceWorkerTexts() into the alerts' IndexedDB copy
// (lib/alerts/idb.ts), and sw.js keeps an English copy as its fallback.
// scripts/i18n/check.mjs checks that the two stay in step.

import { activeLanguage, t, translate, type ActiveLanguage, type MessageKey, type Values } from "@/lib/i18n/core";
import { formatSetDistance, METERS_PER_MILE, type Units } from "@/lib/i18n/format";
import { currentUnits } from "@/lib/units";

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

// What the service worker needs, already in the chosen language, stored in
// IndexedDB as "texts". The version lets sw.js ignore a copy it can't read.
// locale: the format locale for distances; sw.js copies made before it
// existed have none, and sw.js then formats as it always did. The same for
// units: without them, miles.
export type ServiceWorkerTexts = {
  v: 1;
  locale?: string;
  units?: Units;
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
  distanceMeters: string;
  distanceKilometers: string;
};

// alertMiles: the alert distance now. Its words are filled in here, so a
// worker from before kilometers shows them right too.
export function serviceWorkerTexts(
  alertMiles: number,
  language: ActiveLanguage = activeLanguage(),
  units: Units = currentUnits(language),
): ServiceWorkerTexts {
  const text = (key: AlertStringKey) => translate(language, `alerts.${key}` as MessageKey);
  return {
    v: 1,
    locale: language.locale,
    units,
    categories: Object.fromEntries(
      ALERT_CATEGORIES.map((category) => [category, translate(language, categoryKey(category))]),
    ),
    fallbackCategory: text("fallbackCategory"),
    privateTitle: text("privateTitle"),
    privateBody: text("privateBody"),
    detailTitle: text("detailTitle"),
    detailBodyNear: text("detailBodyNear"),
    detailBodyFar: translate(language, "alerts.detailBodyFar", {
      distance: formatSetDistance(alertMiles * METERS_PER_MILE, units, "short", language),
    }),
    noPlaceTitle: text("noPlaceTitle"),
    noPlaceBody: text("noPlaceBody"),
    brokenTitle: text("brokenTitle"),
    lastPlace: text("lastPlace"),
    distanceMiles: text("distanceMiles"),
    distanceMeters: text("distanceMeters"),
    distanceKilometers: text("distanceKilometers"),
  };
}
