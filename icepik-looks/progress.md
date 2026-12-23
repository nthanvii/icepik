# ICEPik looks: progress

New session, or after a break or a summary: read [brief.md](brief.md) and this file, then go on with "What comes next".

## What comes next

Part 1 runs. look/base is done. Next: home in the four looks, the comparison sheet, then the other six screens of each look.

To make the worktrees again in a new session: `git worktree add .claude/worktrees/<name> look/<name>` for each branch (and `main-ref` detached at the commit below), `npm ci` in each that holds the app, then use `icepik-looks/tools/run-look.sh` (its first lines say how).

## Commits

- "origin/main" in the part 1 checks: b2420fdfce0a0aba8d2b011165f9de51a0617584 (the commit look/base starts from)
- "origin/main" in the part 2 checks: not set yet (the commit merged into the winner)

## Branches and worktrees

Worktrees sit in `.claude/worktrees/`, which `.git/info/exclude` lists. A new cloud session starts without both, so make them again.

| Branch | Worktree | State |
| --- | --- | --- |
| look/notes | .claude/worktrees/look-notes | orphan branch: notes, tools, pictures |
| look/base | .claude/worktrees/look-base | done and pushed: the theme choice, both modes as tokens, the checks |
| look/meltwater | .claude/worktrees/meltwater | from look/base |
| look/crosswalk | .claude/worktrees/crosswalk | from look/base |
| look/foldout | .claude/worktrees/foldout | from look/base |
| look/huddle | .claude/worktrees/huddle | from look/base |
| (none) | .claude/worktrees/main-ref | the origin/main commit above, to compare with |

AGENTS.md rule for commits: name no AI model, and add no Co-Authored-By or session lines.

## The four ideas

Compared at the end of this section. The hexes are the starting point; the final ones are under "Each look".

### 1. Meltwater (branch look/meltwater)

- **Idea:** clear ice over the map: everything you touch floats as smooth wet glass, and moves like water.
- **Typefaces:** Wix Madefor Display for headings and buttons, Wix Madefor Text for the rest. Both cover Vietnamese and Cyrillic.
- **Dark:** page #12202a, card #1b2d39, text #f2f8fb, quiet text #a9bdc8, accent #7cc7ea (with dark ink on it), filled buttons #1f6d92. **Light:** page #ffffff, card #edf4f7, text #10222d, quiet text #4b616e, accent #0b6a94.
- **Shapes:** long smooth capsules for what floats; big concentric corners (28, 20, 12 px) for cards. Hairline edges, lit from the top left.
- **Navigation:** on a phone, one floating glass bar near the bottom edge with the three tabs, clear of the sides. Search is a glass capsule at the top with the profile button inside its left end, as in Google Maps. Map buttons are one glass column. On a desktop, a floating glass rail and a floating reports panel.
- **Glass:** the most of the four: search, tab bar and map buttons. Everything with long text is solid.
- **Signature detail:** the alert card pours out of the pin you tapped and runs back into it when it closes. The bright spot behind the chosen tab stretches like a drop as it moves.

### 2. Crosswalk (branch look/crosswalk)

- **Idea:** street signs, which everyone already reads in a hurry: flat plates, big plain words, nothing to work out.
- **Typeface:** Overpass, drawn from the lettering on American road signs, in very heavy and regular weights. Covers Vietnamese and Cyrillic.
- **Dark:** asphalt #17191a, plate #25292a, text #ffffff, quiet text #b6bdbb, sign green #1f7a5c for filled buttons, #86d3b3 for links. **Light:** concrete #e6e9e8, plate #ffffff, text #121615, quiet text #4a5452, sign green #0d5b43.
- **Shapes:** rectangles with 6 px corners and a thin line set just inside the edge, like a metal sign. No capsules, no soft shadows: plates sit flat, with a hard edge.
- **Navigation:** on a phone, everything is at the bottom, in reach of a thumb: a full-width solid sign with the search box on top and the three tabs under it as wide plates; the chosen tab is an inverted plate. The top of the map is free. On a desktop, a wide full-height column on the left with the logo, search, tabs as rows with words, and the list, as in Google Maps.
- **Glass:** only the map buttons and the profile button: small frosted plates.
- **Signature detail:** each report has a tiny crosswalk whose stripes wear away as it gets older, so you see at a glance how long it stays on the map. (Drawing only; the words with the time stay.)

### 3. Foldout (branch look/foldout)

- **Idea:** the paper trail map in your pocket: sheets that unfold, creases instead of borders, and index tabs cut into the edge.
- **Typeface:** Alegreya Sans, a pen-drawn sans serif, in medium and extra bold, set a little larger. Covers Vietnamese and Cyrillic.
- **Dark:** night paper #1d1a22, sheet #29252f, text #f6f2f8, quiet text #bdb3c4, overprint #e2a9d0 with dark ink. **Light:** cool grey paper #e9ebef, sheet #fbfcfd, text #231b2a, quiet text #5a5064, overprint #7a2f63: the purple that survey maps use for what changed since the last edition.
- **Shapes:** square sheets with one cut corner; tabs like dividers in a folder; double crease lines (a light one beside a dark one) between parts instead of cards in cards.
- **Navigation:** on a phone, a paper sheet always peeks up from the bottom with the newest nearby report on it, and the three tabs stick out of its top edge. Pull or tap it and it becomes the reports list. On a desktop, the sheet stands on the right side, full height, with the tabs down its left edge.
- **Glass:** the search bar and the map buttons, like the clear plastic of a map case.
- **Signature detail:** the alert card unfolds along its creases like a map, and folds up again when it closes. Contour lines are printed faintly on the sheets.

### 4. Huddle (branch look/huddle)

- **Idea:** big friendly keys you can press without looking, for cold hands and a quick glance.
- **Typeface:** Nunito, round and sturdy, in 600 to 900. Covers Vietnamese and Cyrillic.
- **Dark:** page #1b1c22, card #282a33, text #ffffff, quiet text #b7bac8, cobalt #3e5bf0 for filled keys, #a9b8ff for links. **Light:** page #ffffff, card #eff0f4, text #181a24, quiet text #555a6b, cobalt #2743d6.
- **Shapes:** chunky rounded squares with a visible thickness along the bottom edge, which sink when pressed. Lists are plain rows without boxes, so the keys stand out.
- **Navigation:** on a phone, a row of separate keys along the bottom, with a large Submit a report key in the middle, raised above its neighbours. On a desktop, the keys run along the top, with the search in the middle and the list in a panel on the right.
- **Glass:** thick glass keys for the search and the map buttons.
- **Signature detail:** your profile picture looks towards whatever you touch. The dark and light choice is a real wall switch.

### Compared, without the colours

| | Meltwater | Crosswalk | Foldout | Huddle |
| --- | --- | --- | --- | --- |
| Phone, bottom | floating bar, clear of the edges | full-width sign: search over tabs | peeking sheet with a report, tabs on its edge | separate keys, a big one in the middle |
| Phone, top | capsule search | map only, small plates | square search in a clear case | thick search key |
| Desktop | floating rail and panel | wide column on the left | sheet on the right | keys along the top, panel on the right |
| Corners | big and concentric | 6 px, line inside the edge | square, one cut off | squarish with a thick bottom |
| Depth | light and blur | none | creases | thickness |
| Movement | flows | flips like a sign | folds | presses down |

No two share a navigation, a corner or a way of moving, so none needed replacing.


## Each look: colours, typefaces and main decisions

Nothing yet.

## Code map

| File | What it does, and where |
| --- | --- |
| lib/theme-script.ts | the inline script (data-theme on `<html>` and the theme-color tag, before the page shows), THEME_COLOR per mode: each look sets it to its page colour |
| lib/theme.ts | currentTheme(), onThemeChange(), useTheme(), useThemeSetup() |
| lib/device-storage.ts | readThemeChoice, useThemeChoice, rememberThemeChoice; clearDeviceStorage forgets it |
| app/_components/theme-choice.tsx | the three radios, used by the setup and Settings; `[data-theme-option]` |
| app/_components/setup-screen.tsx | the setup: STEPS, sidebar, each step a component; ThemeStep comes first |
| app/_components/settings-dialog.tsx | Settings' tabs; General > Display starts with `.theme-card` |
| app/_components/map-app.tsx | the whole map screen (never open whole): rail and tabs, panel, report rows, alert card, search, notices |
| app/_components/map-pins.ts | pins, my-location, saved places and their glyphs, as markup |
| app/_components/sightings-map.tsx | Leaflet: raster or vector tiles by currentTheme(), swapped without flashing empty |
| app/_components/icons.tsx | every icon component |
| app/globals.css | never open whole. First `:root` = tokens and the dark values, `:root[data-theme="light"]` right after = the light ones; then base, rail, panel, rows, buttons, modal, map, tablet and phone blocks (`width < 1280px`, `width < 768px`), "Motion", lava lamp, setup, photo viewer |
| app/layout.tsx | typefaces, the nonce for the theme script, viewport |
| scripts/lib/app-states.mjs | how every check reaches each screen: STATES, STEPS, openSetup(page, steps) |
| scripts/glass-contrast.mjs | contrast by calculation from the tokens, in both modes; add each look's glass surfaces to SURFACES |
| scripts/lib/seen-behind.mjs | reads the pixels behind texts and icons (glass, gradients and pseudo-elements count), used by a11y-audit.mjs |
| scripts/setup-flows.mjs | the setup from start to finish; `--only theme` is the theme choice, map included |
| tools/status-strip.mjs, try-wording.mjs, compare-texts.mjs (look/notes) | the dark strip behind the iPhone clock; a suggested wording measured without putting it in the app; all texts of a look against main's |

## Part 1 checklist

Tick a box only when the work is done, and write the proof beside it: the command and what it printed, or the file and what you saw in it. Items marked "each look" get one box per look.
- [x] The four ideas are written, compared and sent to me.
  - Proof: "The four ideas" above, with the comparison table; sent in the chat on 22 December.
- [x] look/base: the theme choice works in the setup and in Settings, the map follows it both as vectors and as plain pictures, a saved choice loads without a flash, and "Clear this device" removes it. setup-flows.mjs passes with the new step. The four things that are easy to miss are done, and list 0 suggests new wordings for settings.setupIntro and settings.setupIntroDemo.
  - Proof: `setup-flows.mjs`: 93 of 93 passed, with the new first step (its `theme` part covers the setup, Settings, the map as vectors and as plain pictures, a saved choice before the first paint, a change of the device's setting while the app is open, and "Clear this device"); after the change that lets a calm fade pass, `--only motion,settings`: 7 of 7. `recovery-flows.mjs` 46 of 46, `photo-flows.mjs` 90 of 90, `alerts-flows.mjs` 128 of 128. Easy to miss: 1. both kinds of map follow the app; 2. `tools/status-strip.mjs`: behind the iPhone's clock white has at least 16.8:1 on all seven screens in light mode (iPhone safe area emulated, not tested on a real iPhone); 3. the browser bar gets both its tag and the page's background; 4. the CAPTCHA gets the app's mode, not tested, because the test build never shows it. List 0 is in fixes.md.
- [x] look/base: messages/en.json has only new keys compared with origin/main, plus the changed terms. Every new key has a note, and npm run i18n:check passes. If it fails only because a translation is missing or out of date, list those keys for the translators.
  - Proof: compared with b2420fd: 0 keys gone, 9 new (`theme.label`, `theme.hint`, `theme.device`, `theme.deviceHint`, `theme.light`, `theme.dark`, `setup.stepTheme`, `setup.themeHeading`, `setup.doneTheme`), each with a note, and 2 changed, both in the terms (`policy.privacy.deviceKeeps`, `policy.privacy.deleteAccount`). `npm run i18n:check`: "0 problems in 1993 checks".
- [x] The sheet of the four home screens is pushed and I have its link.
  - Proof: icepik-looks/sheets/first-home.webp, pushed and linked in the chat on 22 December.
- Each look: the seven screens work in dark and light mode. Proof: one line per screen.
  - [ ] Look 1
  - [ ] Look 2
  - [ ] Look 3
  - [ ] Look 4
- Each look: you improved it at least twice. Proof: what was weakest each time and what you changed.
  - [ ] Look 1
  - [ ] Look 2
  - [ ] Look 3
  - [ ] Look 4
- Each look: every icon morphs or redraws its lines, and the calm version works. Proof: you looked at frames from the middle of the icons GIF and saw one real shape each time, not two overlapping icons.
  - [ ] Look 1
  - [ ] Look 2
  - [ ] Look 3
  - [ ] Look 4
- Each look: the eight small moments have their own version.
  - [ ] Look 1
  - [ ] Look 2
  - [ ] Look 3
  - [ ] Look 4
- Each look: leftovers.mjs reaches every screen and finds 0 leftover texts. You also read the git diff for texts that rarely show, such as errors.
  - [ ] Look 1
  - [ ] Look 2
  - [ ] Look 3
  - [ ] Look 4
- Each look: no existing text is lost or changed. Compare the texts that leftovers.mjs --all lists for the look with those for origin/main. The only differences are your new texts, the terms, the setup's step numbers, and the times, test usernames and emoji that change on every run. That list also holds hidden texts, so check in the pictures that every label people see today can still be seen.
  - [ ] Look 1
  - [ ] Look 2
  - [ ] Look 3
  - [ ] Look 4
- Each look: at 390x844 and 360x667, fit.mjs --lang en finds no problem on the seven screens, except texts on the list that only another wording can fix, and at 390x844 fit.mjs --lang en-XA finds no sideways scrolling.
  - [ ] Look 1
  - [ ] Look 2
  - [ ] Look 3
  - [ ] Look 4
- Each look: every text on the seven screens that doesn't fit in English on a phone, in today's app or in the look, is on the look's list in fixes.md with your fix and its pictures. So are the bottom navigation and any text that the look makes untrue. No existing words are changed, apart from the terms.
  - [ ] Look 1
  - [ ] Look 2
  - [ ] Look 3
  - [ ] Look 4
- Each look: npm run build and npm run lint pass, glass-contrast.mjs passes in both modes, and a11y-audit.mjs finds no failures on the seven screens at 390x844, so the look I pick can keep its colours.
  - [ ] Look 1
  - [ ] Look 2
  - [ ] Look 3
  - [ ] Look 4
- Each look: git diff shows no change to package.json, package-lock.json, proxy.ts, public/sw.js, scripts/layout-baseline.json or POLICY_VERSION.
  - [ ] Look 1
  - [ ] Look 2
  - [ ] Look 3
  - [ ] Look 4
- Each look: the icons and the phone home screen work in Playwright's WebKit, the engine iPhones use. The repo's scripts only test Chromium. You may download WebKit and the system libraries it needs, outside the repo. If it can't run, tick this with "not tested" and the error, and I'll check on an iPhone.
  - [ ] Look 1
  - [ ] Look 2
  - [ ] Look 3
  - [ ] Look 4
- [ ] A second pair of eyes: a fresh subagent that hasn't seen the work looked at grey copies of the sheets and could tell the four looks apart, then looked at the real ones and named anything from the list of looks to avoid. You fixed what it found.
- [ ] All 28 sheets, the single screenshots and every look's GIFs exist. You looked at every sheet and at a few frames of every GIF. Proof: the file counts.
- [ ] icons.html works, and every picture and link in README.md and its pages is correct.
- Each look: its preview link is on its page. If there's no preview or you can't find it, say so.
  - [ ] Look 1
  - [ ] Look 2
  - [ ] Look 3
  - [ ] Look 4
- [ ] The six look/ branches are pushed with nothing left uncommitted, and you pushed nothing to main and opened no pull request. Proof: git status and git ls-remote.

## Part 2 checklist

The four looks were turned down on 22 December 2026. The branch `floating-bar` took their place, so every "winner" below means that branch at `ca05639`. Pictures and GIFs: [final/README.md](final/README.md).

- [x] The branch is up to date with origin/main, every text from the translators is kept, and any mix I asked for is in.
  - Proof: `git log HEAD..origin/main` is empty; origin/main is still b2420fd, where look/base started. No translations are in the repo yet. The mix: Meltwater's bar, centered credits and icons, and look/base's theme choice.
- [x] Every screen is finished in dark and light mode, with its pressed, focused, loading, empty and error states.
  - Proof: `tools/all-states.mjs`, phone and desktop, looked at in both modes (final/every-screen-*.webp): home (also map only, choosing a spot, naming a place), Reports (also search, results, one chosen, empty, failed, loading, nothing found), alert card (also with photos), photo viewer, report form (also nearby, errors, photos and covers), Settings: account, places, alerts, general, privacy, the terms, profile menu, clear this device, delete account, Log in (also wrong password), save account (also errors), forgot password (also errors), recovery key and new key, alerts (off, on, refused, blocked, unsupported, iPhone), setup: all five steps, the end, "Show where I am", Know Your Rights (also an open topic and report abuse), the terms before the first use, the splash. The states that need a photo, a password or notifications (photo covers, new key, alerts on) were opened by the repo's flow scripts and measured by `a11y-audit.mjs`, not looked at one by one.
  - Pressed and focused: `tools/focus-press.mjs` tried 124 controls on phones and 102 on desktop, in both modes. All have a visible focus ring. 27 findings on phones and 2 on desktop didn't answer a press with reduced motion; all do now (last runs: 0 left).
- [x] The part 1 checks on texts, build, lint, contrast, unchanged files and WebKit pass on every screen.
  - Proof: build and lint clean; `i18n:check` 0 problems in 1993 checks; `leftovers.mjs` 0 leftover texts in 125 screens; `fit.mjs --lang en` 0 problems in 188 states at 390x844, 360x667 and 1280x800; `glass-contrast.mjs` 566 of 566. No change to package.json, package-lock.json, proxy.ts, public/sw.js or scripts/layout-baseline.json. POLICY_VERSION is new on purpose (approved 22 December). `tools/webkit-all.mjs`: 90 of 90 screens fine in WebKit 26.6, with the service worker for alerts switched off (see "Not tested").
- [x] setup-flows, recovery-flows, alerts-flows, photo-flows and a11y-audit pass, as they do on origin/main today.
  - Proof: 106 of 106, 46 of 46, 128 of 128, 90 of 90; a11y-audit 126 screens at 390x844 and 124 at 1280x800, 0 failures, both modes. The accessibility check now skips the side of a control that is scrolled out of sight: it had measured the page behind the dialog.
- [x] fit.mjs --lang en-XA finds no problem on any screen that origin/main doesn't have, on phone and desktop. The only exceptions are texts on the list that wait for my approval.
  - Proof: desktop 47 problems, the same 47 as origin/main. Phone 96 against 138. origin/main scrolls sideways on 51 screens and can't open 10; this branch does neither, and nothing overlaps or spills out on phones. New on phones, all of them a second line or on screens origin/main can't open: 5.1, 5.2, 5.6 and the last list in fixes.md. Spanish and Indonesian aren't in the repo yet.
- [x] The only existing texts you changed are the terms and those I approved, word for word. Every text that doesn't fit in English or en-XA, on any screen, is on the winner's list in fixes.md.
  - Proof: changed: `policy.privacy.deviceKeeps`, `policy.privacy.deleteAccount`, `settings.setupIntro`, `settings.setupIntroDemo` and `report.locationPlaceholder`, all approved on 22 December. New: 11 keys. fixes.md, list 5: 29 numbers with pictures, all approved on 22 December.
- [x] With the processor slowed down 4 times, animations are as smooth as in today's app.
  - Proof: `tools/perf.mjs`, 3 runs of each, 6 actions: both draw a frame every 16.7 ms (60 a second). Frames later than 34 ms: 28 of 3035 (0.9%) here and 9 of 3141 (0.3%) on origin/main, so about one more late frame in every five actions.
- [x] You've told me how much the download grew.
  - Proof: `tools/perf.mjs`: the first page loads 513.6 kB compressed against 505.8 kB, so 7.8 kB (1.5%) more: 4.4 kB of scripts, 3.3 kB of styles. No new typeface or package.
- [x] There are new GIFs of the final icons and before-and-after screenshots, on look/notes.
  - Proof: final/: 8 icon GIFs, 3 in-app GIFs, 12 before-and-after sheets, 7 every-screen sheets.
- [x] The winner's branch has no working files.
  - Proof: `git diff --name-status origin/main` adds 9 files, all part of the app or its checks: morph.tsx and morph.css (how icons fill), icon-tap.ts (a quick tap still fills them), theme-choice.tsx, theme.ts and theme-script.ts (light or dark), card-motion.ts (the card and its pin), post-check.tsx (the safety tip before posting, on phones), seen-behind.mjs (reads painted colours for the accessibility check). No icepik-looks/, no vercel.json.
- [x] The branch is pushed, and its preview link and every new or changed text are ready for the report.
  - Proof: `git ls-remote` shows ca05639; preview: https://icepik-9w1exyfii-jawir3.vercel.app

### Not tested
- A real iPhone: the blur, VoiceOver, the keyboard, and the setup's Alerts step. In the WebKit test browser the page reloads as soon as the service worker for alerts starts, which closes the setup. origin/main does the same there, and the app has no code that reloads, so it is most likely the test browser.
- The CAPTCHA in light mode: the test build never shows it.

### To know
- The desktop card keeps growing out of its pin (the owner compared it with a slide from the right, 23 December).
- Found in the last round of checks: "Post sighting" pressed at the very moment a photo was ready did nothing. It was so on main too. Fixed, with a check in photo-flows (91 of 91).
- The glossary for Spanish and Indonesian has plainer words and the new texts of this branch: [nthanvii/icepik#33](https://github.com/nthanvii/icepik/pull/33).
- Two hints moved from inside their box to a line under it, on the owner's word (22 December): `map.naming.placeholder` and `report.locationPlaceholder`. The words are the same. See the end of fixes.md.
- After the checklist, the owner saw a dot in the middle of the filled round icons. The growing stroke went past the middle of the circle. Fixed for Person, Locate, Information, Search and Light or dark. `tools/icon-holes.mjs` measures all 27 filling icons: 0 with a hole, in Chromium and WebKit.
- On 22 December a WebKit check loaded real CARTO map tiles for a moment: once the service worker runs, WebKit goes round the stand-in map. `tools/lib/open.mjs` now cuts the test browsers off from everything but this machine.
