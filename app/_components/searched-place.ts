import { distanceMeters } from "@/lib/geo";
import type { Point } from "./sightings-map";

// What /api/search returns for each place (OpenStreetMap's own fields).
export type SearchResult = {
  display_name: string;
  lat: string;
  lon: string;
  category?: string | null;
  type?: string | null;
  addresstype?: string | null;
  place_rank?: number | null;
  // [south, north, west, east]
  boundingbox?: string[] | null;
};

// The searched place on the map. `large`: a city, a region or a big park,
// too big to put a pin at its center.
export type SearchedPlace = Point & { label: string; large: boolean };

// Kinds of place that are areas, not spots: settlements and regions.
const AREA_TYPES = new Set([
  "administrative",
  "archipelago",
  "borough",
  "city",
  "city_district",
  "country",
  "county",
  "district",
  "hamlet",
  "island",
  "islet",
  "locality",
  "municipality",
  "neighbourhood",
  "province",
  "quarter",
  "region",
  "state",
  "suburb",
  "town",
  "village",
]);
// Longer than this on a side, a search result is an area (a big park, an
// airport). Addresses, streets and buildings are far smaller; OpenStreetMap
// can give a station or a campus about 1–2 km.
const LARGE_AREA_M = 2000;

// Judged from OpenStreetMap's type for the place and its bounding box.
export function isLargeArea(item: SearchResult) {
  if (typeof item.place_rank === "number" && item.place_rank <= 16) return true;
  if (
    (item.category === "place" || item.category === "boundary") &&
    (AREA_TYPES.has(item.type ?? "") || AREA_TYPES.has(item.addresstype ?? ""))
  )
    return true;
  const box = item.boundingbox?.map(Number);
  if (!box || box.length !== 4 || !box.every(Number.isFinite)) return false;
  const [south, north, west, east] = box;
  const middle = (south + north) / 2;
  const tall = distanceMeters(south, west, north, west);
  const wide = distanceMeters(middle, west, middle, east);
  return Math.max(tall, wide) > LARGE_AREA_M;
}
