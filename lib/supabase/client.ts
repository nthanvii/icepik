import { createBrowserClient } from "@supabase/ssr";
import type { Database } from "@/database.types";
import { sessionCookieName, sessionCookieOptions, supabaseKey, supabaseUrl } from "./config";
import { sessionFetch } from "./renewals";

// Supabase client for Client Components: one per page. Call only when the
// project is set up (isSupabaseConfigured). The browser only reads: posting,
// voting and deleting go through the server actions in app/actions/sightings.ts.
export function createClient() {
  return createBrowserClient<Database>(supabaseUrl!, supabaseKey!, {
    isSingleton: true,
    global: { fetch: sessionFetch },
    cookieOptions: sessionCookieOptions(location.protocol),
  });
}

export type Client = ReturnType<typeof createClient>;

// Deletes this device's session cookies directly, at once. signOut() waits for
// the server, and keeps the session when it can't renew it. A renewal still on
// its way doesn't bring the session back: auth-js drops its answer when the
// stored session is gone.
export function forgetSession() {
  // The browser client keeps the session in a cookie with this name, split
  // into ".0", ".1"… chunks when it's long. Saving an account adds others that
  // start with "<name>-" (code verifiers).
  const name = sessionCookieName();
  for (const cookie of document.cookie.split("; ")) {
    const key = cookie.split("=")[0];
    if (key === name || key.startsWith(`${name}.`) || key.startsWith(`${name}-`)) {
      document.cookie = `${key}=; Max-Age=0; path=/`;
    }
  }
}
