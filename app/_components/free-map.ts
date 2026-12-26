// The part of the map that nothing floats over.
import { CARD, cardBox } from "@/lib/card-motion";
import { readLayout } from "@/lib/layout";
import type { Bounds, Padding, Point } from "./sightings-map";

// Before a pin goes near a spot, the map shows it at least this close, so the
// check reads the same map data the map is showing.
export const DETAIL_ZOOM = 16;

type Edge = "top" | "right" | "bottom" | "left";

// Everything that can float over the map on phones and tablets. globals.css
// gives each one a --map-edge: the side of the map it takes up there.
const MAP_COVERS =
  ".rail, .search, .map-shell > .detail-card, .map-controls, .report-button, .pick-banner, .leaflet-control-attribution";

// Phones and tablets: a point is shown in the part of the map that nothing
// floats over. Pins are drawn above their point, so this leaves room for
// one: 88px above the point and 32px on either side.
function compactPadding(): Padding {
  const map = document.querySelector(".map")?.getBoundingClientRect();
  if (!map) return { paddingTopLeft: [32, 96 + 88], paddingBottomRight: [32, 96] };

  const taken: Record<Edge, number> = { top: 0, right: 0, bottom: 0, left: 0 };
  for (const element of document.querySelectorAll<HTMLElement>(MAP_COVERS)) {
    const style = getComputedStyle(element);
    const edge = style.getPropertyValue("--map-edge").trim() as Edge;
    if (!(edge in taken) || style.visibility === "hidden") continue;
    // The card may still be growing out of its pin: what counts is its place.
    const box = element.matches(CARD) ? cardBox(element) : element.getBoundingClientRect();
    const overMap =
      box.width > 0 &&
      box.height > 0 &&
      box.left < map.right &&
      box.right > map.left &&
      box.top < map.bottom &&
      box.bottom > map.top;
    if (!overMap) continue;
    const depth = {
      top: box.bottom - map.top,
      right: map.right - box.left,
      bottom: map.bottom - box.top,
      left: box.right - map.left,
    }[edge];
    taken[edge] = Math.max(taken[edge], depth);
  }

  let left = taken.left + 32;
  let right = taken.right + 32;
  let top = taken.top + 88;
  let bottom = taken.bottom + 8;
  // A window too small to leave any room: Leaflet can't fit a point into
  // nothing, so let it use the whole map.
  if (map.width - left - right < 64) left = right = 16;
  if (map.height - top - bottom < 64) top = bottom = 16;
  return { paddingTopLeft: [left, top], paddingBottomRight: [right, bottom] };
}

// Keep the floating panel and the detail card from covering a point the map
// is asked to show.
export function mapPadding(): Padding {
  if (readLayout() !== "desktop") return compactPadding();

  const shell = document.querySelector(".map-shell")?.getBoundingClientRect();
  const panel = document.querySelector(".panel-cards");
  const card = document.querySelector<HTMLElement>(CARD);
  const detail = card ? cardBox(card) : null;
  if (!shell) return { paddingTopLeft: [48, 96], paddingBottomRight: [48, 48] };

  // The list's right edge: its cards plus 0.75rem, as before its scroll
  // area grew to hold their shadow (globals.css). The margin pulls that
  // area back to the cards' edge.
  const style = panel ? getComputedStyle(panel) : null;
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
  const left =
    panel && style && style.visibility !== "hidden"
      ? panel.getBoundingClientRect().right + parseFloat(style.marginRight) + 0.75 * rem - shell.left
      : 0;
  const right = detail ? shell.right - detail.left : 0;
  return { paddingTopLeft: [left + 48, 96], paddingBottomRight: [right + 48, 48] };
}

export function inBounds(point: Point, bounds: Bounds) {
  return (
    point.lat >= bounds.south &&
    point.lat <= bounds.north &&
    point.lng >= bounds.west &&
    point.lng <= bounds.east
  );
}
