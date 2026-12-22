# How to work on one look

You are the designer and front-end engineer of ONE look, in its own worktree `/home/user/icepik/.claude/worktrees/<name>` on branch `look/<name>`. Work only in that worktree (plus the two notes files named below). Other people work on the other three looks at the same time.

## Read first (only these)
1. `/home/user/icepik/.claude/worktrees/look-notes/icepik-looks/brief.md`, the owner's brief: all of it. It rules. Your part is part 1, for your look only.
2. `icepik-looks/progress.md` in the same folder: your look's section under "The four ideas", the comparison table (stay on your side of it), and "Code map".
3. AGENTS.md in the worktree. Its rules hold unless the brief lifts them.
Never open whole: app/globals.css, app/_components/map-app.tsx, messages/en.json, messages/en.notes.json, scripts/layout-baseline.json. Search, then read the lines you need.
The `modern-web-guidance` skill is required for browser changes: search it with general words ("bottom navigation bar", "view transitions", "backdrop filter"), never with ICEPik details, and check your finished work against the guides you used.

## Hard rules
- Commit in small steps on `look/<name>` and push with `git push` after each finished step. Commit messages: plain, no AI or model names, no Co-Authored-By, no session links. No force push, no rebase, no other branch, no pull request, never main.
- No change to package.json, package-lock.json, proxy.ts, public/sw.js, scripts/layout-baseline.json, POLICY_VERSION, or messages/*.json except new keys a new control truly needs (with a note in en.notes.json). Existing words, visible or for screen readers, stay exactly the same; labels people see today stay visible. No text in CSS or components.
- No new packages. Typefaces only through next/font/google.
- Never open .env files, never print keys. Checks only through the runner below (map tiles, geocoders and push are stand-ins).
- Colours only as tokens in the two blocks at the top of app/globals.css (hex, rgb() or color-mix(in srgb)), light and dark. Keep the token names that exist, change their values, add new ones where you need them. `:root[data-theme="light"]` decides the mode, never `prefers-color-scheme`. Set THEME_COLOR in lib/theme-script.ts to your page colours, and --status-bar for the iPhone strip.
- Status colours: red Verified, yellow Unverified, white or grey Disputed, on symbols, dots and chips; in light mode the words are dark. Red also on Submit a report, "No" and the delete buttons; nowhere else. No yellow or red decoration.
- Pins keep their place, status colour and symbol. The map's styles, tiles and attribution stay (the attribution must stay visible and readable).
- Glass only on controls that float over the map; never glass on glass; text on it at least 4.5:1 without the blur, over white and over black. Solid with `prefers-reduced-transparency` and forced colours. Light from the top left. SVG light-bending (backdrop-filter: url()) only as an extra in Chromium that nothing depends on: detect it in JS by engine, not with @supports.
- Phone text at least 16px (tab labels are the exception, at least 12px). Targets at least 44px on phones. Focus always visible.
- With reduced motion: only calm fades, no movement, growth, turning or loops.
- Avoid everything on the brief's list of looks that seem AI-generated.

## Class names and the checks
The repo's checks find controls by class name, mostly through scripts/lib/app-states.mjs. Keep the class names. Where you move something, change how the scripts on your branch find it, and never make a check weaker. "--layout" (phone, tablet, desktop) is read by lib/layout.ts.

## Tools
`T=/home/user/icepik/.claude/worktrees/look-notes/icepik-looks/tools`, `W=<your worktree>`, `S=<a folder of your own under /tmp/claude-0/s/008558930736/scratchpad/<name>>`
- `$T/run-look.sh build $W` builds (14 s; can run beside others).
- `ICEPIK_REPO=$W $T/run-look.sh with $W -- node $T/shoot.mjs --out $S/shots --png --scale 1 --screens home --sizes phone,desktop --modes dark,light` builds, starts, takes pictures, stops. Screens: home reports alert report settings login theme, or any state name of app-states.mjs. All looks share the ports, so calls queue for a lock: that's normal. Give the command a long timeout (600000), ask for everything you need in one call, and do your thinking outside it.
- `python3 -I $T/lib/contact.py $S/a.jpg <columns> <height> <files…>` makes one contact sheet to look at; look at that instead of single pictures. Zoom in with `convert in.png -crop WxH+X+Y out.png` when a detail matters.
- `$T/run-look.sh checks $W quick` runs lint, i18n, glass contrast, and on the seven screens at phone size the accessibility and English fit checks. `full` runs everything.
- Icons: `$T/icon-frames.mjs $W out.png` draws every icon at rest, a quarter, half, three quarters and full, both ways.
Never leave a server or background command running.

## The icon engine (already in your branch)
`app/_components/morph.tsx` has `MorphIcon` (body, reach, details, extra, weight) and `LineIcon` (lines, weight); `app/morph.css` turns an icon on with `--icon-on` when its control is chosen, pressed or pointed at; `lib/icon-tap.ts` makes a quick tap fill it completely. Redraw EVERY icon of icons.tsx with them as one family of your look: one line width, one corner style, one way of ending lines, drawn to match your typeface and shapes. Same component names and props (keep the class names detail-pin, close-icon, chevron, search-icon, arrow on the svg). Icons with an inside use MorphIcon, the others LineIcon. Keep details at least 1 unit clear of the edge line, so filled gaps read well at 20px. Set reach to a little over half the body's width at its widest, so the colour arrives near the end of the time, not early. StatusIcon doesn't morph. Theme icon, Reports icon (needs an outline) and Play/Pause included. Draw them well: optical size, even weight, recognisable at 20px in outline and filled. Redraw the home, work, star and search glyphs in map-pins.ts to match, without the morph, and the anonymous person in profile-avatar.tsx.
Remove today's icon pops, nudges, vote-up, vote-down, locate-seek and bell-ring animations from globals.css: two effects never play at once (a calm sign that locating is going on may stay, not on the icon itself). An icon whose filled state should follow something else (alerts switched on, say) can sit in an element with `data-icon-on`.

## Notes to keep
`icepik-looks/looks/<number>-<name>.notes.md` in the look-notes worktree is yours: write there, short: final palette (both modes), type, main decisions; each improvement round (what was weakest, what you changed); the eight moments, one line each; texts that don't fit and your layout fixes (key, screen, size, before, fix); anything the next person needs. Don't commit in look-notes; that's done for you.
