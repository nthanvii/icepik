// The marker of a block (lib/block-marker.ts). The app hands over what the
// database said about the account's own block, in the answer with the person's
// profile, and this keeps the marker in a cookie, or deletes it.
//
// Everybody's app calls this at the same moments, blocked or not, and every
// answer is equally long, so that neither a log nor the size of the traffic
// shows who is blocked. A route and not a server action: when a server action
// changes a cookie, Next.js sends the whole page along. Never log the request.
import { after, NextResponse } from "next/server";
import { NO_DATE, readBlock } from "@/lib/block-answer";
import { renewLiftedDates, reportMarker, settleMarker } from "@/lib/block-marker";
import { featureOn } from "@/lib/features";
import { fromThisSite } from "@/lib/same-origin";
import { createClient } from "@/lib/supabase/server";

// Body: { answer }, the profile's blocked_until as the database sent it, or ""
// without an account: then only a marker that no longer counts goes. The answer
// holds the date that counts now.
export async function POST(request: Request) {
  if (!fromThisSite(request)) return new NextResponse(null, { status: 403 });
  const body: unknown = await request.json().catch(() => null);
  const { answer } = (body ?? {}) as { answer?: unknown };
  const block = readBlock(answer);
  // For everybody with an account, though only an account that waits to be
  // deleted needs it: with some kinds of token this asks Supabase.
  const session = answer ? await sessionId() : null;
  // This route doesn't share the page's memory. At most every ten minutes,
  // whoever asks, and nobody looks at a screen that waits for it.
  await renewLiftedDates().catch(() => undefined);
  const until = await settleMarker(block);
  if (answer && featureOn("moderation")) after(() => reportMarker(block?.state === "d" && until ? session : null));
  return NextResponse.json({ until: until ?? NO_DATE }, { headers: { "Cache-Control": "no-store" } });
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
