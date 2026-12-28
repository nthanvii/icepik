"use client";

import { createContext, use } from "react";

// true inside the demo at /demo: a separate database with sample sightings,
// where anyone can confirm or dispute from anywhere and one confirmation is
// enough to verify a sighting (database/icepik_demo_changes.sql).
export const DemoContext = createContext(false);

export function useDemo() {
  return use(DemoContext);
}

// Where the demo opens: around its sample sightings near Philadelphia City
// Hall (public.reset_demo() in database/icepik_demo_changes.sql), as
// [[south, west], [north, east]]. It stays there when the presenter shares
// their location, wherever they are.
export const DEMO_AREA: [[number, number], [number, number]] = [
  [39.94, -75.176],
  [39.97, -75.154],
];

// Whether this server can store and show photos, as the page said when it was
// opened (lib/photo-server.ts).
export const PhotoServerContext = createContext(false);
