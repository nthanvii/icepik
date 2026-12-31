// Times, numbers, distances and lists in the current language's format
// locale (lib/i18n/languages.ts), never the browser's own language.
//
// Distances leave out thousands separators, as toFixed() did, so English
// reads exactly as before ("1234.5 km").

import { activeLanguage, translate, translatePlural, type ActiveLanguage } from "./core";
import { listFormat, numberFormat } from "./formatters";

export const METERS_PER_MILE = 1609.344;

// "10:05 AM" in en-US, "10:05 a.m." in es-US, "10.05" in id.
export function formatTime(date: Date | string | number, language: ActiveLanguage = activeLanguage()) {
  return new Date(date).toLocaleTimeString(language.locale, { hour: "numeric", minute: "2-digit" });
}

// "January 5, 7:00 PM": when a block ends, on this device's clock. A block's
// date is a day in UTC, and it ends as that day begins.
export function formatBlockEnd(date: string, language: ActiveLanguage = activeLanguage()) {
  const end = new Date(`${date}T00:00:00Z`);
  const day = end.toLocaleDateString(language.locale, { month: "long", day: "numeric" });
  return `${day}, ${formatTime(end, language)}`;
}

export function formatNumber(
  value: number,
  options?: Intl.NumberFormatOptions,
  language: ActiveLanguage = activeLanguage(),
) {
  return numberFormat(language.locale, options).format(value);
}

function oneDecimal(value: number, language: ActiveLanguage) {
  return formatNumber(value, { minimumFractionDigits: 1, maximumFractionDigits: 1, useGrouping: false }, language);
}

// "0.4 mi": miles with one decimal, at least 0.1, as the alert distances are
// in miles.
function formatMiles(meters: number, language: ActiveLanguage = activeLanguage()) {
  const miles = Math.max(0.1, Math.round(meters / METERS_PER_MILE / 0.1) * 0.1);
  return translate(language, "alerts.distanceMiles", { n: oneDecimal(miles, language) });
}

// "120 m" under 1 km, rounded to 10 m; "1.4 km" from there.
function formatMeters(meters: number, language: ActiveLanguage = activeLanguage()) {
  const tens = Math.round(meters / 10) * 10;
  if (tens < 1000) {
    return translate(language, "distance.meters", { n: formatNumber(tens, { useGrouping: false }, language) });
  }
  return translate(language, "distance.kilometers", { n: oneDecimal(meters / 1000, language) });
}

// Miles or kilometers: lib/units.ts knows which.
export type Units = "mi" | "km";

const METERS_PER_FOOT = 0.3048;

// How far a sighting is. Miles: "400 ft" under 1,000 ft, rounded to 50 ft,
// since every distance there would read "0.1 mi" or "0.2 mi".
export function formatDistance(meters: number, units: Units, language: ActiveLanguage = activeLanguage()) {
  if (units === "km") return formatMeters(meters, language);
  const feet = Math.max(50, Math.round(meters / METERS_PER_FOOT / 50) * 50);
  if (feet >= 1000) return formatMiles(meters, language);
  return translate(language, "distance.feet", { n: formatNumber(feet, { useGrouping: false }, language) });
}

// How far an alert's sighting is: "0.4 mi", at least 0.1; "300 m", at least
// 100, or "1.4 km". public/sw.js does the same sums: keep in step.
export function formatAlertDistance(meters: number, units: Units, language: ActiveLanguage = activeLanguage()) {
  if (units === "mi") return formatMiles(meters, language);
  const hundreds = Math.max(100, Math.round(meters / 100) * 100);
  if (hundreds < 1000) {
    return translate(language, "alerts.distanceMeters", { n: formatNumber(hundreds, undefined, language) });
  }
  return translate(language, "alerts.distanceKilometers", { n: oneDecimal(hundreds / 1000, language) });
}

// A distance ICEPik sets itself (the alert distance, the vote limit), with at
// most one decimal. "words" is for sentences and speech ("1 mile"), "short"
// for little room ("1 mi").
export function formatSetDistance(
  meters: number,
  units: Units,
  style: "words" | "short",
  language: ActiveLanguage = activeLanguage(),
) {
  const value = Math.round((meters / (units === "mi" ? METERS_PER_MILE : 1000)) * 10) / 10;
  const n = formatNumber(value, undefined, language);
  if (units === "km") return translate(language, style === "words" ? "distance.kilometers" : "alerts.distanceKilometers", { n });
  return style === "words"
    ? translatePlural(language, "alerts.distanceValueText", value)
    : translate(language, "alerts.distanceOption", { n });
}

// "Home, Work and Gym" in the language's own words.
export function formatList(
  items: string[],
  type: Intl.ListFormatType = "conjunction",
  language: ActiveLanguage = activeLanguage(),
) {
  return listFormat(language.locale, type).format(items);
}
