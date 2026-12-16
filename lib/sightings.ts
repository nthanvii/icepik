import type { Database } from "@/database.types";
import { t, tp } from "@/lib/i18n/core";
import { formatNumber, formatTime } from "@/lib/i18n/format";

export type Sighting = Database["public"]["Tables"]["sightings"]["Row"];
export type Category = Database["public"]["Enums"]["sighting_category"];
export type VoteType = Database["public"]["Enums"]["vote_type"];
export type Status = "verified" | "unverified" | "disputed";

// Same order and values as the database's sighting_category type.
export const CATEGORIES: { value: Category; label: string; hint: string }[] = [
  { value: "patrol", label: "Patrol", hint: "Agents walking or driving around" },
  { value: "vehicle", label: "Vehicle", hint: "ICE or unmarked vehicles waiting" },
  { value: "checkpoint", label: "Checkpoint", hint: "Agents stopping or checking people" },
  { value: "raid", label: "Raid", hint: "Agents entering a home or workplace" },
  { value: "other", label: "Other", hint: "Something else" },
];

export const STATUS_LABEL: Record<Status, string> = {
  verified: "Verified",
  unverified: "Unverified",
  disputed: "Disputed",
};

// Limits the database enforces, mirrored in the post form.
export const LIMITS = { label: 120, description: 280, count: 99 } as const;

export function statusOf(sighting: Sighting): Status {
  const status = sighting.verification_status;
  return status === "verified" || status === "disputed" ? status : "unverified";
}

export function categoryLabel(category: Category) {
  return CATEGORIES.find((c) => c.value === category)?.label ?? "Other";
}

export function sightingTitle(sighting: Sighting) {
  return sighting.location_label || `${categoryLabel(sighting.category)} sighting`;
}

function plural(count: number, word: string) {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

// "Vehicle · 2 agents · 1 vehicle". Counts left empty mean "not sure".
export function sightingSummary(sighting: Sighting) {
  const parts = [categoryLabel(sighting.category)];
  if (sighting.agent_count != null) parts.push(plural(sighting.agent_count, "agent"));
  if (sighting.vehicle_count != null) parts.push(plural(sighting.vehicle_count, "vehicle"));
  return parts.join(" · ");
}

export function voteCounts(sighting: Sighting) {
  return `${plural(sighting.confirm_count, "confirmation")} · ${plural(sighting.dispute_count, "dispute")}`;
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
