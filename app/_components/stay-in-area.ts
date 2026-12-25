import type * as L from "leaflet";
import { idle } from "@/lib/idle";
import { still } from "@/lib/motion";
import { loadOutline } from "./map-files";
import type { Padding } from "./sightings-map";

// "In the middle of the visible map": MIDDLE of its width and height. That
// middle is sampled on a VIEW_SAMPLES grid, and coasts, borders and islands are
// found by the outline's corners.
const MIDDLE = 0.5;
const VIEW_SAMPLES = 6;

// The map stays on the places ICEPik covers (lib/service-area.ts): some
// of them must show in the middle of the visible map (not under the
// panel or a card), at any zoom, even a small island. A drag, zoom or
// jump that leaves none there glides back to the last view that had
// some. Until the outline has loaded nothing is limited, and if it
// couldn't be downloaded, the next move asks again. The visible part is
// measured once per move.
// visibleArea: the part of the map the panels and cards leave visible.
export function stayInArea(instance: L.Map, visibleArea: () => Padding) {
  let removed = false;
  let area: typeof import("@/lib/service-area") | null = null;
  const askForArea = () => {
    loadOutline().then(
      async (module) => {
        if (removed) return;
        area = module;
        // Its first use takes long: not in the middle of the first drag.
        await idle();
        if (!removed) module.inServiceArea(instance.getCenter());
      },
      () => {},
    );
  };
  instance.on("moveend", () => {
    if (!area) askForArea();
  });
  let visible: Padding | null = null;
  instance.on("movestart zoomstart", () => (visible = null));
  const enoughOfArea = () => {
    if (!area) return true;
    const size = instance.getSize();
    visible ??= visibleArea();
    let [left, top] = visible.paddingTopLeft;
    let width = size.x - left - visible.paddingBottomRight[0];
    let height = size.y - top - visible.paddingBottomRight[1];
    // A sheet over most of the map (phones): judge the whole map instead
    // of the sliver left showing.
    if (width < size.x * 0.4 || height < size.y * 0.4) {
      [left, top, width, height] = [0, 0, size.x, size.y];
    }
    // The middle of what's visible.
    left += (width * (1 - MIDDLE)) / 2;
    top += (height * (1 - MIDDLE)) / 2;
    width *= MIDDLE;
    height *= MIDDLE;
    for (let i = 0; i < VIEW_SAMPLES; i++) {
      for (let j = 0; j < VIEW_SAMPLES; j++) {
        const at = instance.containerPointToLatLng([
          left + ((i + 0.5) * width) / VIEW_SAMPLES,
          top + ((j + 0.5) * height) / VIEW_SAMPLES,
        ]);
        if (area.inServiceArea(at)) return true;
      }
    }
    const northWest = instance.containerPointToLatLng([left, top]);
    const southEast = instance.containerPointToLatLng([left + width, top + height]);
    return area.serviceAreaCornerIn({
      south: southEast.lat,
      west: northWest.lng,
      north: northWest.lat,
      east: southEast.lng,
    });
  };
  let lastGood = { center: instance.getCenter(), zoom: instance.getZoom() };
  let zooming = false;
  let glidingBack = false;
  const remember = () => {
    if (!enoughOfArea()) return false;
    lastGood = { center: instance.getCenter(), zoom: instance.getZoom() };
    return true;
  };
  instance.on("zoomstart", () => (zooming = true));
  instance.on("zoomend", () => (zooming = false));
  // Mid-zoom, Leaflet reports the new center with the old zoom: skip it.
  instance.on("move", () => {
    if (!zooming) remember();
  });
  instance.on("moveend", () => {
    if (remember()) return void (glidingBack = false);
    const here = instance.getCenter();
    const same =
      instance.getZoom() === lastGood.zoom &&
      instance.latLngToContainerPoint(here).distanceTo(instance.latLngToContainerPoint(lastGood.center)) < 2;
    // Once per move: if even the last good view isn't enough now (a panel
    // or card covers more of the map than it did), keep the view.
    if (glidingBack || same) {
      glidingBack = false;
      lastGood = { center: here, zoom: instance.getZoom() };
      return;
    }
    glidingBack = true;
    instance.setView(lastGood.center, lastGood.zoom, { animate: !still() });
  });
  return {
    // Downloads the outline.
    ask: askForArea,
    remove() {
      removed = true;
    },
  };
}
