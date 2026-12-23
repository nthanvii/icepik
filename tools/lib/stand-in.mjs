// The repo's own stand-in tile for the pin-spot check. ICEPIK_REPO is the
// worktree the tools run on (the current folder when it isn't set).
import { join } from "node:path";
import { pathToFileURL } from "node:url";
export const REPO = process.env.ICEPIK_REPO ?? process.cwd();
export const { STAND_IN_TILE } = await import(pathToFileURL(join(REPO, "scripts/stand-in-tile.mjs")).href);
