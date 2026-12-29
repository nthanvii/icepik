// The map screen's code, in two downloads of their own, so that the terms
// don't wait for them:
//   mapCode   the screen (map-app.tsx and what it imports), together with the
//             texts of this phone's language, but for the dialogs' (dialogs.tsx)
//   leaflet   the map in it (sightings-map.tsx, with Leaflet), the largest
//             file, so the screen can be prepared before it is here
// icepik-app.tsx shows the screen once both have arrived.
import { createContext } from "react";
import { loadLanguage } from "@/lib/i18n/react";
import { idle } from "@/lib/idle";
import { later } from "@/lib/later";

export const mapCode = later(async () => {
  const [{ MapApp, loadMapFilesAhead }] = await Promise.all([import("./map-app"), loadLanguage()]);
  return { screen: <MapApp />, loadMapFilesAhead };
});

export const leaflet = later(() => import("./sightings-map"));

export type LeafletCode = typeof import("./sightings-map");
// What the screen draws its map with. null until it is here.
export const LeafletContext = createContext<LeafletCode | null>(null);

// After a failure the next call asks again for what is missing.
export function loadMap() {
  return Promise.all([mapCode.load(), leaflet.load()]);
}

// While the person reads the terms (approved by the owner): this code, then
// what the map itself downloads, so that the map is there soon after "I
// agree". Files of ICEPik's own site only: no sign-in, no sightings, no map
// tiles, no CAPTCHA and no location before that. Returns a function that
// stops it.
export function loadAhead() {
  const stop = new AbortController();
  idle()
    .then(() => (stop.signal.aborted ? null : loadMap()))
    .then((code) => code?.[0].loadMapFilesAhead(stop.signal))
    // Offline: asked for again after "I agree".
    .catch(() => {});
  return () => stop.abort();
}
