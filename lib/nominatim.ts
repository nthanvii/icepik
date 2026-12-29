import "server-only";

const BASE = "https://nominatim.openstreetmap.org";
// Nominatim's usage policy asks for a User-Agent that identifies the app.
const HEADERS = {
  "User-Agent": "ICEPik/1.0 (community safety map)",
  Accept: "application/json",
};
// A slow answer is still worth waiting for, but one that never comes would
// keep the person waiting until the host stops the request.
const TIME_LIMIT_MS = 10_000;

// Asks OpenStreetMap's address service, which sees this server's IP address,
// not the visitor's. Throws when there is no good answer in time. Never log
// the parameters: they hold what someone searched for, or a spot.
export async function askNominatim<T>(path: "search" | "reverse", parameters: Record<string, string>): Promise<T> {
  const response = await fetch(`${BASE}/${path}?${new URLSearchParams(parameters)}`, {
    headers: HEADERS,
    cache: "no-store",
    signal: AbortSignal.timeout(TIME_LIMIT_MS),
  });
  if (!response.ok) throw new Error(`Nominatim responded with ${response.status}`);
  return response.json();
}
