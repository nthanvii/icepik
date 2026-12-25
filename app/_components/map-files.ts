// What the map downloads after its own code: the dialogs (dialogs.tsx), the
// outline of the places ICEPik covers, and MapLibre where the browser can use
// it. All of it comes from ICEPik's own site.
import { idle } from "@/lib/idle";
import { hasWebGL2 } from "@/lib/webgl";
import { loadDialogs } from "./dialogs";

export const loadOutline = () => import("@/lib/service-area");
// Where ICE works (lib/service-area.ts).
export const loadServiceArea = () => loadOutline().then((outline) => outline.inServiceArea);
export const loadVectorMap = () => import("./vector-map");

// The same files while the person still reads the terms, one after the other
// and only when the browser is idle, so that scrolling doesn't stutter.
// Nothing here starts the map or contacts anyone else. A file that fails is
// asked for again by the map.
export async function loadMapFilesAhead(signal: AbortSignal) {
  for (const load of [loadDialogs, loadOutline]) {
    await idle();
    if (signal.aborted) return;
    await load();
  }
  await idle();
  if (signal.aborted || !hasWebGL2()) return;
  const { WORKER_URL } = await loadVectorMap();
  await idle();
  // MapLibre asks for its worker only when a map starts. Read to the end, so
  // that the browser keeps it.
  const worker = await fetch(WORKER_URL, { priority: "low", signal });
  await worker.arrayBuffer();
}
