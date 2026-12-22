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

## Stage two: the other six screens
Screens: reports list, alert card, report form, Settings (its account page and its General page), Log in, the theme step of the setup. Phone and desktop, dark and light. The other screens (rest of the setup, profile menu, Know Your Rights, recovery, photos, terms) may look unfinished, but must work and be readable.
1. Each screen gets the look's own idea, not just its colours: how it opens and closes, its head, its groups, its buttons and fields. Study what the owner likes: quiet, simple account and settings screens as in ChatGPT and Claude, reports as live as Citizen, a playful touch as in Transit. Keep the reports themselves calm. Forms and lists on solid surfaces. "The same rounded card for everything" is on the list to avoid.
2. The theme choice gets a design of its own in the setup step and in Settings: the three choices with a small picture or model of what they do. They stay real radio buttons with their labels and hints visible, and the change of theme itself is a moment (the look's own transition, a calm fade with reduced motion, no flash of an empty map).
3. The eight moments, each finished in the look's own way: pressing a button, focusing the search bar, switching tabs, opening and closing an alert card, voting, choosing a report type, a message appearing, changing between dark and light. Then add as many other small, careful details as you can: the owner wants to be delighted by the controls and transitions.
4. At least two improvement rounds over all seven screens, in both modes: look at contact sheets, name the weakest things, fix them.
5. Text: at 390x844 and 360x667, look at your pictures for buttons, tabs or labels that break onto a second line, and for words shortened with "…" or cut off. Put each into your notes (key, screens and sizes, what happens, your layout fix). fit.mjs doesn't see these. If only other words would help, write a suggestion there and leave the text alone. Words your look makes untrue (texts that name a colour, a place or a shape: the blue dot, the star, the moving background, "below", "above") go there too.
6. Finish with `run-look.sh checks <worktree> full` in the background with a timeout of at least 3 hours (it queues for the ports; the run itself takes about 20 minutes) and wait for it. Fix everything it finds, then run the failed checks again. Compare the texts: `node $T/compare-texts.mjs /tmp/claude-0/s/008558930736/scratchpad/texts-main.txt $W/i18n-out/run/leftovers.log`: only the theme texts, the terms, the setup's step numbers and test names may differ. Read your own `git diff look/base` for English in components or CSS.
7. Write `icepik-looks/looks/<number>.json` for the pages: name, branch, idea, nav, glass, type, signature, weak (honest), moments (8 lines), rounds (one line each: the weakest thing, then the fix), palette {"dark": [["#hex","page"],…6 to 8], "light": […]}, all in short plain sentences for the owner.
Clean up: no dead CSS from the old look for parts you replaced, no unused attributes, no scratch files. Commit and push often.
