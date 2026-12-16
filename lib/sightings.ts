import type { Database } from "@/database.types";
import { t, tp } from "@/lib/i18n/core";
import { formatNumber, formatTime } from "@/lib/i18n/format";

export type Sighting = Database["public"]["Tables"]["sightings"]["Row"];
export type Category = Database["public"]["Enums"]["sighting_category"];
export type VoteType = Database["public"]["Enums"]["vote_type"];
export type Status = "verified" | "unverified" | "disputed";

// Same order and values as the database's sighting_category type. Names and
// hints are texts: categoryLabel() and categoryHint().
export const CATEGORIES: readonly Category[] = ["patrol", "vehicle", "checkpoint", "raid", "other"];

// Limits the database enforces, mirrored in the post form.
export const LIMITS = { label: 120, description: 280, count: 99 } as const;

export function statusOf(sighting: Sighting): Status {
  const status = sighting.verification_status;
  return status === "verified" || status === "disputed" ? status : "unverified";
}

// The part of a category's message keys. "other" is "misc" there: a key
// ending in .other would read as a plural form.
export function categoryKeyName(category: Category) {
  return CATEGORIES.includes(category) && category !== "other" ? category : "misc";
}

export function categoryLabel(category: Category) {
  return t(`category.${categoryKeyName(category)}`);
}

export function categoryHint(category: Category) {
  return t(`category.${categoryKeyName(category)}.hint`);
}

export function statusLabel(status: Status) {
  return t(`status.${status}`);
}

export function sightingTitle(sighting: Sighting) {
  return sighting.location_label || t(`sighting.fallbackTitle.${categoryKeyName(sighting.category)}`);
}

// Between the parts of a row of facts: decoration, not a word.
export const META_SEPARATOR = " · ";

// "Vehicle · 2 agents · 1 vehicle". Counts left empty mean "not sure".
export function sightingSummary(sighting: Sighting) {
  const parts = [categoryLabel(sighting.category)];
  if (sighting.agent_count != null) parts.push(tp("sighting.agents", sighting.agent_count));
  if (sighting.vehicle_count != null) parts.push(tp("sighting.vehicles", sighting.vehicle_count));
  return parts.join(META_SEPARATOR);
}

export function voteCounts(sighting: Sighting) {
  return t("sighting.votes", {
    confirmations: tp("sighting.confirmations", sighting.confirm_count),
    disputes: tp("sighting.disputes", sighting.dispute_count),
  });
}

export function isActive(sighting: Sighting, now: number) {
  return Date.parse(sighting.expires_at) > now;
}

// In the current language (messages/en.json, time.*). Message templates, not
// Intl.RelativeTimeFormat, which writes "5 min. ago".
export function timeAgo(iso: string, now: number) {
  const minutes = Math.floor((now - Date.parse(iso)) / 60000);
  if (minutes < 1) return t("time.justNow");
  if (minutes < 60) return tp("time.minutesAgo", minutes);
  const hours = Math.floor(minutes / 60);
  // Pins last hours, not days, so the minutes still matter: "1 hr 40 min
  // ago" and "1 hr 5 min ago" aren't the same sighting. "hr", not "h",
  // which screen readers read as a letter. A no-break space keeps each
  // number with its unit when the line wraps.
  if (hours < 24) {
    const rest = minutes % 60;
    return rest
      ? t("time.hoursMinutesAgo", { hours: formatNumber(hours), minutes: formatNumber(rest) })
      : tp("time.hoursAgo", hours);
  }
  return tp("time.daysAgo", Math.floor(hours / 24));
}

// "10:05 AM": the time of day in the app's language, not the browser's.
export function clockTime(iso: string) {
  return formatTime(iso);
}
