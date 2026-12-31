import "server-only";
import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { cookies } from "next/headers";
import type { ActionResult } from "./action-result";
import { featureOn } from "./features";
import { createAdminClient } from "./supabase/admin";

// The marker of a block: a cookie in every browser in which a blocked account
// is signed in. It holds only the date on which the
// block ends (00:00 UTC) and a signature, the same for everyone with that
// date. The database makes it (moderation.marker), and this server, which has
// a copy of the key, checks it by itself: so no log of Supabase's shows that a
// browser with a marker was here. Never log it.
const COOKIE = "__Host-icepik-until";
const FORM = /^(\d{4}-\d{2}-\d{2})\.([\w-]{43})$/;

// 64 hex characters, from moderation.set_up(). Without it no marker counts: a
// mistake here may never stop anybody from reporting.
function markerKey() {
  const hex = process.env.BLOCK_MARKER_KEY?.trim() ?? "";
  return /^[0-9a-f]{64}$/i.test(hex) ? Buffer.from(hex, "hex") : null;
}

export const todayUtc = () => new Date().toISOString().slice(0, 10);

// The date of a marker whose signature is right, or null.
function dateOf(marker: string | undefined, key: Buffer) {
  const [, date, signature] = FORM.exec(marker ?? "") ?? [];
  if (!date) return null;
  const right = createHmac("sha256", key).update(`icepik-until ${date}`).digest();
  const given = Buffer.from(signature, "base64url");
  return given.length === right.length && timingSafeEqual(given, right) ? date : null;
}

// The dates that no longer count, because every block that ended then was
// lifted. In this server's memory, and asked for again after ten minutes. An
// older list says nothing: a new block may end on one of its dates.
const RENEW_MS = 10 * 60_000;
let lifted: ReadonlySet<string> = new Set();
let askedAt = 0;
let answeredAt = 0;
const isLifted = (date: string) => Date.now() - answeredAt < RENEW_MS && lifted.has(date);

// After a page has been sent (app/page.tsx), whoever it was for, so that
// nobody waits for it and the time of the request says nothing.
export async function renewLiftedDates() {
  if (!featureOn("moderation") || Date.now() - askedAt < RENEW_MS) return;
  askedAt = Date.now();
  const { data } = (await createAdminClient()?.rpc("lifted_dates")) ?? {};
  if (!Array.isArray(data)) return;
  lifted = new Set(data);
  answeredAt = askedAt;
}

// The date that this browser's marker holds, if it counts. stale: there is a
// cookie that doesn't count (any more), and it should go. With the feature
// switched off every marker goes.
export async function readMarker(): Promise<{ until: string | null; stale: boolean }> {
  const cookie = (await cookies()).get(COOKIE)?.value;
  if (cookie === undefined) return { until: null, stale: false };
  if (!featureOn("moderation")) return { until: null, stale: true };
  const key = markerKey();
  if (!key) return { until: null, stale: false };
  const date = dateOf(cookie, key);
  const counts = date !== null && date > todayUtc() && !isLifted(date);
  return { until: counts ? date : null, stale: !counts };
}

// The refusal of a report, a vote or a photo from a browser with a marker,
// before Supabase is asked anything. null: go on.
export async function blockedHere(): Promise<Extract<ActionResult<never>, { ok: false }> | null> {
  if (!featureOn("moderation")) return null;
  const { until } = await readMarker();
  return until ? { ok: false, code: "blocked", until } : null;
}

// Only in a server action, which can set cookies.
export async function dropMarker() {
  // As it was set: a browser refuses a "__Host-" cookie without these.
  (await cookies()).set(COOKIE, "", { path: "/", secure: true, httpOnly: true, sameSite: "lax", maxAge: 0 });
}

// Keeps a marker that the database gave this browser's account. Only a later
// date replaces an earlier one. Returns the date that counts now.
export async function keepMarker(marker: string) {
  const { until: before } = await readMarker();
  const key = markerKey();
  const date = key && dateOf(marker, key);
  if (!featureOn("moderation") || !date || date <= todayUtc() || (before && before >= date)) return before;
  // The database says that this date counts, whatever it said ten minutes ago.
  if (lifted.has(date)) lifted = new Set([...lifted].filter((other) => other !== date));
  (await cookies()).set(COOKIE, marker, {
    path: "/",
    secure: true,
    httpOnly: true,
    sameSite: "lax",
    expires: new Date(`${date}T00:00:00Z`),
  });
  return date;
}

// Tells the database that this browser has the marker, so that an account that
// waits to be deleted can go: at a random moment within a minute, and without
// naming the account, so that Supabase's log doesn't show whose browser it is.
// If the server stops before, the next visit does it again.
export async function reportMarker(session: string) {
  await sleep(randomInt(5_000, 55_000));
  await createAdminClient()?.rpc("marker_is_set", { p_session: session });
}
