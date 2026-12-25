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
