import * as L from "leaflet";
import type { Map as VectorMap } from "maplibre-gl";
import { currentTheme, onThemeChange } from "@/lib/theme";
import { hasWebGL2 } from "@/lib/webgl";
import { loadVectorMap } from "./map-files";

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
// With WebGL, MapLibre draws the map from CARTO's vector tiles instead. They
// stop at zoom 15, but MapLibre redraws them sharply when zoomed in further.
export const VECTOR_MAX_ZOOM = 20;
// CARTO's Positron and Dark Matter styles for MapLibre. These URLs, and the
// tiles, fonts and icons the styles load, carry no key.
const VECTOR_STYLES = {
  light: "https://basemaps.cartocdn.com/gl/positron-gl-style/style.json",
  dark: "https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json",
};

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

// The map behind the pins. onVectorTiles: called with the URL template
// ({z}/{x}/{y}) of the vector tiles the map draws from, once a style has
// loaded; never on the raster map.
export function createBaseMap(instance: L.Map, onVectorTiles: (template: string) => void) {
  let removed = false;
  let stopFollowingTheme = () => {};
  let stopWaitingForMap = () => {};
  // The MapLibre map drawing the vector map, while it does.
  let vectorMap: VectorMap | null = null;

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
      if (failed || removed) return;
      failed = true;
      vectorMap = null;
      stopWaitingForMap();
      stopFollowingTheme();
      layer?.remove();
      showRasterMap();
    };
    try {
      const { MaplibreGL, readableLabels } = await loadVectorMap();
      if (removed) return;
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
      vectorMap = glMap;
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
        onVectorTiles(template);
      });

      stopFollowingTheme = onThemeChange(() => {
        glMap.setStyle(style(), { transformStyle: readableLabels });
      });
    } catch {
      fallBack();
    }
  };

  return {
    // MapLibre needs WebGL2. Without it, the map shows CARTO's map images.
    draw() {
      if (hasWebGL2()) void showVectorMap();
      else showRasterMap();
    },
    // Once the vector map has loaded what it now shows, or after so long.
    loaded(ms: number) {
      return new Promise<void>((resolve) => {
        const gl = vectorMap;
        if (!gl || gl.areTilesLoaded()) return resolve();
        const timer = window.setTimeout(resolve, ms);
        gl.once("idle", () => {
          window.clearTimeout(timer);
          resolve();
        });
      });
    },
    remove() {
      removed = true;
      stopFollowingTheme();
      stopWaitingForMap();
      vectorMap = null;
    },
  };
}
