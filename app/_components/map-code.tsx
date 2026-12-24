// The map screen's code (map-app.tsx and what it imports, Leaflet and Supabase
// among them): a download of its own, so that the terms don't wait for it.
// icepik-app.tsx shows the screen once it has arrived.
import { useSyncExternalStore, type ReactElement } from "react";

// The screen, once its code is here. null: not yet. "failed": it couldn't be
// downloaded.
let mapScreen: ReactElement | "failed" | null = null;
let loading: Promise<void> | null = null;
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
    ({ MapApp }) => set(<MapApp />),
    () => {
      loading = null;
      set("failed");
    },
  );
  return loading;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useMapScreen() {
  return useSyncExternalStore(subscribe, () => mapScreen, () => null);
}
