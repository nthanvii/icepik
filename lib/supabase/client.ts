import { createBrowserClient } from "@supabase/ssr";
import type { Database } from "@/database.types";
import { projectFor, sessionCookieName } from "./config";
import { sessionFetch } from "./renewals";

// Supabase client for Client Components. Call only when the project is
// configured (projectFor(demo).configured). The browser only reads: posting,
// voting and deleting go through the server actions in app/actions/sightings.ts.
// demo: the demo project at /demo. Its session has its own cookie.
// @supabase/ssr keeps one browser client per page and returns it whatever
// project is asked for next: ask only for the page's own.
export function createClient(demo = false) {
  const { url, key, cookieName } = projectFor(demo);
  return createBrowserClient<Database>(url!, key!, {
    isSingleton: true,
    global: { fetch: sessionFetch },
    ...(cookieName ? { cookieOptions: { name: cookieName } } : {}),
  });
}

export type Client = ReturnType<typeof createClient>;

// Deletes this device's session cookies directly, at once. signOut() waits for
// the server, and keeps the session when it can't renew it. A renewal still on
// its way doesn't bring the session back: auth-js drops its answer when the
// stored session is gone.
export function forgetSession(demo = false) {
  // The browser client keeps the session in a cookie with this name, split
  // into ".0", ".1"… chunks when it's long. Saving an account adds others that
  // start with "<name>-" (code verifiers).
  const name = sessionCookieName(demo);
  for (const cookie of document.cookie.split("; ")) {
    const key = cookie.split("=")[0];
    if (key === name || key.startsWith(`${name}.`) || key.startsWith(`${name}-`)) {
      document.cookie = `${key}=; Max-Age=0; path=/`;
    }
  }
}
