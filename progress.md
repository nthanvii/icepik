# Clean-up of ICEPik: progress

New session: read [brief.md](brief.md) and this file, then go on with "What comes next".

## What comes next

Part 1 runs. "Before" pictures are done. Next: the numbered list, then one commit per number on deslop/prototype.

## Facts

- origin/main that the prototype starts from, and that the "before" pictures show: 475ecf2
- `before/phone` (390x844 at 2x) and `before/desktop` (1280x800): every screen of main in light and dark, taken with `tools/shoot-all.mjs`. Names starting with x-, y- and z- are screens the repo's checks don't have.
- Take pictures again: `tools/run-look.sh with <worktree> -- env ICEPIK_REPO=<worktree> node <notes>/tools/shoot-all.mjs <folder> phone`
- Commits name no AI model and have no Co-Authored-By or session lines (AGENTS.md).
- vercel.json on deslop/prototype stops Vercel builds; it is deleted in the last push of each part.
