import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { projectFor } from "./config";
import { sessionFetch } from "./renewals";

// The longest a page waits for Supabase Auth. A renewal takes a fraction of a
// second; during an outage the client would go on trying for half a minute,
// and without a time limit wait even longer for a service that never answers.
const PAGE_WAITS_MS = 4000;

// For page views: gives up after the first try that fails, or once the time
// is up. The page then goes out with the session as it was, and the browser's
// own client renews it later.
//
// After that no request leaves the server any more: a renewal that succeeds
// then would replace the session, and no cookie would tell the phone. To the
// client it looks like a lost connection, the one kind of error after which
// it never deletes a session.
function patience() {
  const connection = new AbortController();
  let over = false;
  let giveUp = () => {};
  const givenUp = new Promise<void>((resolve) => {
    giveUp = () => {
      over = true;
      resolve();
    };
  });
  return {
    async fetch(input: RequestInfo | URL, init?: RequestInit) {
      if (over) throw new TypeError("The page has gone out");
      try {
        const response = await sessionFetch(input, { ...init, signal: connection.signal });
        if (response.status >= 500) giveUp();
        return response;
      } catch (error) {
        giveUp();
        throw error;
      }
    },
    async until(done: Promise<unknown>) {
      const timer = setTimeout(() => {
        giveUp();
        connection.abort();
      }, PAGE_WAITS_MS);
      await Promise.race([done, givenUp]);
      clearTimeout(timer);
    },
  };
}

// Refreshes the signed-in user's session before the page renders, so server
// actions see valid auth cookies. The anonymous session is the user's account,
// so keeping its cookie fresh keeps their account. On /demo it's the demo
// project's session.
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });

  const demo = request.nextUrl.pathname === "/demo" || request.nextUrl.pathname.startsWith("/demo/");
  const { url, key, configured, cookieName } = projectFor(demo);
  if (!configured) return response;

  // A server action needs the session: it waits as long as it takes.
  const limit = request.method === "GET" ? patience() : null;
  const supabase = createServerClient(url!, key!, {
    global: { fetch: limit ? limit.fetch : sessionFetch },
    ...(cookieName ? { cookieOptions: { name: cookieName } } : {}),
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value),
        );
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options),
        );
        // Stops CDNs from caching one user's session for another.
        Object.entries(headers).forEach(([key, value]) =>
          response.headers.set(key, value),
        );
      },
    },
  });

  // Don't put code between createServerClient and getClaims: getClaims is
  // what refreshes an expired session.
  const renewed = supabase.auth.getClaims();
  await (limit ? limit.until(renewed) : renewed);

  return response;
}
