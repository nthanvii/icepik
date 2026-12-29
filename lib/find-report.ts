import { roundCoord } from "./geo";
import type { Category, Sighting } from "./sightings";
import type { Client } from "./supabase/client";

const TIME_LIMIT_MS = 15_000;

// Whether a report whose answer got lost is on the map all the same: one of
// the person's own, on this spot and of this kind, that nobody knew of before
// the first try. By id, not by time: a phone's clock can be wrong.
// null: it couldn't be found out.
export type FindReport = (
  known: ReadonlySet<string>,
  report: { lat: number; lng: number; category: Category },
) => Promise<{ sighting: Sighting | null } | null>;

export async function findReport(supabase: Client | null, ...[known, report]: Parameters<FindReport>): ReturnType<FindReport> {
  if (!supabase) return null;
  const signal = AbortSignal.timeout(TIME_LIMIT_MS);
  // Only the person's own rows come back: the session says who asks.
  const [own, all] = await Promise.all([
    supabase.from("sighting_reporters").select("sighting_id").abortSignal(signal),
    supabase.from("sightings").select("*").order("created_at", { ascending: false }).abortSignal(signal),
  ]);
  if (!own.data || !all.data) return null;
  const mine = new Set(own.data.map((row) => row.sighting_id));
  const [lat, lng] = [roundCoord(report.lat), roundCoord(report.lng)];
  const sighting = all.data.find(
    (one) => mine.has(one.id) && !known.has(one.id) && one.category === report.category && roundCoord(one.lat) === lat && roundCoord(one.lng) === lng,
  );
  return { sighting: sighting ?? null };
}
