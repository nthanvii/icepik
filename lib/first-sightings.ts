// The active sightings, which the database lets anyone read. Asked for with
// the project's public key alone, so without the Supabase client's code and
// without the person's account.
import type { Sighting } from "./sightings";
import { isSupabaseConfigured, supabaseKey, supabaseUrl } from "./supabase/config";

// null: they couldn't be read. Newest first: a project answers with a limited
// number of rows, so the oldest are the ones left out if there are ever more.
export async function readSightings(): Promise<Sighting[] | null> {
  if (!isSupabaseConfigured) return null;
  const key = supabaseKey!;
  try {
    const answer = await fetch(`${supabaseUrl}/rest/v1/sightings?select=*&order=created_at.desc`, {
      // As the client sends them for someone without an account. Only an older
      // key, itself a token, goes in Authorization too.
      headers: {
        apikey: key,
        "Accept-Profile": "public",
        ...(key.startsWith("sb_publishable_") ? {} : { Authorization: `Bearer ${key}` }),
      },
    });
    return answer.ok ? await answer.json() : null;
  } catch {
    return null;
  }
}

// The first ones, asked for before the map screen's code is here
// (instrumentation-client.ts, consent-screen.tsx), and only once the person
// has agreed.
type First = { answer: Promise<Sighting[] | null>; arrived: Arrived | null };
export type Arrived = { sightings: Sighting[]; at: number };
let first: First | null = null;

export function askForSightings() {
  if (first) return;
  const asked: First = { answer: readSightings(), arrived: null };
  first = asked;
  void asked.answer.then((sightings) => {
    if (sightings) asked.arrived = { sightings, at: Date.now() };
  });
}

// "Try again" when the map's code didn't come (icepik-app.tsx): the ones asked
// for at the start may be old by now.
export function askAgainForSightings() {
  first = null;
  askForSightings();
}

// Those that are here already, so that the screen can be drawn with them the
// first time. They stay until firstSightings() hands them over.
export const arrivedSightings = () => first?.arrived ?? null;

export function firstSightings() {
  const asked = first;
  first = null;
  return asked?.answer ?? readSightings();
}
