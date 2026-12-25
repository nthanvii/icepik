"use client";

import * as L from "leaflet";
import type { Map as VectorMap } from "maplibre-gl";
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { t } from "@/lib/i18n/core";
import { useT } from "@/lib/i18n/react";
import { idle } from "@/lib/idle";
import { readLayout } from "@/lib/layout";
import { type Sighting } from "@/lib/sightings";
import { currentTheme, onThemeChange } from "@/lib/theme";
import type { MyPosition } from "@/lib/use-my-position";
import { hasWebGL2 } from "@/lib/webgl";
import { loadDialogs } from "./dialogs";
import { loadOutline, loadVectorMap } from "./map-files";
import {
  DRAFT_PIN_MARKUP,
  myLocationMarkup,
  sameSpot,
  savedPlaceElement,
  searchedPlaceElement,
  type SavedPlaceKind,
} from "./map-pins";
import { createPinLayer } from "./pin-layer";

// CARTO's free basemap key (https://carto.com/basemaps/apikey). Without it,
// every tile reads "API KEY REQUIRED".
const CARTO_KEY = (process.env.NEXT_PUBLIC_CARTO_KEY ?? "").trim();

// CARTO serves map images up to zoom 18 and refuses deeper ones, which
// would leave the map blank. They're the fallback for browsers without WebGL.
const RASTER_MAX_ZOOM = 18;
// Where those images come from. {variant} is the style: light_all is
// Positron, dark_nolabels and dark_only_labels are Dark Matter without and
// with only its names.
const RASTER_TILES = "https://{s}.basemaps.cartocdn.com/{variant}/{z}/{x}/{y}{r}.png?key={apikey}";
// The credit both maps show, as OpenStreetMap and CARTO ask for it.
const MAP_CREDIT =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>';
// The map opens on the contiguous United States, zoomed out to fit it (once
// the person shares their location, it flies to their city), and can zoom out
// as far as MIN_ZOOM.
const LOWER_48: [[number, number], [number, number]] = [
  [24.4, -124.8],
  [49.4, -66.9],
];
const MIN_ZOOM = 3;
// The pins come first: the map behind them, a much larger download, starts
// once they are drawn, or after this long if they are still on their way.
const PINS_FIRST_MS = 3000;
// The map stays on the places ICEPik covers: some of them must show in the
// middle of the visible map (MIDDLE of its width and height). That middle is
// sampled on a VIEW_SAMPLES grid, and coasts, borders and islands are found
// by the outline's corners.
const MIDDLE = 0.5;
const VIEW_SAMPLES = 6;
const NO_PADDING: Padding = { paddingTopLeft: [0, 0], paddingBottomRight: [0, 0] };
// With WebGL, MapLibre draws the map from CARTO's vector tiles instead. They
// stop at zoom 15, but MapLibre redraws them sharply when zoomed in further.
const VECTOR_MAX_ZOOM = 20;
// CARTO's Positron and Dark Matter styles for MapLibre. These URLs, and the
// tiles, fonts and icons the styles load, carry no key.
const VECTOR_STYLES = {
  light: "https://basemaps.cartocdn.com/gl/positron-gl-style/style.json",
  dark: "https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json",
};

export type Point = { lat: number; lng: number };
// A place saved on this device, as drawn on the map. "pending" is one being
// named, not saved yet.
export type MapPlace = Point & { key: string; kind: SavedPlaceKind; label: string; pending?: boolean };
export type Bounds = { south: number; west: number; north: number; east: number };
export type Padding = {
  paddingTopLeft: [number, number];
  paddingBottomRight: [number, number];
};

// Where the map is looking, to put it back later (Cancel on a report).
export type MapView = { lat: number; lng: number; zoom: number; moved: boolean };

export type MapApi = {
  showPoint(point: Point, padding: Padding): void;
  showPoints(points: Point[], padding: Padding): void;
  // Center the free part of the map (inside the padding) on a point, zoomed
  // in to at least minZoom. Resolves once the map has stopped.
  centerOn(point: Point, padding: Padding, minZoom?: number): Promise<void>;
  // Show a point in detail before a pin goes near it: zoomed in to at least
  // minZoom with the point in view. Resolves once the map has stopped.
  focusSpot(point: Point, padding: Padding, minZoom: number): Promise<void>;
  view(): MapView | null;
  // Back to a saved view at once, without counting as a move.
  restoreView(view: MapView): void;
  center(): Point | null;
  // Where the head of a point's pin is in the window now, also while the map
  // moves. null when it's outside the map.
  pinInWindow(point: Point): { x: number; y: number } | null;
  // Whether the map has moved since it loaded, other than by centerOn: the
  // person dragged or zoomed it, or the app showed them something.
  moved(): boolean;
  zoomIn(): void;
  zoomOut(): void;
};

type Props = {
  ref: Ref<MapApi>;
  sightings: Sighting[];
  // The sightings are here, or couldn't be loaded.
  settled: boolean;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onSelectGroup: (ids: string[]) => void;
  placing: boolean;
  draft: Point | null;
  onPlace: (point: Point) => void;
  // A tap on the map itself, not on a pin, while no spot is being chosen.
  onTap?: () => void;
  // The person starts moving the map (a drag or a pinch), and it has stopped.
  onRoam?: (moving: boolean) => void;
  searchResult: (Point & { label: string }) | null;
  myPosition: MyPosition | null;
  // A label over the blue dot, which pops when it's set: "This is your
  // location", in the setup. null: no label.
  myPositionLabel?: string | null;
  savedPlaces: MapPlace[];
  onViewChange: (bounds: Bounds) => void;
  // Called with the URL template ({z}/{x}/{y}) of the vector tiles the map
  // draws from, once a style has loaded. Never called on the raster map.
  onVectorTiles?: (template: string) => void;
  // The part of the map the panels and cards leave visible, as padding.
  visibleArea?: () => Padding;
  // Where the map opens, as [[south, west], [north, east]]. The lower 48
  // states when not given.
  openOn?: [[number, number], [number, number]];
  // Nobody can see the map now: it leaves the Tab order.
  covered?: boolean;
  // Its name for screen readers.
  label: string;
  // The id of the words that describe the map to screen readers.
  describedBy?: string;
};

// For the moves the map makes by itself: with reduced motion it jumps.
const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// The middle of the map that puts this point, in pixels at this zoom, in the
// middle of what the panels leave free.
function middleFor(map: L.Map, at: L.Point, free: Padding, zoom: number) {
  const [left, top] = free.paddingTopLeft;
  const [right, bottom] = free.paddingBottomRight;
  return map.unproject(at.subtract([(left - right) / 2, (top - bottom) / 2]), zoom);
}

// Does this once the page has been in view for so long in one go: a page in
// the background draws nothing, so nothing can be late there. Returns what
// calls it off.
function afterInView(ms: number, run: () => void) {
  let timer: number | undefined;
  const start = () => {
    window.clearTimeout(timer);
    if (!document.hidden) timer = window.setTimeout(done, ms);
  };
  const stop = () => {
    window.clearTimeout(timer);
    document.removeEventListener("visibilitychange", start);
  };
  function done() {
    stop();
    run();
  }
  document.addEventListener("visibilitychange", start);
  start();
  return stop;
}

export function SightingsMap({
  ref,
  sightings,
  settled,
  selectedId,
  onSelect,
  onSelectGroup,
  placing,
  draft,
  onPlace,
  onTap,
  onRoam,
  searchResult,
  myPosition,
  myPositionLabel = null,
  savedPlaces,
  onViewChange,
  onVectorTiles,
  visibleArea,
  openOn,
  covered,
  label,
  describedBy,
}: Props) {
  const node = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const pins = useRef<ReturnType<typeof createPinLayer> | null>(null);
  const draftMarker = useRef<L.Marker | null>(null);
  const searchMarker = useRef<L.Marker | null>(null);
  const meMarker = useRef<L.Marker | null>(null);
  const meAccuracy = useRef<L.Circle | null>(null);
  const meLabel = useRef<L.Marker | null>(null);
  const placeMarkers = useRef<L.LayerGroup | null>(null);
  const moved = useRef(false);
  // Starts the map behind the pins. Asked again, it does nothing.
  const drawMap = useRef<(() => void) | null>(null);
  // The MapLibre map drawing the vector map, while it does.
  const vectorMap = useRef<VectorMap | null>(null);
  // Set while centerOn moves the map, so that move doesn't count as moved.
  const centering = useRef(false);
  // Where the last zoom ended. null: still where the map opened.
  const [zoom, setZoom] = useState<number | null>(null);

  // Leaflet handlers are attached once; they call the latest props.
  // Marker texts are made when a marker is drawn: redraw them when the language changes.
  const { language } = useT();
  const centred = useRef<unknown>(null);
  const latest = useRef({ onSelect, onSelectGroup, onPlace, onTap, onRoam, placing, onViewChange, visibleArea, openOn });
  useEffect(() => {
    latest.current = { onSelect, onSelectGroup, onPlace, onTap, onRoam, placing, onViewChange, visibleArea, openOn };
  });

  useImperativeHandle(
    ref,
    () => ({
      showPoint(point, padding) {
        map.current?.panInside([point.lat, point.lng], { ...padding, animate: !still() });
      },
      pinInWindow(point) {
        const box = map.current?.getContainer().getBoundingClientRect();
        if (!map.current || !box?.width) return null;
        const { x, y } = map.current.latLngToContainerPoint([point.lat, point.lng]);
        // The head is drawn above the point (map-pins.ts).
        const head = y - 28;
        return x >= 0 && head >= 0 && x <= box.width && head <= box.height ? { x: box.left + x, y: box.top + head } : null;
      },
      showPoints(points, padding) {
        if (!map.current || !points.length) return;
        map.current.fitBounds(
          L.latLngBounds(points.map((p) => [p.lat, p.lng] as [number, number])),
          { ...padding, maxZoom: 16, ...(still() && { animate: false }) },
        );
      },
      centerOn(point, padding, minZoom = 0) {
        const instance = map.current;
        if (!instance) return Promise.resolve();
        const zoom = Math.max(instance.getZoom(), minZoom);
        const middle = middleFor(instance, instance.project([point.lat, point.lng], zoom), padding, zoom);
        const stopped = new Promise<void>((resolve) => {
          // A move that changes nothing may not fire moveend: don't wait forever.
          const timer = window.setTimeout(done, 2500);
          function done() {
            window.clearTimeout(timer);
            instance?.off("moveend", done);
            resolve();
          }
          instance.on("moveend", done);
        });
        centering.current = true;
        // From far out (the whole country down to a city), fly there.
        if (still()) instance.setView(middle, zoom, { animate: false });
        else if (zoom - instance.getZoom() > 2) instance.flyTo(middle, zoom, { duration: 1.5 });
        else instance.setView(middle, zoom, { animate: true });
        centering.current = false;
        return stopped;
      },
      focusSpot(point, padding, minZoom) {
        const instance = map.current;
        if (!instance) return Promise.resolve();
        const inView = instance.getBounds().contains([point.lat, point.lng]);
        const moving =
          instance.getZoom() >= minZoom && inView
            ? Promise.resolve()
            : new Promise<void>((resolve) => {
                // A move that changes nothing may not fire moveend: don't wait forever.
                const timer = window.setTimeout(done, 1500);
                function done() {
                  window.clearTimeout(timer);
                  instance?.off("moveend", done);
                  resolve();
                }
                instance.on("moveend", done);
                const zoom = Math.max(instance.getZoom(), minZoom);
                const middle = middleFor(instance, instance.project([point.lat, point.lng], zoom), padding, zoom);
                instance.setView(middle, zoom, { animate: !still() });
              });
        // Then let the vector map load what it now shows, so the pin check
        // finds those tiles in the browser's cache instead of asking CARTO for
        // them a second time (up to 4 seconds).
        return moving
          .then(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
          .then(
            () =>
              new Promise<void>((resolve) => {
                const gl = vectorMap.current;
                if (!gl || gl.areTilesLoaded()) return resolve();
                const timer = window.setTimeout(resolve, 4000);
                gl.once("idle", () => {
                  window.clearTimeout(timer);
                  resolve();
                });
              }),
          );
      },
      view() {
        const instance = map.current;
        if (!instance) return null;
        const { lat, lng } = instance.getCenter();
        return { lat, lng, zoom: instance.getZoom(), moved: moved.current };
      },
      restoreView(view) {
        const instance = map.current;
        if (!instance) return;
        const apply = () => {
          centering.current = true;
          instance.setView([view.lat, view.lng], view.zoom, { animate: false });
          centering.current = false;
          moved.current = view.moved;
        };
        apply();
        // A zoom animation already under way (Leaflet starts one a frame
        // after it's asked for) would end after this and undo it: put the
        // view back once more when it ends, if it ends soon.
        const again = () => {
          instance.off("zoomend", again);
          window.clearTimeout(timer);
          apply();
        };
        const timer = window.setTimeout(() => instance.off("zoomend", again), 700);
        instance.on("zoomend", again);
      },
      center() {
        const center = map.current?.getCenter().wrap();
        return center ? { lat: center.lat, lng: center.lng } : null;
      },
      moved() {
        return moved.current;
      },
      zoomIn() {
        map.current?.zoomIn();
      },
      zoomOut() {
        map.current?.zoomOut();
      },
    }),
    [],
  );

  const latestOnVectorTiles = useRef(onVectorTiles);
  useEffect(() => {
    latestOnVectorTiles.current = onVectorTiles;
  });

  useEffect(() => {
    let cancelled = false;
    let stopFollowingTheme = () => {};
    let stopWatchingSize = () => {};
    let stopWaitingForMap = () => {};

    if (!node.current) return;

    const instance = L.map(node.current, {
      center: L.latLngBounds(latest.current.openOn ?? LOWER_48).getCenter(),
      zoom: 4,
      minZoom: MIN_ZOOM,
      // Lower with CARTO's map images (showRasterMap).
      maxZoom: VECTOR_MAX_ZOOM,
      zoomControl: false,
    });
    // Open on the lower 48 states (or openOn), as large as fits the part of
    // the map the panels leave visible (map-app.tsx flies to the person's
    // city once they share their location, except in the demo).
    instance.fitBounds(latest.current.openOn ?? LOWER_48, { ...(latest.current.visibleArea?.() ?? NO_PADDING), animate: false });

    // The raster map: CARTO's Positron style, or its Dark Matter style when
    // the app is dark (lib/theme.ts), with their attribution visible. Both come
    // from the same tile servers with the same key. Tiles load only after
    // the policy is accepted. A pinch can briefly go past the deepest zoom
    // before it springs back: enlarge the deepest tiles then, instead of
    // asking for ones CARTO refuses.
    const showRasterMap = () => {
      instance.setMaxZoom(RASTER_MAX_ZOOM);
      const tiles = (variant: string, options?: L.TileLayerOptions) =>
        L.tileLayer(RASTER_TILES, {
          variant,
          apikey: CARTO_KEY,
          subdomains: "abcd",
          maxZoom: 20,
          maxNativeZoom: RASTER_MAX_ZOOM,
          attribution: MAP_CREDIT,
          ...options,
        } as L.TileLayerOptions);
      // Dark Matter draws street and place names dim grey on near-black, too
      // faint to read. So in dark the names come from their own tiles, in a
      // pane above the map (below every pin), where CSS lightens them.
      const labels = instance.createPane("labels");
      labels.style.zIndex = "450";
      labels.style.pointerEvents = "none";
      const styleLayers = (dark: boolean) =>
        dark
          ? [
              tiles("dark_nolabels"),
              tiles("dark_only_labels", { pane: "labels", className: "map-labels" }),
            ]
          : [tiles("light_all")];

      // Switching live keeps the style on screen under the new one until
      // the new one has loaded, so the map doesn't flash empty. A switch
      // that hasn't finished loading is dropped by the next one.
      let shown: L.TileLayer[] = [];
      let shownDark: boolean | null = null;
      let pending: L.TileLayer[] = [];
      const showTiles = () => {
        const dark = currentTheme() === "dark";
        pending.forEach((layer) => layer.remove());
        pending = [];
        if (dark === shownDark) return;
        const next = styleLayers(dark);
        next.forEach((layer) => layer.addTo(instance));
        if (shownDark === null) {
          shown = next;
          shownDark = dark;
          return;
        }
        pending = next;
        next[0].once("load", () => {
          if (pending !== next) return;
          shown.forEach((layer) => layer.remove());
          shown = next;
          shownDark = dark;
          pending = [];
        });
      };
      showTiles();
      stopFollowingTheme = onThemeChange(showTiles);
    };

    // The vector map: MapLibre draws CARTO's Positron or Dark Matter style
    // in Leaflet's tile pane, under everything else. It only draws: Leaflet
    // keeps every tap, drag and zoom, and the credit line, which reads as
    // the raster map's. Light and dark switch live with setStyle, which
    // keeps the tiles, so the map doesn't flash empty. If MapLibre can't
    // start (its download, the WebGL context or the style failed), the
    // raster map takes its place.
    const showVectorMap = async () => {
      let layer: L.MaplibreGL | null = null;
      let failed = false;
      const fallBack = () => {
        if (failed || cancelled) return;
        failed = true;
        vectorMap.current = null;
        stopWaitingForMap();
        stopFollowingTheme();
        layer?.remove();
        showRasterMap();
      };
      try {
        const { MaplibreGL, readableLabels } = await loadVectorMap();
        if (cancelled) return;
        const style = () => VECTOR_STYLES[currentTheme()];
        const created = new MaplibreGL({
          style: style(),
          // Dark Matter draws names too faint to read: make them readable.
          transformStyle: readableLabels,
          interactive: false,
          attributionControl: { customAttribution: MAP_CREDIT },
        });
        try {
          created.addTo(instance);
        } catch (error) {
          // MapLibre threw while starting: take out the half-added layer.
          created.onRemove = () => {
            created.getContainer()?.remove();
            return created;
          };
          instance.removeLayer(created);
          throw error;
        }
        layer = created;
        // A picture, like the raster map's images.
        created.getContainer().setAttribute("aria-hidden", "true");

        const glMap = created.getMaplibreMap();
        vectorMap.current = glMap;
        // A style that never arrives (a stalled connection) would leave the
        // map blank: after 12 seconds without one, show the map images.
        stopWaitingForMap = afterInView(12000, fallBack);
        // The same if the style loads but its map data can't: no vector
        // tile has arrived 15 seconds after the style.
        let tiled = false;
        glMap.once("style.load", () => {
          stopWaitingForMap();
          if (!tiled) stopWaitingForMap = afterInView(15000, fallBack);
        });
        glMap.on("sourcedata", (event) => {
          if (event.tile && !tiled) {
            tiled = true;
            stopWaitingForMap();
          }
        });
        // Once a tile has loaded, an error (one tile that didn't load, say)
        // leaves the rest of the map working. Before that (the style, or
        // the tile server, can't be reached), give up after MapLibre has
        // finished reporting it.
        glMap.on("error", () => {
          if (!tiled) setTimeout(fallBack);
        });
        let template = "";
        glMap.on("sourcedata", (event) => {
          if (event.sourceDataType !== "metadata") return;
          const source = glMap.getSource(event.sourceId) as
            | { type?: string; tiles?: string[] }
            | undefined;
          const tiles = source?.type === "vector" ? source.tiles : undefined;
          if (!tiles?.[0] || tiles[0] === template) return;
          template = tiles[0];
          latestOnVectorTiles.current?.(template);
        });

        stopFollowingTheme = onThemeChange(() => {
          glMap.setStyle(style(), { transformStyle: readableLabels });
        });
      } catch {
        fallBack();
      }
    };

    // Leaflet only watches the window's size. On tablets the map also
    // changes size when the pane beside it opens or closes. Not on desktop,
    // where panels float over a map that only resizes with the window.
    const sizeWatcher = new ResizeObserver(() => {
      if (readLayout() !== "desktop") instance.invalidateSize();
    });
    sizeWatcher.observe(node.current);
    stopWatchingSize = () => sizeWatcher.disconnect();

    const reportView = () => {
      const bounds = instance.getBounds();
      latest.current.onViewChange({
        south: bounds.getSouth(),
        west: bounds.getWest(),
        north: bounds.getNorth(),
        east: bounds.getEast(),
      });
    };

    // The world repeats itself to the west and east, and people get to Guam
    // that way. Pins are only in one of them, so the map goes on in that one.
    // First of the listeners: the others then see where the map ends up.
    instance.on("moveend", () => {
      const center = instance.getCenter();
      // Only then: wrapping rounds, so it moves other places a little too.
      if (Math.abs(center.lng) > 180) instance.setView(center.wrap(), instance.getZoom(), { animate: false });
    });
    instance.on("zoomend", () => setZoom(instance.getZoom()));
    instance.on("movestart zoomstart", () => {
      if (!centering.current) moved.current = true;
    });
    // Also fires after zooms and resizes.
    instance.on("moveend", reportView);

    // The map stays on the places ICEPik covers (lib/service-area.ts): some
    // of them must show in the middle of the visible map (not under the
    // panel or a card), at any zoom, even a small island. A drag, zoom or
    // jump that leaves none there glides back to the last view that had
    // some. Until the outline has loaded nothing is limited, and if it
    // couldn't be downloaded, the next move asks again. The visible part is
    // measured once per move.
    let area: typeof import("@/lib/service-area") | null = null;
    const askForArea = () => {
      loadOutline().then(
        async (module) => {
          if (cancelled) return;
          area = module;
          // Its first use takes long: not in the middle of the first drag.
          await idle();
          module.inServiceArea(instance.getCenter());
        },
        () => {},
      );
    };
    instance.on("moveend", () => {
      if (!area) askForArea();
    });
    drawMap.current = () => {
      drawMap.current = null;
      // The rest that waited for the pins, the smallest first. A press asks
      // again for a dialog that didn't arrive.
      loadDialogs().catch(() => {});
      askForArea();
      // MapLibre needs WebGL2. Without it, the map shows CARTO's map images.
      if (hasWebGL2()) void showVectorMap();
      else showRasterMap();
    };
    let visible: Padding | null = null;
    instance.on("movestart zoomstart", () => (visible = null));
    const enoughOfArea = () => {
      if (!area) return true;
      const size = instance.getSize();
      visible ??= latest.current.visibleArea?.() ?? NO_PADDING;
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
    // Only the person's own moves, not the app's (a pin shown, the buttons).
    let fingers = 0;
    const countFingers = (event: TouchEvent) => (fingers = event.touches.length);
    for (const name of ["touchstart", "touchend", "touchcancel"] as const)
      node.current.addEventListener(name, countFingers, { capture: true, passive: true });
    instance.on("dragstart", () => latest.current.onRoam?.(true));
    instance.on("zoomstart", () => {
      if (fingers > 1) latest.current.onRoam?.(true);
    });
    instance.on("moveend", () => latest.current.onRoam?.(false));
    instance.on("click", (event) => {
      if (latest.current.placing) {
        const { lat, lng } = event.latlng.wrap();
        latest.current.onPlace({ lat, lng });
      } else latest.current.onTap?.();
    });

    map.current = instance;
    // While placing a new pin, a tap on a pin or cluster places it there too.
    pins.current = createPinLayer(instance, {
      onPin: ({ id, lat, lng }) => {
        if (latest.current.placing) latest.current.onPlace({ lat, lng });
        else latest.current.onSelect(id);
      },
      onCluster: (members) => {
        const [{ lat, lng }] = members;
        if (latest.current.placing) latest.current.onPlace({ lat, lng });
        else if (sameSpot(members) || instance.getZoom() >= instance.getMaxZoom()) {
          latest.current.onSelectGroup(members.map((s) => s.id));
        } else {
          // Its pins, in the part of the map that is free. Always closer than
          // now, also where that part is too small for them.
          const free = latest.current.visibleArea?.() ?? NO_PADDING;
          const bounds = L.latLngBounds(members.map((s) => [s.lat, s.lng] as [number, number]));
          const fits = instance.getBoundsZoom(bounds, false, L.point(free.paddingTopLeft).add(free.paddingBottomRight));
          const zoom = Math.min(Math.max(fits, instance.getZoom() + 1), instance.getMaxZoom());
          const corners = [bounds.getSouthWest(), bounds.getNorthEast()].map((corner) => instance.project(corner, zoom));
          const middle = middleFor(instance, corners[0].add(corners[1]).divideBy(2), free, zoom);
          instance.setView(middle, zoom, still() ? { animate: false } : {});
        }
      },
      // Reached with the keyboard, a pin must not lie under a panel or outside
      // the map. Not with a press: the map would move away under it.
      onFocus: (element) => {
        const pin = element.firstElementChild?.getBoundingClientRect();
        if (!pin || !element.matches(":focus-visible")) return;
        const box = instance.getContainer().getBoundingClientRect();
        const free = latest.current.visibleArea?.() ?? NO_PADDING;
        const [left, top] = free.paddingTopLeft;
        const [right, bottom] = free.paddingBottomRight;
        // How far it sticks out on either side.
        const x = Math.min(0, pin.left - box.left - left) + Math.max(0, pin.right - box.right + right);
        const y = Math.min(0, pin.top - box.top - top) + Math.max(0, pin.bottom - box.bottom + bottom);
        if (x || y) instance.panBy([x, y], { animate: !still() });
      },
    });
    // Searched places get their own layer: above the map, below every pin
    // and cluster (Leaflet's marker pane is 600), so sightings stay on top.
    instance.createPane("search").style.zIndex = "550";
    // The blue dot goes above the pins (600), or a pin could hide it. Taps
    // go through it to the pin. Its accuracy circle stays below them.
    instance.createPane("me").style.zIndex = "610";
    instance.createPane("me-accuracy").style.zIndex = "545";
    // Saved places: on the map, under everything else drawn on it.
    instance.createPane("saved").style.zIndex = "540";
    placeMarkers.current = L.layerGroup().addTo(instance);
    reportView();

    return () => {
      cancelled = true;
      stopFollowingTheme();
      stopWatchingSize();
      stopWaitingForMap();
      drawMap.current = null;
      vectorMap.current = null;
      map.current?.remove();
      map.current = null;
      pins.current = null;
      draftMarker.current = null;
      searchMarker.current = null;
      meMarker.current = null;
      meAccuracy.current = null;
      placeMarkers.current = null;
    };
  }, []);

  // The map behind the pins, once the browser has shown them (a frame, then
  // whatever comes after it).
  useEffect(() => {
    const start = () => drawMap.current?.();
    let timer = window.setTimeout(start, PINS_FIRST_MS);
    const frame = settled
      ? requestAnimationFrame(() => {
          window.clearTimeout(timer);
          timer = window.setTimeout(start);
        })
      : 0;
    return () => {
      window.clearTimeout(timer);
      cancelAnimationFrame(frame);
    };
  }, [settled]);

  // Saved places. Nothing happens when they're tapped, so taps go through to
  // the map and a report can still be placed there.
  useEffect(() => {
    const layer = placeMarkers.current;
    if (!layer) return;
    layer.clearLayers();
    for (const place of savedPlaces) {
      L.marker([place.lat, place.lng], {
        pane: "saved",
        interactive: false,
        keyboard: false,
        icon: L.divIcon({
          className: "saved-place-icon",
          html: savedPlaceElement(place.kind, place.label, place.pending),
          iconSize: [0, 0],
        }),
      }).addTo(layer);
    }
  }, [savedPlaces, language]);

  // The blue dot follows the position. Nothing happens when it's tapped, so
  // taps go through to the map.
  useEffect(() => {
    const instance = map.current;
    if (!instance) return;

    if (!myPosition) {
      meMarker.current?.remove();
      meAccuracy.current?.remove();
      meLabel.current?.remove();
      meMarker.current = null;
      meAccuracy.current = null;
      meLabel.current = null;
      return;
    }

    const at: [number, number] = [myPosition.lat, myPosition.lng];
    // A faint circle shows how sure the position is, unless it's so rough
    // (worked out from the network, say) that it would tint the whole map.
    const rough = myPosition.accuracy > 1500;
    const circleStyle = { opacity: rough ? 0 : 0.35, fillOpacity: rough ? 0 : 0.1 };
    if (!meMarker.current) {
      meAccuracy.current = L.circle(at, {
        pane: "me-accuracy",
        radius: myPosition.accuracy,
        interactive: false,
        color: "#1a73e8",
        weight: 1,
        fillColor: "#1a73e8",
        ...circleStyle,
      }).addTo(instance);
      meMarker.current = L.marker(at, {
        pane: "me",
        interactive: false,
        keyboard: false,
        icon: L.divIcon({ className: "my-location-icon", html: myLocationMarkup(), iconSize: [0, 0] }),
      }).addTo(instance);
    } else {
      meMarker.current.setLatLng(at);
      meMarker.current
        .getElement()
        ?.querySelector(".my-location")
        ?.setAttribute("aria-label", t("map.yourLocation"));
      meAccuracy.current?.setLatLng(at).setRadius(myPosition.accuracy).setStyle(circleStyle);
    }
    meLabel.current?.setLatLng(at);
  }, [myPosition, language]);

  // The label over the blue dot (the setup's "This is your location"). The
  // dot pops each time the label appears. Decoration for the eye: map-app.tsx
  // says the same in words to screen readers.
  const hasMe = Boolean(myPosition);
  useEffect(() => {
    const instance = map.current;
    const dot = meMarker.current?.getElement()?.querySelector<HTMLElement>(".my-location");
    if (!instance || !hasMe || !myPositionLabel || !meMarker.current) return;
    // Restart the pop: the class comes off, a reflow, then back on.
    dot?.classList.remove("my-location-pop");
    void dot?.offsetWidth;
    dot?.classList.add("my-location-pop");
    const label = document.createElement("span");
    label.className = "my-location-label";
    label.setAttribute("aria-hidden", "true");
    label.textContent = myPositionLabel;
    meLabel.current = L.marker(meMarker.current.getLatLng(), {
      pane: "me",
      interactive: false,
      keyboard: false,
      icon: L.divIcon({ className: "my-location-label-icon", html: label, iconSize: [0, 0] }),
    }).addTo(instance);
    return () => {
      meLabel.current?.remove();
      meLabel.current = null;
      dot?.classList.remove("my-location-pop");
    };
  }, [hasMe, myPositionLabel]);

  // Pins and clusters. Zooming groups them differently.
  useEffect(() => {
    pins.current?.draw(sightings, selectedId, language);
  }, [sightings, selectedId, zoom, language]);

  // The pin someone is placing for a new report. It can be dragged.
  useEffect(() => {
    const instance = map.current;
    if (!instance) return;

    instance.getContainer().classList.toggle("placing", placing);

    if (!draft) {
      draftMarker.current?.remove();
      draftMarker.current = null;
      return;
    }

    const name = t("map.draftPin");
    if (!draftMarker.current) {
      draftMarker.current = L.marker([draft.lat, draft.lng], {
        draggable: true,
        // Only a pointer can drag it. With the keyboard, Enter on the map
        // places it at the center (map-app.tsx).
        keyboard: false,
        title: name,
        zIndexOffset: 2000,
        icon: L.divIcon({ className: "pin-icon", html: DRAFT_PIN_MARKUP, iconSize: [0, 0] }),
      })
        .on("dragend", (event) => {
          const { lat, lng } = (event.target as L.Marker).getLatLng().wrap();
          latest.current.onPlace({ lat, lng });
        })
        .addTo(instance);
    } else {
      draftMarker.current.setLatLng([draft.lat, draft.lng]);
    }
    const element = draftMarker.current.getElement();
    element?.setAttribute("title", name);
    element?.setAttribute("role", "img");
    element?.setAttribute("aria-label", name);
  }, [draft, placing, language]);

  useEffect(() => {
    const instance = map.current;
    if (!instance) return;

    searchMarker.current?.remove();
    searchMarker.current = null;
    if (!searchResult) return;

    // Nothing happens when it's tapped, so it isn't a button or a Tab stop,
    // and taps go through to the map (a report can still be placed here).
    searchMarker.current = L.marker([searchResult.lat, searchResult.lng], {
      pane: "search",
      interactive: false,
      keyboard: false,
      icon: L.divIcon({
        className: "searched-place",
        html: searchedPlaceElement(searchResult.label),
        iconSize: [0, 0],
      }),
    }).addTo(instance);
    // Only a new result moves the map, not a redraw for a new language.
    if (centred.current !== searchResult) {
      centred.current = searchResult;
      instance.setView([searchResult.lat, searchResult.lng], 16, { animate: !still() });
    }
  }, [searchResult, language]);

  // It takes focus: the arrow keys move it, and Enter places a pin.
  return (
    <div ref={node} className="map" role="region" aria-label={label} aria-describedby={describedBy} inert={covered} />
  );
}
