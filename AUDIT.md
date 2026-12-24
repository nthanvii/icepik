# Audit: make ICEPik faster, then easier to change

The full record of this work. The owner reads this file instead of the code, so every problem found is in it. A new session continues from the first open step below.

## Steps

- [x] 1. Look at the other open work (below, "Open work")
- [x] 2. Create `refactor/audit` from `origin/main` and merge the approved layout baseline
- [ ] 3. Write `scripts/measure-speed.mjs` and record the baseline
- [ ] 4. Audit the code, one area at a time
- [ ] 5. Checkpoint 1: the owner says which items to do
- [ ] 6. Stage 1, loading, on `refactor/1-loading`
- [ ] 7. Stage 2, the map, on `refactor/2-map`
- [ ] 8. Stage 3, the rest, on `refactor/3-rest`

## Start

- `refactor/audit` starts at `origin/main` = `0b2af950e382c37f54c1ae0d40db930be65e4d8a` (24 December 2026), the same commit the brief's starting numbers were measured at. So no other work has changed the app since.
- `origin/layout-baseline-redesign` (`8dd61cb`, pull request 35) is merged in at `39bd346`. It changes only `scripts/layout-baseline.json`.

## Open work

Looked at on 24 December 2026.

| Branch | What it holds | The app's code |
|---|---|---|
| `distance-units` | Merged as pull request 36. Its files say the same as `main`, apart from the later contrast fixes of pull request 37. | Nothing unmerged |
| `layout-baseline-redesign` (pull request 35, open) | The layout baseline after the redesign | None. Merged into this branch |
| `i18n-glossary` (pull request 33, open) | The glossary, and changes to `messages/en.json`, its notes, `docs/translation.md` and `scripts/i18n/` | None. These are all translators' files |
| `claude/clever-heisenberg-qtz1hp` | The same commit as `main` | None |
| `deslop/notes`, `look/notes` | Notes only: ignored, never merged | None |

No unmerged branch changes the app's code, so no item overlaps with open work today.

**Translation** (`npm run i18n:status`): 945 English texts. Spanish (`es`) has 0 of 945 and Indonesian (`id`) 0 of 919. There is no glossary on `main` yet. Both languages are switched off and have no file. Stage 3 waits until both are complete.

## Areas read

Each area was read in full by a new agent, then a second agent opened every place its findings name and tried to refute them, and then I opened the places again before the findings came here. The files read are at the end of each area.

| Area | Read | Checked |
|---|---|---|
| 1. Loading and the app's shell | yes | yes |
| 2. The map screen | | |
| 3. The map itself | | |
| 4. Reports and photos | | |
| 5. Accounts and Settings | | |
| 6. The setup and small parts | | |
| 7. Alerts | | |
| 8. Styles | | |
| 9. The database | | |

# Findings

Groups: A speed and refactors, B behavior changes, C bugs. Stages: 1 loading, 2 the map, 3 the rest.

## Area 1: Loading and the app's shell

### Facts (area 1)


- Files of the terms screen (measure-speed's own run, with headers): page 5.5 KB, font 32.5, CSS 3.5 + 25.1, JavaScript 316 in 9 files (Next.js and React about 150, the app's chunk `0-~w7n7l3mrvg.js` 166), the wide logo 53.6, `/icon.svg` 139.2 because the local server sends it uncompressed. Sum 575.5.
- The app's chunk, compressed, cut into slices again for this check: Supabase about 60 KB (auth 29, realtime 16, storage with its Iceberg client 7.5, postgrest 5.5, functions 1.5, @supabase/ssr 2.4), a copy of Node's Buffer 7, messages/en.json 21, next/image about 5, everything else (map-app, Settings, setup, alerts, photos, report and so on) about 70.
- Leaflet, MapLibre and lib/service-area.json are not in it: they are `import()`ed (sightings-map.tsx:318 and :527, map-app.tsx:164, leaflet.ts:27-31).
- A returning visit downloads no logo on a phone: the rail's two logos are `loading="lazy"` and hidden there (map-app.tsx:2042-2043, brand-logo.tsx:13), and the measured return run lists no logo file. The brief's lead "the hidden logo (22 KB) can wait" is already solved.
- The build's loader never asks twice for a file that failed (`turbopack-*.js`: `if(r.loadingStarted)return r.promise`, `onerror=()=>{r.reject()}`, and nothing removes the kept promise). After one failure, every later `import()` of that file fails at once, without a request, until the page is reloaded. This matters for 1.1, 1.2 and 1.13.

### 1.1 The terms screen downloads the whole app
- Group: A. Stage: 1. Risk: high. Effort: large. Recommend: yes.
- Where: app/_components/icepik-app.tsx:9 (`import { MapApp } from "./map-app"`) and :27. Everything below follows from this one static import:
  - map-app.tsx pulls in lib/supabase/client.ts (about 60 KB compressed, plus a 7 KB Buffer copy, see 1.8), settings-dialog.tsx (with account-recovery.tsx, alerts-settings.tsx, hold-button.tsx, theme-choice.tsx, units-choice.tsx, settings-tabs.tsx, split-view.tsx), setup-screen.tsx, report-form.tsx (with post-check.tsx and photo-picker.tsx, photo-cover.tsx, photo-viewer.tsx), sighting-card.tsx (with sighting-photos.tsx), sightings-map.tsx, map-pins.ts, rights-resources.tsx, account-starter.tsx (with captcha.tsx), profile-menu.tsx, lib/alerts/client.ts (with idb.ts, strings.ts) and upkeep.ts, lib/pinnable.ts, lib/photos.ts, lib/jpeg.ts.
  - The terms need only: icepik-app, consent-screen, policy, brand-logo, demo-context, lava-lamp (two icons of icons.tsx, and morph.tsx), lib/device-storage.ts (with push-cells.ts), lib/theme.ts, theme-script.ts, lib/icon-tap.ts, lib/i18n/react.tsx, core.ts, languages.ts, pick.ts, and 47 of the 945 texts (1.4).
- Problem: the chunk that holds all this is 594 KB, 166 KB compressed, of the terms screen's 316 KB of JavaScript. Without it about 150 KB is left, which is Next.js and React.
- Fix: load map-app.tsx with `import()` from icepik-app.tsx. On its own that makes the map later (the brief's trial: first pin after 4.3 s instead of 3.7, and 2.1 s after "I agree"), so it goes together with 1.2 and with an early start for returning people: ask for the map's code when icepik-app.tsx is first evaluated and `icepik.policy-version` equals POLICY_VERSION, not in an effect after hydration. Even then the request starts one step later than today, so measure it.
  A chunk that fails to load (weak connection, new deployment) needs an answer. Calling `import()` again can't help, because the build's loader keeps the failure (see "Facts"): only reloading the page asks again. That loses nothing here, since the agreement is already stored and nothing has been typed yet. So say what happened and give a button that reloads. Two existing texts fit: `error.listLoadFailed` ("Check your connection, then try again.") and `map.list.retry` ("Try again").
- Gain: about 135 KB less JavaScript on the terms screen, 0.7 s at 1.6 Mbps, plus the time to parse and run it.
- Checks: every flow script passes the terms first (`agree()` in setup-flows.mjs and alerts-flows.mjs, the same steps in photo-flows.mjs, recovery-flows.mjs and capture-layout.mjs, `passConsent()` in scripts/lib/app-states.mjs). None covers a chunk that fails to load: add one.

### 1.2 Load the map's code while the person reads the terms (already approved)
- Group: A (approved by the owner). Stage: 1. Risk: medium. Effort: small, once 1.1 is done. Recommend: yes.
- Where: app/_components/consent-screen.tsx (start it there, once the terms are painted and "I agree" reacts), app/_components/icepik-app.tsx.
- Problem: once 1.1 is done, the person would wait for the code after "I agree".
- Fix: after the consent screen has painted, `import()` one after the other, each when the browser is idle: map-app, ./leaflet, lib/service-area, then, only where the browser has WebGL2, maplibre-gl with its bridge and stylesheet.
  - `import()` also runs a module's top level. For the app's own modules that is only constants, sets and maps: no request, storage or client (searched again; the one exception, lib/alerts/client.ts:644, is for `next dev` only). maplibre-gl was imported in Node with stand-ins for the browser's functions: it starts no worker and sends no request, but it cost 66 ms on this machine, so several times that on a slow phone. Hence one at a time and only when idle, so that scrolling the terms doesn't stutter. Check the top level of the modules again after the split.
  - MapLibre's worker file (519 KB, 147 KB compressed) is not fetched by `import()`, only when a map starts. A plain low-priority `fetch` of its address covers it (area 3 lists this as 3.7).
  - If one of these downloads fails while the person reads, the loader keeps the failure, and the map fails at once after "I agree". So this needs the reload answer of 1.1 too, and the same for Leaflet and the outline (area 3, 3.10).
- Also change, because they say the terms show before anything loads: README.md:93; docs/database-handoff.md:755; the comments in consent-screen.tsx:11 ("Shown before anything else loads"), policy.tsx:9 ("shown before anything else loads"; a comment, not the policy's text) and globals.css:2552 ("terms and privacy before anything loads"). These say the outline loads once the map has started: README.md:151, lib/service-area.ts:17, map-app.tsx:161-162, sightings-map.tsx:524-525. What stays true: no sign-in, map tiles, CAPTCHA or other service.
- Checks: none for this rule. alerts-flows.mjs:550 only checks that there is no service worker and no alerts database before consent. Add to scripts/setup-flows.mjs: before "I agree", every request goes to the app's own address, there is no `<link rel="preconnect">` or `dns-prefetch`, and no POST (`photosAvailable` would be one). The script already collects `requestUrls` (setup-flows.mjs:109 and :190).

### 1.3 The terms are drawn only after all the code has run
- Group: A. Stage: 1. Risk: high. Effort: medium. Recommend: yes.
- Where: app/_components/icepik-app.tsx:25 (`if (accepted === undefined || !languageReady) screen = <div className="splash" aria-busy="true" />`); lib/device-storage.ts:95-101 (`useStored`, `() => undefined` on the server).
- Problem: the server sends an empty splash. The words, the button and the logo exist only after 9 script files have arrived and run, and the logo is requested only then: page, then scripts, then logo, each waiting for the one before.
- Fix: draw `ConsentScreen` on the server and hide it before the first paint for people who agreed to this version, with a small addition to the inline script of lib/theme-script.ts (it already reads localStorage in a try/catch, and layout.tsx:79 gives it the nonce). What has to be right:
  1. Light mode. `useTheme()` answers "dark" on the server (lib/theme.ts:46), so brand-logo.tsx:31 would send the light lettering, download it, then swap. Render both logos and let CSS on `[data-theme]` show one, both with `loading="lazy"`, because a hidden lazy image is not downloaded (brand-logo.tsx:12-13). A lazy image that does show starts only after the first layout, a little later than an ordinary one, so measure it. The two `<source>`s for forced colours stay.
  2. People who must agree again. `updated` (icepik-app.tsx:26) picks between `consent.titleUpdated` and `consent.titleFirst`; the server cannot know. Render both titles and let the inline script choose, or the h1 changes under a screen reader.
  3. A person who already agreed: the inline script must compare with POLICY_VERSION. It lives in policy.tsx:3, which imports React hooks, so the server's layout.tsx can't use it from there. Move the constant to a file without React, as theme-script.ts did for the theme. Use the same comparison as 1.16.
  4. Language. `useActiveLanguage()` gives English for the server and for hydration (react.tsx:68, `englishLanguage`), and core.ts:32 keeps the active language in one variable per process. The server answers many people at once, so it must never call `activate()`: pass the language and its texts down as props or context. When the phone's choice (`icepik.language`, then `navigator.languages`) differs from the Accept-Language guess, hide the terms until the right texts are there, as today, rather than show the wrong language first.
  5. Moving background. `useBackgroundMotion()` is true on the server (device-storage.ts:156, `!== "off"`), so somebody who switched it off in Settings and must agree again would see it move, with a pause button, until the code runs. The inline script has to cover this too.
  6. Blocked storage: the script's catch means "not agreed": the terms show, and "I agree" gives `error.siteDataBlocked` as today.
  7. /demo shows the extra paragraph `demo.about`; `demo` comes from the page (app/demo/page.tsx:19), so the server knows it.
  8. The button. `readToEnd` starts false (consent-screen.tsx:19), so on a screen where all the terms fit, "Scroll to the end…" shows until the code runs and then goes, which moves the card. Check it at 1280x800 and larger.
  9. "I agree" does nothing before the code runs. It already is `aria-disabled` then, so this is honest; a scroll to the end before hydration is caught when the observer starts.
  10. The mark that hides the terms must go away again. "Clear this device" (settings-dialog.tsx:1277) and a storage change from another tab bring the terms back without a new page. If the mark set by the inline script is still on `<html>` then, the terms stay hidden and the screen is empty. Remove it as soon as the shell has decided what to show.
  11. Returning people get the terms in the page too (about 10 KB of text, 4 KB compressed) and React attaches to them only to throw them away. Measure the return visit for this.
- Scripts that change: `waitForLanguage` in scripts/lib/app-states.mjs:59-64 treats "no .splash" as "the screen is final", which would be true before the code has run. It needs another sign, for example an attribute the shell sets when it is ready. capture-layout.mjs:505-506 records the `consent` state as soon as `.consent-card` exists, so it has to wait for the same sign. The comment in scripts/i18n/visit.mjs:3 says the same, but that folder belongs to the translators until stage 3. Comments that change: core.ts:30-31, theme.ts:43-44, react.tsx:4-6.
- Gain: in the brief's trial the terms were visible after 1.1 s instead of 2.6, together with 1.1 and smaller logos.
- Checks: setup-flows.mjs "Light or dark" (first frame), capture-layout.mjs and a11y-audit.mjs state `consent`. Nothing covers items 2, 4, 5, 6 and 10: add checks to setup-flows.mjs.

### 1.4 Every text of the app is downloaded to show the terms
- Group: A. Stage: 1 (no change to messages/). Risk: medium. Effort: medium. Recommend: yes.
- Where: lib/i18n/core.ts:10 (`import en from "@/messages/en.json"`), imported by lib/i18n/react.tsx:10-23 and so by every component with `useT()`.
- Problem: 945 texts, 74 KB in the chunk, 21.0 KB compressed. The terms screen uses 47 of them at most (`policy.*`, `consent.*`, `lava.*`, `error.siteDataBlocked`, `error.consentScrollFirst`, `demo.about`, `page.*`, `meta.*`): 10.8 KB, 4.2 KB compressed. Splitting map-app.tsx (1.1) does not help here, because consent-screen.tsx needs `useT()`.
- Fix: keep the `en.json` import out of what the consent screen imports. app/page.tsx and app/demo/page.tsx (server) pick the terms' texts out of the language's file and hand them to the shell; the map's bundle brings the full English file and registers it. Every fallback to `EN` has to move with it: core.ts:13, :28, :67 and :77, react.tsx:57 and :97. The type `MessageKey` stays as it is (`import type`). messages/ and languages.ts do not change.
- Gain: about 17 KB, 0.08 s. It is needed: after 1.1 and 1.5 to 1.7, the estimate for the terms screen is 5 to 10 KB page, 32.5 font, 28.6 CSS, about 165 JavaScript, 27 logo and 3 to 5 icon, so 261 to 268 KB against the target of 275.
- Checks: `npm run i18n:check` for the texts themselves; a11y-audit.mjs and capture-layout.mjs state `consent`.

### 1.5 The four logos are 146 KB each, drawn in 2,446 units for a picture of 160 to 240 px
- Group: A. Stage: 1. Risk: low. Effort: small. Recommend: yes.
- Where and what each is for: public/brand/icepik-logo.svg (147,074 bytes, 53.3 KB compressed; wide, light lettering: the terms, Log in, Save account, recovery, the upright-tablet bar), icepik-logo-dark-text.svg (146,849 / 53.2; the same in light mode), icepik-logo-tall.svg (146,225 / 53.0; the rail on desktop and on tablets on their side), icepik-logo-tall-dark-text.svg (146,002 / 52.8; the same in light mode). Used only through app/_components/brand-logo.tsx.
- Problem: each has 308 paths with about 28,900 numbers that carry one decimal, and no embedded picture. 94% of the file is path data. The widest the logo is shown is 15rem, 240 px, on phones over Log in and Save account (globals.css:5694, `width: min(15rem, 62vw)`); it is 12rem above those forms on larger screens (:5647) and 10rem on the terms (:2578). At 240 px one unit of the drawing is 0.1 px, so the decimal is a hundredth of a pixel.
- Fix: rewrite the path data without decimals, with a tool that corrects the rounding error along each path (the paths are relative, so plain rounding adds up and shifts shapes). The first auditor's script, run again for this check, gives for the wide logo:
  - whole units: 92.4 KB, 32.6 KB compressed
  - half the drawing size, whole units (one unit is 0.2 px at 240 px, so a point moves by at most 0.1 px, a third of a dot on a 3x phone): 85.1 KB, 26.6 KB compressed
  - a quarter (one unit 0.4 px, more than one dot on a 3x phone, so it may show): 79.1 KB, 21.0 KB compressed
  Take half size. The script scales only the path data, so everything else has to follow: the viewBox, the mask's box (0 0 1200 1200), the camera group's `translate(294.7 359.0)` and the two `stroke-width`s. Wrapping the drawing in `scale(2)` does this in one place. Keep the ids. A picture instead of a drawing (24.5 KB as WebP at 480 px, 720 px needed for a 3x phone at 240 px) is no smaller and not sharp when zoomed in, so stay with SVG. Do it with a script outside the repository and say so. design/logos/ keeps the originals; the table in design/logos/README.md says these files are copied from there, so change that.
- Gain: 27 KB on the first visit, 0.13 s.
- Checks: capture-layout.mjs measures the logo's box, not its picture. Compare the drawn pixels old and new at 160, 192 and 240 px, at 1x, 2x and 3x, in both modes, in a scratch folder.

### 1.6 The tab icon is a 139 KB drawing, and it is downloaded on every visit
- Group: A. Stage: 1. Risk: low. Effort: small. Recommend: yes.
- Where: app/icon.svg (138,893 bytes, 50.0 KB compressed, 306 paths, one decimal, 1209x1190). Next.js puts it in the page as `/icon.svg?<hash>` with `sizes="any"`, and the measured browser took it, not app/favicon.ico (8,526 bytes; 16, 32 and 48 px).
- Problem: the browser downloads it to draw 16 to 32 px. The local server sends it uncompressed (139.2 KB measured). Next.js serves it with `public, max-age=0, must-revalidate` (`.next/server/app/icon.svg.meta`), so it is asked for on every visit: the trial run with a full cache (try1.json, `cachedKb`) still downloaded 150.6 KB. Without the icon's 139.2 KB, 11.4 KB are left, which fits the page and its data. That run has no list of files, so this is worked out, not seen. The live host may compress it or answer "not changed"; that can't be seen from here.
- Fix: replace app/icon.svg with app/icon.png made from the same drawing. Sizes from the first auditor's trial, not repeated: 64 px 5.1 KB as a plain PNG and 3.3 KB with a palette, 96 px 10.9 and 4.8 KB. Take 96 px with a palette, because browsers also show the icon larger, for example among shortcuts and bookmarks. Deletes app/icon.svg, adds app/icon.png. If scripts/render-icons.mjs should draw it, it needs more than an entry in `ICONS`: another source (`icepik_icon-faithful.svg`, without the white backing) and a transparent page, as its badge has. design/logos/README.md:38 and :44 name icon.svg. Nothing else in the code uses it; scripts/measure-speed.mjs already matches both names.
- Gain: about 134 KB locally, about 45 KB where the host compresses it, on the first visit, and up to that again on later visits.
- Checks: none. Look at the tab at 1x and 2x in light and dark browser windows.

### 1.7 next/image is downloaded to draw an SVG it does not touch
- Group: A. Stage: 1. Risk: low. Effort: small. Recommend: yes.
- Where: app/_components/brand-logo.tsx:1, 27-31, 37 (`getImageProps`). The only use of next/image in the app.
- Problem: Next.js never optimises an `.svg` (next/dist/shared/lib/get-img-props.js:278 sets `unoptimized`), so the call returns the file's own address and size. For that the client part of next/image is in the bundle, with its `Image` component: about ten small modules, 14 KB, about 5 KB compressed.
- Fix: use the imported file directly: `<source srcSet={darkText.src}>` and `<img src={file.src} width={file.width} height={file.height} loading={loading} decoding="async" alt="ICEPik">`. No eslint comment is needed: the rule `no-img-element` skips an `<img>` inside `<picture>`. `getImageProps` also sets `style="color:transparent"`; keep it, so a missing logo looks as it does now. The comment at :37 goes.
- Gain: about 5 KB, 0.03 s.
- Checks: capture-layout.mjs (`brand-logo`, `consent-logo`, `auth-logo`), npm run lint.

### 1.8 The browser gets Supabase's file storage client and a Buffer copy it never uses
- Group: A. Stage: 2 (it moves to the map's code with 1.1, and delays the first pin there). Risk: medium. Effort: medium. Recommend: try it, and keep it only if it can be done without a patch to a package.
- Where: lib/supabase/client.ts:1 and 14 (`createBrowserClient` of @supabase/ssr, which always builds the full supabase-js client).
- Problem: the browser uses sign-in, four tables, `rpc()` and one realtime channel (use-live-sightings.ts:84, use-my-activity.ts:25-27, settings-dialog.tsx, account-recovery.tsx). No browser code calls `.storage` or `.functions`: photos go through app/actions/photos.ts. In the bundle, storage-js with its Iceberg client is about 7 KB compressed and functions-js 1.5. Line 1630 of storage-js/dist/index.mjs mentions `Buffer`, the only place in the packages the browser gets, and because of it Turbopack adds a 22.5 KB (7 KB compressed) copy of Node's Buffer.
- Fix: first try `turbopack.resolveAlias` in next.config.ts to give the browser, and only the browser, an empty `buffer` (proxy.ts:42 uses Buffer on the server). Then, if that works, a stand-in for storage-js. The larger lead in the brief, not needing Supabase for the first pins at all, belongs to area 2.
- Gain: 7 KB for the Buffer copy, about 15 KB in all, so 0.03 to 0.08 s on the first pin.
- Checks: all flow scripts sign in through this client.

### 1.9 The font is fetched ahead of the code
- Group: A. Stage: 1. Risk: low. Effort: small. Recommend: only if measuring shows a gain and the change of font isn't noticeable.
- Where: app/layout.tsx:12-15 (`Outfit({ variable, subsets: ["latin"] })`).
- Problem: next/font preloads the 32.5 KB file by default, so it shares the line with the scripts and styles. It blocks nothing by itself: the font is `font-display: swap` with a size-adjusted stand-in, so text shows without it. The `latin` part has every letter Spanish and Indonesian use, so no second file is needed for them (the `latin-ext` file in the build is not preloaded).
- Fix: `preload: false`. The browser then asks for it when the styles have arrived and text needs it. With 1.3 the terms' text exists early, so people would see the stand-in font, and then the change, for longer than now. How the text looks must stay: judge it on the recorded video, and leave this item if the change can be seen.
- Gain: up to 0.16 s on the terms and on the first pin.
- Checks: capture-layout.mjs, but it does not wait for the font (no `document.fonts` in it, unlike scripts/i18n/visit.mjs), so a later font could make its comparison unsteady. If it does, leave this item.

### 1.10 The page itself waits for Supabase's sign-in service, 25 seconds or more during an outage
- Group: B (it changes when and how often the server contacts Supabase). Stage: 1. Risk: high. Effort: medium. Recommend: yes for a limit during an outage, no for removing the call.
- Where: lib/supabase/proxy.ts:40 (`await supabase.auth.getClaims()` in `updateSession`), called for every page by proxy.ts:51.
- Problem: a person with an account gets no byte of the page until this returns. An access token lasts an hour by default, and auth-js renews it from 90 seconds before that, so most return visits first renew it. When the service can't be reached, auth-js tries again with growing pauses until 30 seconds are nearly used up. The first auditor measured it with the app's packages, an expired session and a network that fails at once: 25.4 seconds and 8 requests before `getClaims()` returned, which is what the code adds up to. If the service accepts connections but doesn't answer, it can take longer, because auth-js sets no time limit on a request. To make it happen: have an account, wait an hour, open ICEPik while Supabase's auth is down. What a person sees: an empty tab, or the host's own time-out page. Know Your Rights, which needs no server, can't be opened either. People without an account are not affected (no cookie, no request).
- Fix: for page views (GET), stop waiting after the first failed try, or after a few seconds without an answer, and answer the page without a renewed session; the browser's own client renews it later. Three things to get right, because a mistake here loses accounts, and an unsaved account can't be recovered:
  1. Once the page has been answered, no further try may leave the server. A try that succeeds then exchanges the refresh token for a new one, and no cookie carries the new one to the phone. Make later requests of that client fail like a lost connection.
  2. Don't answer a try with a made-up error of another kind: auth-js deletes an expired session on any error that isn't a failed connection (`_callRefreshToken`).
  3. Don't drop the renewal itself: it is what sets the account's cookie from the server (see "For other areas" on Safari).
- Checks: none. scripts/mock-supabase.mjs would need two switches: a session whose access token has expired, and `/auth/v1/token` not answering (its POST /__mock/expire ends sightings, not sessions). Then check in recovery-flows.mjs that the page answers within a few seconds and the account is still there afterwards.

### 1.11 A change of language throws away what is open
- Group: C. Stage: 1, because react.tsx is changed there anyway; it must be done before Spanish or Indonesian is switched on. Risk: low. Effort: small. Recommend: yes.
- Where: lib/i18n/react.tsx:160 (`return wantedKey !== undefined && wantedKey === appliedKey`, `useLanguageSetup`) and app/_components/icepik-app.tsx:25.
- Problem: as soon as another language is wanted, this is false until its file has loaded and been applied, even when the file is already there, so the shell replaces `<MapApp />` with the splash and React removes the whole map screen. Everything in it is gone: the open dialog, a half-written report with its photos, the search, the map's position, the live connection. It happens when a language is picked in ICEPik (`rememberLanguage`, waiting for the language picker), when it is picked in another tab, and when the phone's language changes while ICEPik is open (`languagechange`, react.tsx:90). The code elsewhere expects the opposite: sightings-map.tsx:163 "redraw them when the language changes" and :873 "Only a new result moves the map, not a redraw for a new language".
- How to see it: only English is enabled today, so nobody can meet it yet. Use a build with NEXT_PUBLIC_I18N_DEV=1 and `en-XA` (`npm run i18n:pseudo` first): open the report form, type, then in a second tab set `icepik.language` to `en-XA`. The form is gone.
- Fix: the splash only until the first language is in place. After that keep the old language on screen until the new file has loaded, then switch.
- Checks: none. Add one to setup-flows.mjs, or to a script that already uses such a build.

### 1.12 In another language, the texts are asked for last
- Group: A. Stage: 1 for the terms, 3 for the rest (loading English like the others touches languages.ts). Risk: medium. Effort: medium. Recommend: yes.
- Where: lib/i18n/react.tsx:140-158 (the file is loaded in an effect), lib/i18n/languages.ts:22 (`load`), app/layout.tsx:70 (the server knows the likely language and uses it only for `<html lang>`, the description, the demo's title and the manifest).
- Problem: the request starts only after all scripts have arrived, run and hydrated, and the splash stays until it is answered. There is no limit: on a stalled connection the screen stays empty. English is downloaded as well, 21 KB that Spanish and Indonesian readers never see once their file is complete, because core.ts:67 and react.tsx:57 fall back to it key by key.
- Fix: with 1.3 and 1.4, the server puts the terms' texts of the guessed language into the page, so the terms wait for no second file. For the map screen: start loading the language's file at the same moment as the map's code (1.1, 1.2), not in an effect. In stage 3, once `npm run i18n:check` guarantees complete files: load English like the other languages, so each phone downloads one language.
- Gain: the 0.25 s and 22 KB in the brief on the terms; 21 KB more for the map in stage 3.
- Checks: measure-speed.mjs with a stand-in language.

### 1.13 A language file that fails to load leaves English for the whole visit
- Group: C. Stage: 3 (nothing to load until the languages are there, and the fix touches languages.ts). Risk: low. Effort: small to medium. Recommend: yes.
- Where: lib/i18n/react.tsx:147-154 (`useLanguageSetup`): `const lang = messages ? wanted : DEFAULT_LANG; appliedKey = wantedKey;`, and the `load` lines of lib/i18n/languages.ts.
- Problem: falling back to English is meant (comment at :109), but nothing ever tries again, for two reasons. The wanted language is marked as applied, so the effect does nothing more, also not when the connection is back or the person picks the same language again. And `load` is an `import()`, whose failure the build's loader keeps, so even a second call would fail at once without a request until the page is reloaded (see "Facts"). The person sees English, while the picker would show their language as chosen. To make it happen, once a language is on: block its file, open ICEPik, unblock it. It stays English until a reload.
- Fix: load the language's file in a way that can be asked for again, for example as a static file with `fetch`, remember the failure apart from `appliedKey`, and try again on the browser's `online` event and when the language is picked. Without the change to `load`, trying again does nothing.
- Checks: none.

### 1.14 A crash in any part takes the whole screen away
- Group: B (new visible screen and texts in messages/). Stage: 3. Risk: low. Effort: medium. Recommend: yes.
- Where: missing app/error.tsx and app/global-error.tsx; no error boundary anywhere in app/ or lib/.
- Problem: when a component throws while drawing, React removes the page, and Next.js shows its own (node_modules/next/dist/client/components/builtin/global-error.js): "This page couldn't load", "Reload to try again, or go back." with "Reload" and "Back". It is in English whatever the language, doesn't follow the light or dark mode chosen in ICEPik, and "Back" goes back in the browser's history, which can leave the site. One faulty report card, photo or dialog is enough, and a half-written report is lost. If the cause is in the data (one odd row), a reload crashes again and the map stays out of reach. An unknown address also gives Next.js's own English page (no app/not-found.tsx).
- Fix: app/error.tsx with ICEPik's look, one sentence and a retry button (Next 16.2 gives the component `unstable_retry`; see error.md in node_modules/next/dist/docs), app/global-error.tsx for a crash in the layout itself, and one small boundary around the dialog layer and one around the sighting card, so the map survives. They must not log the error's text: it can hold what a person wrote. If the owner wants it before stage 3 without new texts, `error.generic` ("Something went wrong. Please try again.") and `card.tryAgain` ("Try again") exist.
- Checks: none. Add one that makes a component throw (for example a faulty row from mock-supabase.mjs).

### 1.15 If the code does not arrive, the screen stays empty for good
- Group: B (new visible text). Stage: 3. Risk: low. Effort: small. Recommend: yes.
- Where: app/_components/icepik-app.tsx:25 (`<div className="splash" aria-busy="true" />`); no `<noscript>` in app/layout.tsx.
- Problem: the splash has no text and nothing watches whether the scripts load. One script lost on a weak connection leaves a plain page in the background colour without a word, and with JavaScript switched off it is always the dark one, because the script that sets light mode doesn't run either. On a normal visit the splash also shows, silently, until the code has run: about 2.6 seconds on the test phone. A screen reader hears only the page's title. With 1.3 the first visit shows the terms, but the button never starts to work.
- Fix: a `<noscript>` sentence in the layout, and for a script that failed a line with a reload button after a time limit, set by the inline script. The text must be in the language the server picked.
- Checks: none. Block one script in setup-flows.mjs.

### 1.16 After a change of the terms, two open tabs ask in turns
- Group: B (it changes who is asked to agree: a later version already agreed to would count). Stage: 1. Risk: low. Effort: small. Recommend: yes.
- Where: app/_components/icepik-app.tsx:26 (`accepted !== POLICY_VERSION`), lib/device-storage.ts:120-123 (`acceptPolicy`).
- Problem: any other version counts as not agreed, also a newer one. Steps: keep ICEPik open in tab A; a version with new terms goes live; open tab B and agree. The new version is stored, tab A hears it (`storage` event) and replaces its map with the terms screen, titled "Our terms have changed" but showing the old terms, and whatever was open there is lost. Agreeing in tab A stores the old version, and tab B then asks again.
- Fix: the versions are dates (`"2026-12-24"`), so ask only when nothing is stored or the stored date is earlier: `accepted === null || accepted < POLICY_VERSION`. Say in policy.tsx that the version must stay a date in this form. One effect the owner should know: if a release with new terms is ever taken back, people who agreed to the newer terms are not asked again for the older ones. The inline script of 1.3 and the early start of 1.1 must use the same comparison.
- Checks: none. In setup-flows.mjs: set `icepik.policy-version` to a later date and see that the map stays; set an earlier one and see "Our terms have changed".

### 1.17 After "Clear this device" the tab is still called "Settings"
- Group: C. Stage: 3. Risk: low. Effort: small. Recommend: yes.
- Where: app/_components/map-app.tsx:400-402 (`document.title = t(pageTitleKey)`, without a clean-up; the only place that sets it); app/_components/consent-screen.tsx sets no title.
- Problem: Settings, Privacy, Clear this device, hold, confirm: the terms show, and the tab, the history and a screen reader still say "Settings · ICEPik". The same in a second tab that had Know Your Rights open. On /demo, the terms keep the server's title, which is in the language of the Accept-Language header even when the phone's choice differs (only once a second language is on).
- Fix: the consent screen sets the title too, with the existing texts `page.title` and `page.titleDemo`.
- Checks: setup-flows.mjs already runs "Clear this device" (from line 412): add the title there.

### 1.18 Focus is lost when the terms come and go
- Group: C. Stage: 3. Risk: low. Effort: small. Recommend: yes.
- Where: app/_components/consent-screen.tsx:45-50 (`agree`), app/_components/map-app.tsx:1041-1087 (`onDialogChange`: does nothing when no dialog is open at the start) and :771-773 (`finishSetup`).
- Problem: "I agree" removes the button that has focus. On a first visit the setup dialog takes it. For a person who agrees again after a change of the terms, the setup is done and nothing takes focus: a screen reader is left on the bare page and says nothing about the map. The other way too: after "Clear this device" the terms appear without focus. Elsewhere the app takes care of this: a setup that opened by itself puts focus on `#main` when it closes ("Opened by itself, it leaves focus at the start of the map"), and docs/accessibility-checklist.md:31 says of the recovery screens that each one's heading takes focus when it opens.
- Fix: after agreeing without a setup, focus `#main` (it already has `tabIndex={-1}`). When the terms replace the map, focus their heading (tabIndex -1). Not on an ordinary page load.
- Checks: a11y-audit.mjs can't see this. Add to setup-flows.mjs.

### 1.19 The headings of the terms skip a level
- Group: A (nothing visible changes). Stage: 3. Risk: low. Effort: small. Recommend: yes.
- Where: app/_components/policy.tsx:56 and 63 (`<h3>`), shown under the `<h1>` of consent-screen.tsx:56. In Settings (settings-dialog.tsx:281) the same `<h3>`s sit under the dialog's `<h2>`, which is right.
- Problem: on the terms screen a screen reader's list of headings goes from level 1 to level 3, which reads as if a part were missing. This is known: docs/accessibility-checklist.md:514 lists it under "Left as they are", only because that earlier work didn't edit policy.tsx, not because it is wanted. WCAG doesn't forbid it.
- Fix: a `level` prop on PolicyText (h2 on the terms screen), the rules `.policy h3` in globals.css:2630 and 2636 for both levels, and the sentence in the checklist. The policy's words don't change, so no new POLICY_VERSION.
- Checks: capture-layout.mjs state `consent`; a11y-audit.mjs does not check heading levels.

### 1.20 A page the browser fetches ahead of time has no security headers
- Group: B (headers in proxy.ts). Stage: 1. Risk: low. Effort: small. Recommend: yes.
- Where: proxy.ts:78-81 (`missing: [{ key: "next-router-prefetch" }, { key: "purpose", value: "prefetch" }]`).
- Problem: a request with `Purpose: prefetch` skips the whole proxy, so its page comes without the Content-Security-Policy, X-Frame-Options, X-Content-Type-Options, Referrer-Policy, Permissions-Policy, Cross-Origin-Opener-Policy and `Vary: Accept-Language`, and without a refreshed session. The two lines are from the Next.js guide (content-security-policy.md) and are meant for links prefetched by `next/link`, which this app does not use. Chromium browsers have also sent this header when they load a page ahead from the address bar, and then show that very page. That is general knowledge of those browsers, not tested here; newer versions are dropping the header, so how many people it affects is unknown. The page still works without the policy; it only loses the protection. To see the gap against a local build: `curl -sI -H "Purpose: prefetch" http://127.0.0.1:3000/` and compare with the same without the header.
- Fix: delete the `missing` list, and "link prefetches" from the comment above it. No request of the app itself is concerned.
- Checks: alerts-flows.mjs:527-533 checks the headers of `/`. Add the same request with `Purpose: prefetch`.

### 1.21 Number, plural and list formats are built anew for every text
- Group: A. Stage: 2. Risk: low. Effort: small. Recommend: yes. (Area 2 found the same from the list's side; the fix is here.)
- Where: lib/i18n/core.ts:78 (`new Intl.PluralRules`), :85 (`new Intl.NumberFormat`), lib/i18n/format.ts:13 (`toLocaleTimeString` with options), :21, :92 (`new Intl.ListFormat`).
- Problem: every plural text makes two such objects. Every row of the list (`SightingRow`, map-app.tsx:2808) has "5 minutes ago", up to two counts and a joined list, so up to seven objects for each row at each redraw, and the clock of use-live-sightings.ts:169 redraws every 15 seconds. In Node on this machine: making and using one costs about 30 µs (number), 25 (plural), 10 (list) and 80 (time of day); using a kept one costs 0.3 to 4.
- Fix: keep them in a small Map per locale and options inside format.ts, with one function that both files use. core.ts can't import format.ts today without a circle (format.ts imports core.ts), so the Map goes into core.ts or a file of its own.
- Gain: with 200 rows, 20 to 40 ms per redraw on this processor, several times that on a phone.
- Checks: every script that reads the list; `npm run i18n:check` does not cover it.

### 1.22 A hidden logo is downloaded when Settings or the setup opens
- Group: A. Stage: 2. Risk: low. Effort: small. Recommend: yes.
- Where: app/_components/map-app.tsx:2687 and 2735 (`<BrandLogo className="account-logo-image" />` inside `.account-logo`).
- Problem: without `loading="lazy"` a browser downloads a picture even when its box is `display: none`. `.account-logo` is hidden except behind Log in and Save account on large screens (globals.css:5573-5577 and :5645). So the first time a returning person with an empty cache opens Settings, 53 KB is downloaded for nothing. After a first visit the terms have already loaded the same file.
- Fix: `loading="lazy"` on these two, as the rail's logos already have (map-app.tsx:2042-2043). The logos inside the forms (settings-dialog.tsx:881 and 1011, account-recovery.tsx:174, 331, 477 and 548) can stay as they are: they exist only while such a form is open, and then the same file shows anyway. The logo then arrives when Log in or Save account opens, so for that person it can appear a moment after the form; its box keeps its size.
- Gain: 53 KB, or 27 after 1.5, once per empty cache, at the moment Settings opens.
- Checks: capture-layout.mjs (`auth-logo`) for the box; look at the logo above Log in on a large screen.

### 1.23 Tailwind adds classes nobody uses
- Group: A. Stage: 3 (globals.css). Risk: low. Effort: small. Recommend: yes.
- Where: app/globals.css:1 (`@import "tailwindcss"`), package.json (`tailwindcss`, `@tailwindcss/postcss`), postcss.config.mjs.
- Problem: no component uses a Tailwind class (all 32 generated names compared again with every className, class attribute and classList call in app/, lib/ and public/), and the styles use no Tailwind function. The app uses only Tailwind's reset. But Tailwind reads the whole repository, comments and documents too, and makes a class for every word that looks like one: `.container`, `.truncate`, `.lowercase`, `.shadow`, `.ring` and so on, 3.1 KB, with 43 `@property --tw-…` rules (2.6 KB) and a `properties` layer (1.3 KB). They could also start to apply when somebody picks such a word as a class name.
- Fix: `@import "tailwindcss" source(none);`, which keeps the reset and stops the scan. Removing the packages altogether would mean copying the reset into the repository; not worth it.
- Gain: 7.0 KB of CSS, 1.2 KB compressed. Mostly tidiness.
- Checks: capture-layout.mjs, all states.

### 1.24 Duplicates, an unused file and needless exports in lib/
- Group: A. Stage: 3. Risk: low. Effort: small. Recommend: yes.
- Where:
  - lib/i18n/index.ts (6 lines): nothing in app/, lib/, scripts/ or the documents imports it; every file imports core, format, languages, pick or react directly.
  - lib/i18n/react.tsx:56-58 (`rawText`), the same line as core.ts:66-68 (`raw`).
  - lib/i18n/core.ts:52-59: `activate` builds the object that `languageFor` returns.
  - Exported, but used only in their own file: `pluralText` (core.ts:76), `richText` (react.tsx:40), `formatMiles` and `formatMeters` (format.ts:30, 36), `cleanName` and `DEFAULT_ALERT_SETTINGS` (device-storage.ts:299, 323), `supabaseKey`, `isSupabaseConfigured` and `demoSupabaseKey` (lib/supabase/config.ts:4, 10, 16), `DEV_OVERRIDE_KEY` and `PSEUDO_LANG` (dev.ts:15-16).
- Fix: delete lib/i18n/index.ts; export `raw` and use it in react.tsx; `active = languageFor(lang, messages)`; take `export` off the names above.
- Not dead, although nothing calls it: `rememberLanguage` (device-storage.ts:114) waits for the language picker, as its comment says.
- Checks: tsc, lint, `npm run i18n:check`.

### 1.25 Comments and one instruction that no longer match
- Group: A. Stage: 3 (docs/translation.md belongs to the translators). Risk: low. Effort: small. Recommend: yes.
- Where:
  - app/manifest.ts:5-6: "the same as the viewport's theme-color in layout.tsx". There is none there any more (layout.tsx:52-56 explains why), and in light mode the bar is white, while the installed app's start screen stays dark, since a manifest has one colour.
  - proxy.ts:6: one comment line of 143 characters, the rest wrapped at 80.
  - docs/translation.md, "Setting up": the example line for `es` has no `units`, which `LanguageInfo` (languages.ts:17) requires, so copying it stops the build's type check.
  - design/logos/README.md, under the table: "shows the dark-text logo only in high contrast mode with a light theme. Everywhere else the logo sits on a dark background." Since light mode came, brand-logo.tsx:31 shows it there too.
  - package.json:2: the project is still called "nextjs" (package-lock.json carries the name too).
- Checks: none needed.

### 1.26 The account's cookie may also travel over an unencrypted connection
- Group: B (it changes a cookie). Stage: 3. Risk: medium. Effort: small. Recommend: yes, after a look at what the live host sends.
- Where: lib/supabase/client.ts:14-17, lib/supabase/proxy.ts:16-17 and lib/supabase/server.ts:20-21: `cookieOptions` holds at most a name. @supabase/ssr's own defaults (dist/main/utils/constants.js) are path, SameSite=Lax, HttpOnly off and 400 days, without `Secure`.
- Problem: the cookie holds the account's access and refresh token. Without `Secure`, a browser also sends it with a plain `http://` request to the same host. Somebody on the same Wi-Fi who gets the phone to make one such request could read it, act as that account and see which reports and votes are its own. Browsers prevent this once the host has told them to use only https (HSTS). Vercel normally sends that header, but nothing in the repository sets or mentions it, so it can't be confirmed from here. HttpOnly can't be used, because the browser's own client reads the cookie.
- Fix: add `secure: true` to `cookieOptions` in the three places, only on https, so that the checks against `http://127.0.0.1` keep signing in. The name and the content of the cookie stay, so nobody is signed out; existing cookies get the mark when they are next written. First check the live site's answer for `Strict-Transport-Security`: if it is there with a long time, this is a second lock and not urgent.
- Checks: none. All flow scripts sign in through this cookie; add a look at the attribute to recovery-flows.mjs, which needs an https stand-in or a small Node check of the options.

### Looked at and left alone (area 1)

- lib/device-storage.ts: every value read from localStorage is checked before use (types, known choices, JSON in try/catch); damaged values become the defaults. `clearDeviceStorage` covers every key defined in the file, for the map and the demo, and no other file of the app writes to localStorage or sessionStorage.
- Damaged session cookies do not break the page: @supabase/ssr 0.12.7 treats them as absent (the first auditor tried six kinds of damage; not repeated).
- app/globals.css is 25 KB compressed on the terms screen, which needs little of it: area 8. leaflet.css (about 3.5 KB with headers) loads with it in layout.tsx:8; moving it behind globals.css could change which rule wins, for almost no gain.
- Large install icons (icon-512.png 80 KB, maskable-512.png 59 KB) are only downloaded when the app is installed. icon-192.png (23 KB) is also the notification's picture (public/sw.js:20).
- package.json: every dependency is used. `leaflet-providers` for three addresses only, see below. `react-dom` and the `@types` packages are needed by Next.js and tsc.
- next.config.ts, tsconfig.json, eslint.config.mjs, the workflow and its script, lib/features.ts, lib/supabase/config.ts, pick.ts, server.ts, dev.ts, lava-lamp.tsx, theme-script.ts, icon-tap.ts: no problem found beyond the items above. The pause button is rightly hidden with reduced motion (globals.css:5917-5922).
- Secrets: the area's browser code reads only `NEXT_PUBLIC_` values. Nothing in the area's files logs.

### For other areas (area 1)

- Area 5 (accounts), please check first, because it can lose accounts: on a first visit the account's cookie is written by the browser (`document.cookie` in @supabase/ssr, through `createBrowserClient`, lib/supabase/client.ts:14, and `signInAnonymously`, account-starter.tsx:66). Safari limits cookies written by a page's own script to 7 days, whatever date they carry. If that holds here, an iPhone user in Safari who doesn't come back within a week loses an unsaved account, and with it the right to delete their reports. Only a renewal by lib/supabase/proxy.ts writes the cookie from the server, for 400 days, and a later renewal by the open page writes it from the browser again. The code path is confirmed; the limit is general knowledge of Safari, not tested, and no document in the repository mentions it.
- Area 5: two tabs open on the terms. Agreeing in one shows the map in both (`storage` event), and both AccountStarters look for a session at the same moment, find none and sign up (account-starter.tsx:46-66). Possible result: two accounts, the last one kept. The code allows it; not run.
- Area 3: `leaflet-providers` is about 6.8 KB compressed (area 3 measured it; the 8.4 KB chunk also holds `readableLabels`) for three tile addresses and their credits (sightings-map.tsx:353, 354, 360, 421), and it is loaded before the first pin. Writing the three addresses out would save it and a dependency (area 3, 3.6).
- Areas 2 and 3: a failed `import()` is never asked for again by the build's loader, so every "try again" around one has to reload the page (area 3, 3.10; area 2's item on the same `import("./leaflet")` leaves this question open: the answer is that the button must reload).
- Area 2: `photosAvailable(demo)` (map-app.tsx:307, app/actions/photos.ts) sends a server action, a POST to `/`, on every start (1.3 KB in the measured return visit), and each one passes through the session renewal of proxy.ts too.
- Area 7: public/sw.js:26-60 formats numbers and works out distances itself, "Keep in step" with lib/i18n/format.ts:58-67.
- Area 8: the glass card over the moving background on the terms screen (globals.css:5421-5566): four layers of 110vmax with `will-change: transform` behind a `backdrop-filter`.

### Read (area 1)

By the first auditor, in full, and read again in full for this check unless marked: app/layout.tsx 84, app/page.tsx 5, app/demo/page.tsx 20, app/manifest.ts 33, app/_components/icepik-app.tsx 29, consent-screen.tsx 97, policy.tsx 71, brand-logo.tsx 41, demo-context.tsx 21, lava-lamp.tsx 52, lib/theme.ts 66, lib/theme-script.ts 24, lib/i18n/core.ts 97, dev.ts 51, en-xa.d.ts 7 (first auditor only), format.ts 93, index.ts 6, languages.ts 49, pick.ts 38, react.tsx 167, server.ts 26, lib/device-storage.ts 427, lib/features.ts 37, lib/supabase/config.ts 49, lib/supabase/proxy.ts 43, proxy.ts 84, next.config.ts 72, package.json 40, tsconfig.json 34, eslint.config.mjs 20, .github/workflows/update-modern-web-guidance.yml 71, .github/scripts/update-modern-web-guidance.sh 40. Also account-starter.tsx 125, lib/icon-tap.ts 41, lib/supabase/client.ts 35 and server.ts 38. For this check also postcss.config.mjs 7.

By script only (size, compressed size, paths, decimals, dimensions): app/icon.svg, app/favicon.ico, app/apple-icon.png, public/brand/*.svg, public/icons/*.png.

Not opened: .env files, and the files the brief says never to open whole.
