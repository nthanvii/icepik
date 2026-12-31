import { createBrowserClient } from "@supabase/ssr";
import type { Session } from "@supabase/supabase-js";
import { signInWithPasswordAgain } from "@/app/_components/account-form-parts";
import type { Database } from "@/database.types";
import { later, markerBefore, markerNow, ownBlock, readProfile, setMarker } from "./block";
import { featureOn } from "./features";
import type { Client } from "./supabase/client";
import { supabaseKey, supabaseUrl } from "./supabase/config";
import { handOver } from "./supabase/renewals";

type Problem = { code?: string; blockedUntil?: string };

// Log in, and the log-in after a password reset. In a browser with a marker
// (lib/block.ts) only a blocked account can be used.
//
// Which account it is, only the log-in shows. So it happens once, in a client
// that keeps nothing in the browser, and the account's own profile is read
// with it. Then this browser takes that same session over; or it ends, and the
// account that was here before stays, which may be an unsaved one that nobody
// could get back. Everybody's log-in goes this way, with or without a marker.
//
// blockedUntil: refused, because of the marker.
export async function logIn(
  supabase: Client,
  loginId: string,
  password: string,
  options: { captchaToken: string } | undefined,
): Promise<Problem | null> {
  if (!featureOn("moderation")) return signInWithPasswordAgain(supabase, loginId, password, options);

  await markerBefore(supabase);
  const { client, forget } = clientWithoutMemory();
  try {
    const { data, error } = await client.auth.signInWithPassword({ email: loginId, password, options });
    if (error) return error;
    const profile = await readProfile(client).then(
      ({ data }) => data,
      () => null,
    );
    const own = ownBlock(profile?.blocked_until);
    // Read now: the marker may have come since.
    const marker = markerNow();
    if (marker && !own) {
      void supabase.auth.admin.signOut(data.session.access_token, "local").catch(() => undefined);
      return { blockedUntil: marker };
    }
    const problem = await takeOver(supabase, data.session, loginId, password);
    // This browser gets the marker too, with the account's next profile.
    if (!problem && own) setMarker(later(marker, own));
    return problem;
  } finally {
    forget();
  }
}

// The browser's own client logs in, and gets this session as the answer.
async function takeOver(supabase: Client, session: Session, loginId: string, password: string) {
  handOver(session);
  try {
    return await signInWithPasswordAgain(supabase, loginId, password, undefined);
  } finally {
    handOver(null);
  }
}

// It sends the same headers as the browser's own client. Its storage is this
// list, under another name, so that no other client or tab hears of it.
function clientWithoutMemory() {
  let kept: { name: string; value: string }[] = [];
  const client = createBrowserClient<Database>(supabaseUrl!, supabaseKey!, {
    isSingleton: false,
    cookieOptions: { name: "icepik-log-in" },
    cookies: {
      getAll: () => kept,
      setAll: (cookies) => {
        const names = new Set(cookies.map(({ name }) => name));
        kept = [...kept.filter(({ name }) => !names.has(name)), ...cookies.filter(({ value }) => value)];
      },
    },
  });
  return {
    client,
    // It never renews the session: that is the browser's own client's from now on.
    forget: () => {
      kept = [];
      void client.auth.stopAutoRefresh();
    },
  };
}
