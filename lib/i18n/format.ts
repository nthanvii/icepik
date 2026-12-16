// Times, numbers, distances and lists in the current language's format
// locale (lib/i18n/languages.ts), never the browser's own language.
//
// Distances leave out thousands separators, as toFixed() did, so English
// reads exactly as before ("1234.5 km").

import { activeLanguage, translate, type ActiveLanguage } from "./core";

export const METERS_PER_MILE = 1609.344;

// "10:05 AM" in en-US, "10:05 a.m." in es-US, "10.05" in id.
export function formatTime(date: Date | string | number, language: ActiveLanguage = activeLanguage()) {
  return new Date(date).toLocaleTimeString(language.locale, { hour: "numeric", minute: "2-digit" });
}

export function formatNumber(
  value: number,
  options?: Intl.NumberFormatOptions,
  language: ActiveLanguage = activeLanguage(),
) {
  return new Intl.NumberFormat(language.locale, options).format(value);
}

function oneDecimal(value: number, language: ActiveLanguage) {
  return formatNumber(value, { minimumFractionDigits: 1, maximumFractionDigits: 1, useGrouping: false }, language);
}

// "0.4 mi": miles with one decimal, at least 0.1, as the alert distances are
// in miles.
export function formatMiles(meters: number, language: ActiveLanguage = activeLanguage()) {
  const miles = Math.max(0.1, Math.round(meters / METERS_PER_MILE / 0.1) * 0.1);
  return translate(language, "alerts.distanceMiles", { n: oneDecimal(miles, language) });
}

// "120 m" under 1 km, rounded to 10 m; "1.4 km" from there.
export function formatMeters(meters: number, language: ActiveLanguage = activeLanguage()) {
  if (meters < 1000) {
    const n = formatNumber(Math.round(meters / 10) * 10, { useGrouping: false }, language);
    return translate(language, "distance.meters", { n });
  }
  return translate(language, "distance.kilometers", { n: oneDecimal(meters / 1000, language) });
}

// "Home, Work and Gym" in the language's own words.
export function formatList(
  items: string[],
  type: Intl.ListFormatType = "conjunction",
  language: ActiveLanguage = activeLanguage(),
) {
  return new Intl.ListFormat(language.locale, { style: "long", type }).format(items);
}
