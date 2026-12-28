// Leaflet, only the parts ICEPik and MapLibre's Leaflet plugin use: a quarter
// of the map's largest download stays away, and the first pins come sooner.
// These are the source files in the leaflet package itself, unchanged.
// next.config.ts puts this file in the place of "leaflet" everywhere. If the
// build says that an export doesn't exist here, add it from
// node_modules/leaflet/src. It doesn't say so for what only the plugin uses:
// after an update of the plugin run scripts/setup-flows.mjs --only drawing.

// Added to the map by themselves: every way to move it (drag, wheel, pinch,
// keys, double tap), the credit, and what circles are drawn with.
import "leaflet/src/map/index.js";
import "leaflet/src/control/Control.Attribution.js";
import "leaflet/src/layer/vector/Renderer.getRenderer.js";

// What ICEPik uses.
export { createMap as map } from "leaflet/src/map/Map.js";
export { toPoint as point } from "leaflet/src/geometry/Point.js";
export { toLatLngBounds as latLngBounds } from "leaflet/src/geo/LatLngBounds.js";
export { layerGroup } from "leaflet/src/layer/LayerGroup.js";
export { marker } from "leaflet/src/layer/marker/Marker.js";
export { divIcon } from "leaflet/src/layer/marker/DivIcon.js";
export { tileLayer } from "leaflet/src/layer/tile/TileLayer.js";
export { circle } from "leaflet/src/layer/vector/Circle.js";

// What the plugin uses besides (@maplibre/maplibre-gl-leaflet).
export { Layer } from "leaflet/src/layer/Layer.js";
export { extend, setOptions } from "leaflet/src/core/Util.js";
export * as Util from "leaflet/src/core/Util.js";
export * as DomEvent from "leaflet/src/dom/DomEvent.js";
export * as DomUtil from "leaflet/src/dom/DomUtil.js";
