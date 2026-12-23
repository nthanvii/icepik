import { formatList } from "@/lib/i18n/format";
import { t, tp } from "@/lib/i18n/core";
import { sightingTitle, statusOf, type Sighting, type Status } from "@/lib/sightings";

// Text that goes into marker markup as an attribute value.
const attr = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const PIN_SHAPE = "M32 95C26 79 7 59 6 36a26 26 0 0 1 52 0c-1 23-20 43-26 59Z";

const PIN_COLOR: Record<Status, string> = {
  verified: "#ff1d25",
  unverified: "#ffc800",
  disputed: "#6b6f78",
};

const GLYPH: Record<Status, (color: string) => string> = {
  verified: (color) =>
    `<circle cx="32" cy="35" r="15" fill="${color}"/>
     <path d="M24.5 35.5l5.5 5.5 10-11" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`,
  // A dark "!", like a warning sign: white on yellow is too faint.
  unverified: (color) =>
    `<path d="M32 17 50 48H14Z" fill="${color}" stroke="${color}" stroke-width="5" stroke-linejoin="round"/>
     <rect x="29.5" y="26" width="5" height="13" rx="2.5" fill="#1d1f26"/>
     <circle cx="32" cy="43.5" r="2.7" fill="#1d1f26"/>`,
  // Disputed pins look clearly different: grey, dashed and marked "?".
  disputed: (color) =>
    `<path d="M25.5 29a6.5 6.5 0 1 1 9.5 5.8c-2 1-3 2.4-3 4.4v1.3" fill="none" stroke="${color}" stroke-width="5" stroke-linecap="round"/>
     <circle cx="32" cy="48" r="3" fill="${color}"/>`,
};

export function pinMarkup(sighting: Sighting, selected = false) {
  const status = statusOf(sighting);
  const color = PIN_COLOR[status];
  const dash = status === "disputed" ? ` stroke-dasharray="9 7"` : "";
  // Yellow is almost as light as the map, so unverified pins get a dark amber
  // rim outside the yellow outline to keep their shape visible.
  const rim =
    status === "unverified"
      ? `<path d="${PIN_SHAPE}" fill="none" stroke="#8a6a00" stroke-width="11" stroke-linejoin="round"/>`
      : "";
  // The selected pin gets a white gap, then a dark ring, around its outer
  // edge: easy to spot on the light map, and it doesn't rely on colour.
  // Widths follow the pin's outermost stroke so every status looks the same.
  const outer = status === "unverified" ? 11 : 6;
  const ring = selected
    ? `<path class="pin-ring-outer" d="${PIN_SHAPE}" fill="none" stroke="#1d1f26" stroke-width="${outer + 13}" stroke-linejoin="round"/>
    <path class="pin-ring-gap" d="${PIN_SHAPE}" fill="none" stroke="#fff" stroke-width="${outer + 5}" stroke-linejoin="round"/>`
    : "";

  return `<svg class="pin pin-${status}" viewBox="0 0 64 100" overflow="visible" aria-hidden="true">
    ${ring}
    ${rim}
    <path d="${PIN_SHAPE}" fill="#fff" stroke="${color}" stroke-width="6" stroke-linejoin="round"${dash}/>
    ${GLYPH[status](color)}
  </svg>`;
}

// The spot being chosen for a new sighting.
export const DRAFT_PIN_MARKUP = `<svg class="pin pin-draft" viewBox="0 0 64 100" aria-hidden="true">
  <path d="${PIN_SHAPE}" fill="#4f93c8" stroke="#fff" stroke-width="6" stroke-linejoin="round"/>
  <path d="M32 24v22M21 35h22" stroke="#fff" stroke-width="6" stroke-linecap="round"/>
</svg>`;

// Where the person is: a round blue dot with a white ring, the usual "you are
// here" mark. Round, so it can't pass for a pin, and a stronger blue than the
// new-report pin.
export const myLocationMarkup = () =>
  `<span class="my-location" role="img" aria-label="${attr(t("map.yourLocation"))}"></span>`;

export type SavedPlaceKind = "home" | "work" | "custom";

// The saved-place icons of the side panel and Settings (icons.tsx), filled, so
// they read at this size. Their gaps show the marker behind them.
const GAP = `stroke="var(--pin-dark)" stroke-linecap="round"`;
const SAVED_PLACE_GLYPH: Record<SavedPlaceKind, string> = {
  home: `<path d="M10.46 3.19a2.4 2.4 0 0 1 3.08 0l6.87 5.75a2.2 2.2 0 0 1 .79 1.69V17.2a4 4 0 0 1-4 4H6.8a4 4 0 0 1-4-4v-6.57a2.2 2.2 0 0 1 .79-1.69Z" fill="currentColor"/>
    <path d="M12 14v3.75" ${GAP} stroke-width="3"/>`,
  work: `<path d="M8.25 6V5.5a2.25 2.25 0 0 1 2.25-2.25h3a2.25 2.25 0 0 1 2.25 2.25V6" fill="none" stroke="currentColor" stroke-width="2.25"/>
    <path d="M6.3 6.5h11.4a4.3 4.3 0 0 1 4.3 4.3v6.4a4.3 4.3 0 0 1-4.3 4.3H6.3A4.3 4.3 0 0 1 2 17.2v-6.4a4.3 4.3 0 0 1 4.3-4.3Z" fill="currentColor"/>
    <path d="M6.5 13h11" ${GAP} stroke-width="2.25"/>`,
  custom: `<path d="M10.49 5.07A1.7 1.7 0 0 1 13.51 5.07L14.99 7.97A0.8 0.8 0 0 0 15.58 8.4L18.78 8.9A1.7 1.7 0 0 1 19.72 11.78L17.42 14.08A0.8 0.8 0 0 0 17.2 14.77L17.71 17.98A1.7 1.7 0 0 1 15.26 19.76L12.36 18.29A0.8 0.8 0 0 0 11.64 18.29L8.74 19.76A1.7 1.7 0 0 1 6.29 17.98L6.8 14.77A0.8 0.8 0 0 0 6.58 14.08L4.28 11.78A1.7 1.7 0 0 1 5.22 8.9L8.42 8.4A0.8 0.8 0 0 0 9.01 7.97Z" fill="currentColor"/>`,
};

// A place saved on this device: a dark diamond with a white edge and glyph.
// Not a teardrop, a circle, a pill or a square, so it can't pass for a
// sighting, a cluster, the blue dot, a searched place or a map button. Names are typed by
// the person, so they only ever go in as text.
export function savedPlaceElement(kind: SavedPlaceKind, label: string, pending = false) {
  const element = document.createElement("span");
  element.className = `saved-place saved-place-${kind}${pending ? " saved-place-new" : ""}`;
  element.setAttribute("role", "img");
  element.setAttribute("aria-label", t("place.savedMarker", { label }));
  element.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${SAVED_PLACE_GLYPH[kind]}</svg>`;
  return element;
}

// The same magnifier as the search button, drawn a little bolder for its size.
const MAGNIFIER = `<svg viewBox="0 0 24 24" aria-hidden="true">
  <circle cx="10.5" cy="10.5" r="7" fill="none" stroke="currentColor" stroke-width="3"/>
  <path d="m16.5 16.5 4.25 4.25" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>
</svg>`;

// The first part of an OpenStreetMap name, plus the street when that first
// part is only a house number: "1500, Market Street, …" -> "1500 Market Street".
export function shortPlaceName(label: string) {
  const [first = "", second = ""] = label.split(",").map((part) => part.trim());
  return /^\d+[a-z]?$/i.test(first) && second ? `${first} ${second}` : first;
}

// The label that marks a searched place on the map. Place names come from
// OpenStreetMap, which anyone can edit, so they only ever go in as text.
export function searchedPlaceElement(label: string) {
  const element = document.createElement("span");
  element.className = "searched-label";
  // Screen readers get the full name; the label shows a short one.
  element.setAttribute("role", "img");
  element.setAttribute("aria-label", t("place.searchedAria", { label }));
  element.innerHTML = MAGNIFIER;

  const name = document.createElement("span");
  name.className = "searched-name";
  name.setAttribute("aria-hidden", "true");
  name.textContent = t("place.searched", { name: shortPlaceName(label) });
  element.append(name);
  return element;
}

const SEVERITY: Status[] = ["verified", "unverified", "disputed"];

export function clusterMarkup(members: Sighting[]) {
  const statuses = new Set(members.map(statusOf));
  const strongest = SEVERITY.find((status) => statuses.has(status)) ?? "unverified";
  // Hidden from screen readers, so they announce the marker's title instead
  // of just the number.
  return `<span class="cluster cluster-${strongest}" aria-hidden="true">${members.length}</span>`;
}

// Marker titles are what screen readers announce (the SVGs are hidden from
// them), so they include the status, not just the place.
export function pinTitle(sighting: Sighting) {
  return t(`pin.title.${statusOf(sighting)}`, { title: sightingTitle(sighting) });
}

export function clusterTitle(members: Sighting[]) {
  const counts = SEVERITY.map((status) => ({
    status,
    count: members.filter((s) => statusOf(s) === status).length,
  }))
    .filter(({ count }) => count > 0)
    .map(({ status, count }) => tp(`cluster.status.${status}`, count));
  return tp("cluster.title", members.length, { parts: formatList(counts, "unit") });
}

export type Cluster = { members: Sighting[]; lat: number; lng: number };

// Groups pins that would overlap on screen. Rounding puts nearby reports on
// exactly the same coordinates, so without this they'd hide each other.
export function clusterSightings(
  sightings: Sighting[],
  toPixels: (lat: number, lng: number) => { x: number; y: number },
  radius = 40,
): Cluster[] {
  const clusters: (Cluster & { x: number; y: number })[] = [];

  for (const sighting of sightings) {
    const { x, y } = toPixels(sighting.lat, sighting.lng);
    const near = clusters.find((c) => Math.hypot(c.x - x, c.y - y) < radius);
    if (near) near.members.push(sighting);
    else clusters.push({ members: [sighting], lat: sighting.lat, lng: sighting.lng, x, y });
  }

  return clusters;
}

// True when every pin in the group sits on the same spot, so zooming in
// can't separate them.
export function sameSpot(members: Sighting[]) {
  return members.every((s) => s.lat === members[0].lat && s.lng === members[0].lng);
}
