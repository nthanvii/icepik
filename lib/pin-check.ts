// The check of where a sighting pin may go (pinnable.ts) is a download of its
// own: the first pins on the map don't need it. It comes with the report form
// (app/_components/dialogs.tsx).
type PinCheck = typeof import("./pinnable");

// The same number as there, for the notice when no spot was found. TypeScript
// refuses any other.
export const ROAD_RANGE_M: PinCheck["ROAD_RANGE_M"] = 200;

// The address of the tiles the map draws with. The check reads the very same
// ones, so the browser answers it from its cache.
let mapTiles: string | null = null;

export function setTileTemplate(template: string) {
  mapTiles = template;
}

export async function loadPinCheck(): Promise<PinCheck> {
  const check = await import("./pinnable");
  if (mapTiles) check.setTileTemplate(mapTiles);
  return check;
}
