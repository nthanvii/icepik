// The active sightings, which the database lets anyone read. Asked for with
// the project's public key alone, so without the Supabase client's code and
// without the person's account.
import type { Sighting } from "./sightings";
import { projectFor } from "./supabase/config";

// null: they couldn't be read.
export async function readSightings(demo: boolean): Promise<Sighting[] | null> {
  const { url, key, configured } = projectFor(demo);
  if (!configured) return null;
  try {
    const answer = await fetch(`${url}/rest/v1/sightings?select=*`, {
      // As the client sends them for someone without an account. Only an older
      // key, itself a token, goes in Authorization too.
      headers: {
        apikey: key!,
        "Accept-Profile": "public",
        ...(key!.startsWith("sb_publishable_") ? {} : { Authorization: `Bearer ${key}` }),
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
type First = { demo: boolean; answer: Promise<Sighting[] | null>; arrived: Arrived | null };
export type Arrived = { sightings: Sighting[]; at: number };
let first: First | null = null;

export function askForSightings(demo: boolean) {
  if (first) return;
  const asked: First = { demo, answer: readSightings(demo), arrived: null };
  first = asked;
  void asked.answer.then((sightings) => {
    if (sightings) asked.arrived = { sightings, at: Date.now() };
  });
}

// "Try again" when the map's code didn't come (icepik-app.tsx): the ones asked
// for at the start may be old by now.
export function askAgainForSightings(demo: boolean) {
  first = null;
  askForSightings(demo);
}

// Those that are here already, so that the screen can be drawn with them the
// first time. They stay until firstSightings() hands them over.
export function arrivedSightings(demo: boolean) {
  return first?.demo === demo ? first.arrived : null;
}

export function firstSightings(demo: boolean) {
  const asked = first;
  first = null;
  return asked?.demo === demo ? asked.answer : readSightings(demo);
}
