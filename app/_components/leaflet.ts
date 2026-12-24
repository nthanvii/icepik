// Leaflet, and the test for whether MapLibre can draw the map here. A download
// of its own, asked for by the map (sightings-map.tsx). It uses the browser's
// window while it loads, so the server never imports it.
import * as L from "leaflet";

export { L };

// Whether MapLibre can draw the map here: it needs WebGL2, which some
// browsers turn off (privacy settings, old or blocked graphics drivers). The
// test context is released at once.
export function hasWebGL2() {
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return gl !== null;
  } catch {
    return false;
  }
}
