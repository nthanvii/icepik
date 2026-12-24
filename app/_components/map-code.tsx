// The map screen's code (map-app.tsx and what it imports, Leaflet among it):
// a download of its own, so that the terms don't wait for it, together with
// all the texts of this phone's language. icepik-app.tsx shows the screen once
// both have arrived.
import { loadLanguage } from "@/lib/i18n/react";
import { idle } from "@/lib/idle";
import { later } from "@/lib/later";

export const mapCode = later(async () => {
  const [{ MapApp, loadMapFilesAhead }] = await Promise.all([import("./map-app"), loadLanguage()]);
  return { screen: <MapApp />, loadMapFilesAhead };
});

// While the person reads the terms (approved by the owner): this code, then
// what the map itself downloads, so that the map is there soon after "I
// agree". Files of ICEPik's own site only: no sign-in, no sightings, no map
// tiles, no CAPTCHA and no location before that. Returns a function that
// stops it.
export function loadAhead() {
  const stop = new AbortController();
  idle()
    .then(() => (stop.signal.aborted ? null : mapCode.load()))
    .then((code) => code?.loadMapFilesAhead(stop.signal))
    // Offline: asked for again after "I agree".
    .catch(() => {});
  return () => stop.abort();
}
