import type { ActionResult } from "./action-result";
import { roundCoord } from "./geo";
import type { Category, Sighting } from "./sightings";
import type { Client } from "./supabase/client";

const TIME_LIMIT_MS = 15_000;

type Spot = { lat: number; lng: number; category: Category };

// A report as it was sent. known: the sightings that were known before it.
// answer: what the server said, or will say.
export type SentReport = Spot & {
  agentCount: number | null;
  vehicleCount: number | null;
  locationLabel: string | null;
  description: string | null;
  known: ReadonlySet<string>;
  answer: Promise<ActionResult<Sighting>>;
};

// Those that were posted again since: the last press says how it ended.
export const postedAgain = new WeakSet<SentReport>();

export const sameSpot = (one: Spot, other: Spot) =>
  one.category === other.category && roundCoord(one.lat) === roundCoord(other.lat) && roundCoord(one.lng) === roundCoord(other.lng);

// Whether a report whose answer got lost is on the map all the same: one of
// the person's own, on its spot and of its kind, that nobody knew of before
// it. By id, not by time: a phone's clock can be wrong.
// null: it couldn't be found out.
export type FindReport = (sent: SentReport) => Promise<{ sighting: Sighting | null } | null>;

export async function findReport(supabase: Client | null, sent: SentReport): ReturnType<FindReport> {
  if (!supabase) return null;
  const signal = AbortSignal.timeout(TIME_LIMIT_MS);
  // Only the person's own rows come back: the session says who asks. Asked
  // once: supabase-js's own further tries take 7 seconds, and the person is
  // told to press again anyway.
  const [own, all] = await Promise.all([
    supabase.from("sighting_reporters").select("sighting_id").abortSignal(signal).retry(false),
    supabase.from("sightings").select("*").order("created_at", { ascending: false }).abortSignal(signal).retry(false),
  ]);
  if (!own.data || !all.data) return null;
  const mine = new Set(own.data.map((row) => row.sighting_id));
  const sighting = all.data.find((one) => mine.has(one.id) && !sent.known.has(one.id) && sameSpot(one, sent));
  return { sighting: sighting ?? null };
}
