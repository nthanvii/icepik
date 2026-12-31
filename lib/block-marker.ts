import "server-only";
import { createHmac, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import type { ActionResult } from "./action-result";
import type { Block } from "./block-answer";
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

// After a page has been sent (app/page.tsx) and in app/api/block, whoever it is
// for, so that the time of the request says nothing.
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

// The cookie of an answer that changes nothing: a name that no browser ever
// keeps, because it has already expired when it arrives. As long as the real one.
const NOTHING = "__Host-icepik-empty";

// What the profile's answer (block) does to this browser's marker. Returns the
// date that counts now. Only in a route handler or a server action, which can
// set cookies.
//
// Every answer sets one cookie, always equally long: a marker, the end of one,
// or nothing. Otherwise the size of the answer would show, to whoever sees the
// traffic, that this browser was blocked just now.
export async function settleMarker(block: Block | null): Promise<string | null> {
  const store = await cookies();
  const set = (name: string, value: string | null, date: string | null) =>
    store.set(name, value ?? `${todayUtc()}.${randomBytes(32).toString("base64url")}`, {
      path: "/",
      secure: true,
      httpOnly: true,
      sameSite: "lax",
      expires: date ? new Date(`${date}T00:00:00Z`) : new Date(0),
    });
  const { until, stale } = await readMarker();

  // Lifted: the marker with that date goes, and an older one of the same
  // block, from before it was made longer. A later one is another block's.
  // This takes the browser's word: whoever wants to be rid of a cookie can
  // delete it in the browser as well.
  if (block?.state === "l" && until && until <= block.until) {
    set(COOKIE, null, null);
    return null;
  }
  // A marker that the database gave this browser's account. Only a later date
  // replaces an earlier one.
  if (featureOn("moderation") && (block?.state === "m" || block?.state === "d")) {
    const key = markerKey();
    const date = key && dateOf(block.marker, key);
    if (date && date > todayUtc() && (!until || until < date)) {
      // The database says that this date counts, whatever it said ten minutes ago.
      if (lifted.has(date)) lifted = new Set([...lifted].filter((other) => other !== date));
      set(COOKIE, block.marker, date);
      return date;
    }
  }
  if (until) set(COOKIE, store.get(COOKIE)!.value, until);
  else if (stale) set(COOKIE, null, null);
  else set(NOTHING, null, null);
  return until;
}

// Tells the database that this browser has the marker, so that an account that
// waits to be deleted can go. For everybody else the same call goes out with a
// made-up number that fits nothing (session: null). So neither Supabase's log
// nor how long this server worked shows whose browser it is.
export async function reportMarker(session: string | null) {
  await createAdminClient()?.rpc("marker_is_set", { p_session: session ?? randomUUID() });
}
