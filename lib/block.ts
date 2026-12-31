import { useSyncExternalStore } from "react";
import type { ActionResult } from "./action-result";
import { readBlock } from "./block-answer";
import type { ErrorCode } from "./errors";
import { featureOn } from "./features";
import type { MessageKey, Values } from "./i18n/core";
import { formatBlockEnd } from "./i18n/format";
import type { Client } from "./supabase/client";

// A block, on the phone's side (the server's: lib/block-marker.ts). Two things
// can say until when somebody can't post or vote: the marker in this browser,
// whoever is signed in, and the account's own profile. Both are dates, and
// the block ends as that day begins in UTC.

// The date of this browser's marker, as ICEPik's server last said it. The
// cookie itself can't be read here.
let marker: string | null = null;
const listeners = new Set<() => void>();

const counts = (date: string | null) => (date && date > new Date().toISOString().slice(0, 10) ? date : null);
export const markerNow = () => counts(marker);

export function setMarker(date: string | null) {
  const next = counts(date);
  if (marker === next) return;
  marker = next;
  listeners.forEach((listener) => listener());
}

// The date until which only the blocked account can be used in this browser.
export const useMarker = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    markerNow,
    () => null,
  );

// The date in the account's own profile, or null.
export function ownBlock(answer: unknown) {
  const block = readBlock(answer);
  return block && block.state !== "l" ? counts(block.until) : null;
}

export const later = (one: string | null, other: string | null) => (one && other && one > other ? one : (other ?? one));

// Hands the profile's answer to ICEPik's server, which keeps the marker, and
// asks which date counts now. Without an answer from there, the last one does.
export async function tellServer(answer?: string | null) {
  try {
    const response = await fetch("/api/block", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ answer: answer ?? "" }),
    });
    const { until } = (await response.json()) as { until?: unknown };
    if (typeof until === "string") setMarker(until);
  } catch {
    // No connection, or not an answer.
  }
  return markerNow();
}

// The person's own profile. The same request everywhere, so that Supabase's
// log doesn't show what it is for.
export const readProfile = (supabase: Client) =>
  supabase
    .from("profiles")
    .select(featureOn("moderation") ? "sightings_posted, votes_cast, blocked_until" : "sightings_posted, votes_cast")
    .maybeSingle<{ sightings_posted: number; votes_cast: number; blocked_until?: string | null }>();

// Before this browser's session ends or another one takes its place: the last
// moment at which the database gives this browser the marker. For everybody,
// and for no longer than WAIT_MS: what the person asked for goes on in any
// case. Whether there is an account, the session says and not the screen,
// which doesn't have it yet, or lost it for a moment. Returns the marker's
// date, the account's own, and whether the database answered about that.
const WAIT_MS = 3000;
export async function markerBefore(supabase: Client, wait = WAIT_MS) {
  const said: { marker: string | null; own: string | null; read: boolean } = { marker: null, own: null, read: false };
  if (!featureOn("moderation")) return { ...said, read: true };
  const ask = async () => {
    const { data } = await supabase.auth.getSession();
    const profile = data.session ? await readProfile(supabase) : null;
    said.own = ownBlock(profile?.data?.blocked_until);
    said.read = !profile?.error;
    await tellServer(profile?.data?.blocked_until);
  };
  await Promise.race([ask(), new Promise((resolve) => window.setTimeout(resolve, wait))]).catch(() => undefined);
  return { ...said, marker: markerNow() };
}

// What the database answers to a blocked account. Others get these too, so
// the app then looks at the profile, whoever it is.
const MAYBE_BLOCKED: ReadonlySet<ErrorCode> = new Set<ErrorCode>(["postRateLimit", "sightingMissing", "photoNotYours"]);
export type Refusal = Extract<ActionResult<never>, { ok: false }>;
export const maybeBlocked = ({ code }: Refusal) =>
  featureOn("moderation") && (code === "blocked" || MAYBE_BLOCKED.has(code));

// A message that names the end of a block keeps the date, and gets its words
// when it is shown: then they follow a change of language.
export const untilMsg = (key: MessageKey, date: string): { key: MessageKey; values: Values } => ({
  key,
  values: { untilDate: date },
});
export const withUntil = (values?: Values): Values | undefined =>
  typeof values?.untilDate === "string" ? { ...values, until: formatBlockEnd(values.untilDate) } : values;
