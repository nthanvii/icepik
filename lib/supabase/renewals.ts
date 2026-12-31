// What Supabase answers when a session is really over: logged out, expired,
// its account deleted or blocked, or a token that isn't valid any more
// (supabase.com/docs/guides/auth/debugging/error-codes).
const OVER = new Set([
  "refresh_token_not_found",
  "refresh_token_already_used",
  "session_not_found",
  "session_expired",
  "user_not_found",
  "user_banned",
  // "Not Issued By This Server"
  "validation_failed",
]);

// An anonymous sign-up on its way (account-starter.tsx).
let signUp: AbortController | null = null;
// Whether the last renewal was refused because the session is over: the
// person didn't log out here, or in another tab.
let refused = false;
export const endedElsewhere = () => refused;

// The answer to the next password log-in, when it is here already
// (lib/log-in.ts).
let answer: unknown = null;
export const handOver = (session: unknown) => {
  answer = session;
};

// The fetch that every client uses for an account's session. The client
// deletes the session after nearly every refusal of its renewal, so it only
// hears of the ones above. Any other says nothing about the session (too many
// requests, or a page from something between here and Supabase) and looks like
// a lost connection: the client keeps the session and tries again. Every other
// request gets its answer as it is.
export async function sessionFetch(input: RequestInfo | URL, init?: RequestInit) {
  const address = String(input);
  if (address.includes("/auth/v1/signup")) {
    signUp = new AbortController();
    return fetch(input, { ...init, signal: signUp.signal });
  }
  const loggingIn = address.includes("/auth/v1/token?grant_type=password");
  const here = loggingIn ? answer : null;
  if (here) answer = null;
  const response = here ? Response.json(here) : await fetch(input, init);
  // Logged in: a sign-up that is answered only now would take its place.
  if (response.ok && loggingIn) signUp?.abort();
  if (!address.endsWith("/auth/v1/token?grant_type=refresh_token")) return response;
  refused = false;
  if (response.ok) return response;
  const refusal = await response.clone().json().catch(() => null);
  // code is a number in the older of Supabase's two formats.
  const code = typeof refusal?.code === "string" ? refusal.code : refusal?.error_code;
  if (response.status < 500 && OVER.has(code)) {
    refused = true;
    return response;
  }
  throw new TypeError("The session wasn't renewed");
}
