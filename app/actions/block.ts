"use server";

// The marker of a block (lib/block-marker.ts). The app hands over what the
// database said about the account's own block, in the answer with the person's
// profile, and this keeps the marker in a cookie, or deletes it.
//
// Everybody's app calls this at the same moments, blocked or not, so that no
// log shows who is blocked. The rules of app/actions/sightings.ts apply here
// too: the input is checked, and nothing is logged.

import { after } from "next/server";
import type { ActionResult } from "@/lib/action-result";
import { readBlock } from "@/lib/block-answer";
import { dropMarker, keepMarker, readMarker, reportMarker } from "@/lib/block-marker";
import { createClient } from "@/lib/supabase/server";

// answer: the profile's blocked_until, as the database sent it. Without one,
// only a marker that no longer counts goes. Returns the date that counts now.
export async function tellBlock(answer?: string): Promise<ActionResult<string | null>> {
  const block = readBlock(answer);
  // For everybody with an account, though only an account that waits to be
  // deleted needs it: with some kinds of token this asks Supabase.
  const session = answer === undefined ? null : await sessionId();
  const { until, stale } = await readMarker();
  if (stale) await dropMarker();

  // Lifted: the marker with that date goes, and an older one of the same
  // block, from before it was made longer. A later one is another block's.
  // This takes the browser's word: whoever wants to be rid of a cookie can
  // delete it in the browser as well.
  if (block?.state === "l" && until && until <= block.until) {
    await dropMarker();
    return { ok: true, data: null };
  }
  if (block?.state !== "m" && block?.state !== "d") return { ok: true, data: until };

  const kept = await keepMarker(block.marker);
  if (block.state === "d" && kept && session) after(() => reportMarker(session));
  return { ok: true, data: kept };
}

// The session of this browser's own token, or null.
async function sessionId() {
  try {
    const { data } = await (await createClient()).auth.getClaims();
    return data?.claims.session_id ?? null;
  } catch {
    return null;
  }
}
