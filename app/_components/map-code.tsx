// The map screen's code (map-app.tsx and what it imports, Leaflet and Supabase
// among them): a download of its own, so that the terms don't wait for it.
// icepik-app.tsx shows the screen once it has arrived.
import { useSyncExternalStore, type ReactElement } from "react";
import { idle } from "@/lib/idle";

// The screen, once its code is here. null: not yet. "failed": it couldn't be
// downloaded.
let mapScreen: ReactElement | "failed" | null = null;
let loading: Promise<void> | null = null;
let loadMapFilesAhead: typeof import("./map-app").loadMapFilesAhead | null = null;
const listeners = new Set<() => void>();

function set(value: typeof mapScreen) {
  mapScreen = value;
  listeners.forEach((listener) => listener());
}

// Starts the download, unless it has started already. After one that failed,
// it asks again.
export function loadMapApp(): Promise<void> {
  if (mapScreen === "failed") set(null);
  loading ??= import("./map-app").then(
    (module) => {
      loadMapFilesAhead = module.loadMapFilesAhead;
      set(<module.MapApp />);
    },
    () => {
      loading = null;
      set("failed");
    },
  );
  return loading;
}

// While the person reads the terms (approved by the owner): this code, then
// what the map itself downloads, so that the map is there soon after "I
// agree". Files of ICEPik's own site only: no sign-in, no sightings, no map
// tiles, no CAPTCHA and no location before that. Returns a function that
// stops it.
export function loadAhead() {
  const stop = new AbortController();
  void (async () => {
    await idle();
    if (stop.signal.aborted) return;
    await loadMapApp();
    await loadMapFilesAhead?.(stop.signal);
  })();
  return () => stop.abort();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useMapScreen() {
  return useSyncExternalStore(subscribe, () => mapScreen, () => null);
}
