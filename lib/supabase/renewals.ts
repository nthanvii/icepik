// The fetch that every client uses for an account's session. "Too many
// requests" says nothing about the session itself, so when a renewal gets
// that answer the client sees a lost connection: it keeps the session and
// tries again. Every other request gets its answer as it is.
export async function sessionFetch(input: RequestInfo | URL, init?: RequestInit) {
  const response = await fetch(input, init);
  if (response.status === 429 && String(input).endsWith("/auth/v1/token?grant_type=refresh_token")) {
    throw new TypeError("Too many requests");
  }
  return response;
}
