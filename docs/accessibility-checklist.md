# ICEPik accessibility checklist (WCAG 2.2 AA)

The demo at `/demo`, which some of the dated checks below name, was removed on 29 December 2026. The same day `globals.css`, which many of them name, was cut into the files of `app/styles/`.

Checked on 12 November 2026, on the work branch after the style pass (glass cards, lava lamp, field edges). Every line of the owner's checklist is below, in the owner's order, with a status, the evidence and the file or screen it refers to.

**Statuses.** **Pass**: met as it was. **Fixed**: met after a change in this pass. **Not applicable**: nothing in ICEPik that the line is about. **Needs a person**: only a person on a real device can check it; the test script at the end says how. **Not in this pass**: the fix is a new feature or is outside this pass's scope; what it would need is written down.

**How it was checked.** All checks ran against a production build (`next build`, `next start`) and the stand-in database (`scripts/mock-supabase.mjs`, 8 fixture sightings). Map tiles were blocked in every check; the place search and reverse lookup were stubbed. Sizes: 1280×800, 1024×768, 820×1180, 768×1024, 390×844, 360×667 and 844×390, in light and dark mode, plus 320×568 and 320×200 (1280×800 at 400%).

- `npx eslint`: no errors, no warnings.
- axe-core 4.10.3 (downloaded once into a temporary folder outside the repo), rule tags `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, `wcag22a`, `wcag22aa`, 19 screen states × 7 sizes × 2 schemes = 272 runs. See [axe](#axe-results).
- `node scripts/a11y-audit.mjs` (new): contrast on opaque surfaces, target size, reflow at 320 px and text spacing, on 23 screen states at the 7 sizes in both schemes and at the two 320 px sizes (354 states). It runs `scripts/glass-contrast.mjs` for the see-through surfaces.
- `node scripts/glass-contrast.mjs`: 161 of 161 pass.
- `node scripts/capture-layout.mjs --compare`: no differences above 1 px in 188 screen states (baseline commit b6297c7).
- A keyboard-only pass (Tab, Shift+Tab, Enter, Space, Escape, arrows) of every screen at 1280×800 and 390×844, and a scripted check of every fix at those sizes and at 1024×768, 820×1180, 844×390 and 360×667.
- The W3C "Understanding" pages for 2.2.2, 2.4.11, 2.5.7, 2.5.8, 3.3.7 and 3.3.8, read on 12 November 2026.

Nothing was tested with a real screen reader, a real phone or a real user. Those lines say **Needs a person**.

## Account recovery screens (22 November 2026)

The recovery-key screens (`app/_components/account-recovery.tsx`, Settings) use the Log in and Save account layout, so they get the same glass, lamp, focus rings, forced-colors outlines and reduced-motion behaviour. Checked against a production build and the stand-ins (`scripts/mock-supabase.mjs` for the real map and the demo), tiles blocked:

- `node scripts/a11y-audit.mjs`: no failures in 498 screen states (32 states at the 7 sizes in both schemes and at the two 320 px sizes), the nine new recovery states included (forgot, forgot-error, forgot-demo, key, settings-saved, newkey, newkey-error, key-error with what Copy did and the Done message, nokey). The audit now also reaches the report form again (it starts it at a searched place, and the pin-spot check gets a local stand-in tile, `scripts/stand-in-tile.mjs`), which surfaced one older failure, fixed here: with wider text spacing (1.4.12) the report form's "Searched:" name was cut off; it now wraps.
- `node scripts/glass-contrast.mjs`: 181 of 181 pass, with the new items: "Forgot password?" (`#8ec3ee`, 6.40:1 at worst), what Copy did (`--muted`, 4.93:1), the key on `--card` (12.43:1), and the box of "I've stored my recovery key" (white 12.01:1; ticked, `--blue` 3.62:1; `--blue-strong` would have been 2.2:1).
- `node scripts/capture-layout.mjs --compare`: no difference above 1 px in 272 screen states (baseline commit 06c9d67, before any screen changed); 84 new recovery states and the new "Forgot password?" button are listed as new.
- `node scripts/recovery-flows.mjs`: 45 of 45 against the stand-ins, including the key in full at 9 sizes down to 320×200 and the keyboard order of the reset form; the same flows against the demo project, used as a test project, passed too (PLAN.md).
- Forced colors and reduced motion, emulated in Chromium at 1280×800 and 390×844: the key's box, the warning and the buttons keep outlines; the lamp stops (no running animation) with reduced motion and in forced colors; focus rings show on every new control.

What the screens do for keyboard and screen-reader users:

- Each screen's heading takes focus when it opens; Back returns focus to the control that opened it ("Forgot password?", "Make a new recovery key").
- The key field on "Reset your password" is a plain text box named "Recovery key" (its hint is part of its label), so it can be typed, pasted or filled by a password manager; dashes, spaces and capitals don't matter. Errors are tied to the fields with `aria-invalid` and `aria-describedby`; a wrong key marks the username and the key, as the answer is the same for both.
- The key shown once is text, every character in view at every size down to 320 px (it wraps only between its groups of 4), with a Copy button; what Copy did is read from a live region. Done without ticking "I've stored my recovery key" says so and moves focus to the box.
- Closing Settings while a key is on screen (Close, Escape, a click outside) asks first with the browser's own dialog.
- On phones nothing in these screens is under 16 px. The audit now checks this on every phone-size state (in dialogs and pages it's a failure, elsewhere a note): none found anywhere.

**Needs a person:** VoiceOver and TalkBack on the key screen and the key field (T2 below).

## Setup screen (9 December 2026)

The setup (`app/_components/setup-screen.tsx`) opens once after the terms are agreed, and again from Settings ("Open setup", a new last section). It is a dialog in Settings' style, one step at a time: Account, Location, Places, Alerts (not on `/demo`) and a summary. Its Log in and Save account are Settings' own forms, with their lamp, and its Alerts step is Settings' own Alerts screen, with a test alert once alerts are on. "Show where I am" in the Location step hides the setup (its layer is `hidden`, its state kept), centers the map on the person, pops the blue dot out with a "This is your location" label, and brings the setup back after 6 seconds. Checked against a production build and the stand-ins (`scripts/mock-supabase.mjs` for the real map and the demo), tiles blocked, the search stubbed, Playwright's position:

- `node scripts/a11y-audit.mjs`: no failures in 706 screen states, the setup's Location, Places, Alerts (with the test alert), summary and map-preview states, and its Account step with a saved account, included. Its Account step with no saved account and its "Create an account" warnings were then audited on their own (the full run reached them after an account had been saved), with the other setup states again: no failures in 144 states. Notes only: the Places step's Move/Remove buttons are 16.6 px high on desktop and pass by the spacing exception, as in Settings (C).
- `node scripts/glass-contrast.mjs`: 181 of 181 pass. The setup adds no see-through surface: the dialog is solid `--surface`, the label over the dot solid `--surface` with a white edge (as the searched place's label).
- `node scripts/capture-layout.mjs --compare`: no difference above 1 px in 272 screen states (baseline commit 6949055), the same as the unchanged code. The scripts mark the setup as done, so they see the screens as before; the Settings section is below the fold of the captured state.
- `node scripts/setup-flows.mjs` (new): 76 of 76, including: focus in the dialog when it opens and back to the start of the map or to Settings when it closes; Tab never leaving it; each new step's heading taking focus; Escape closing it (and, while the setup is away, bringing it back); focus returning to "Show where I am", "Set on map" or "Add another place" when the setup comes back; the map preview holding while the pointer is on its banner or the keyboard is in it; no animation with reduced motion; no setup text under 16 px and no sideways scroll at 390×844 and 844×390.
- `node scripts/recovery-flows.mjs`: 45 of 45; `node scripts/alerts-flows.mjs`: 124 of 124.
- Forced colors (emulated, 1280×800): the choice cards, the yellow warning, the blue note, the summary rows and the progress bar keep outlines or system colours; the chosen card and the focused card get the system highlight; the dot's label keeps its own colours over the map, which stays light.

What the setup does for keyboard and screen-reader users:

- It's a `role="dialog"` named "Set up ICEPik", with the map, the rail and the skip link `inert` behind it. "Step 2 of 5: Location" is text for screen readers only: it starts the step's heading and describes the dialog. The bar shows it for the eye (`aria-hidden`).
- The account choices are radio buttons in a fieldset; the warnings for the chosen one ("Before you choose …") are tied to it with `aria-describedby`. Location, Places and Alerts say what can go wrong, and Places says everything stays on the device.
- While the setup is away, the banner says in words what the label shows ("The blue dot is where you are. Your location stays on this device.") in a live region, and its "Back to setup" button takes focus. The return after 6 seconds is held while the pointer is on the banner or keyboard focus is in it (2.2.1): keyboard users go back with the button or Escape. Nothing is lost when it returns, and "Show me on the map again" repeats it.
- The dot's pop and the label's rise run only with `prefers-reduced-motion: no-preference`. The map jumps instead of flying with reduced motion.
- Status lines (what "Show where I am" found, what Remove did, the test alert) are live regions.

**Needs a person:** VoiceOver and TalkBack through the whole setup, and the browser's own location prompt over it (T2 below).

## Profile picture, profile menu and Settings sections (14 December 2026)

The owner approved the placement and asked for Settings in tabs, then for a more cohesive design. The account's picture takes the gear's place on the rail's Settings and on the phone's button beside the search, in the same box, so nothing around it moves; the button opens a menu with the account, the picture's choices and Settings' five sections (`profile-avatar.tsx`, `profile-menu.tsx`, `lib/avatar.ts`, `settings-tabs.tsx`). Settings is a two-pane dialog on tablets and desktop (a sidebar of tabs, in the rail's colours, beside the open section) and, on phones, a list of the sections that each open as a page.

How it was checked: a production build against the stand-in, with every request that isn't to this machine sent to a proxy that isn't there, so it fails inside Chromium. Blocking tiles with `page.route()`, as the scripts do, misses the ones MapLibre loads from its web worker, and a DNS rule misses them where the network has its own proxy; some checks in this pass ran that way before this was found, so some map tile requests reached CARTO then (no key, no URL logged).

- A scripted check of the menu and both Settings layouts at 1280×800, 1024×768, 820×1180, 390×844, 320×568 and 844×390: focus on opening and closing, Escape and Tab out of the menu, arrow keys, Home and End in the tabs, Back to the right section, the list and its rows on phones, no sideways scroll, nothing under 16 px on phones, the dialog's size unchanged between tabs: all pass.
- An earlier run of `node scripts/a11y-audit.mjs` on the menu's three states (the silhouette, the pattern, an emoji) found the emoji cut off by its circle with wider text spacing on a sideways phone; the emoji is now sized from its circle and not clipped, and the rerun had no failures. The audit has new states for each Settings section (`settings-places`, `settings-alerts`, `settings-general`, `settings-privacy`) and the menu (`profile`, `profile-saved`, `profile-emoji`).
- The check scripts open Settings through the menu, at the section they need.

What it does for keyboard and screen-reader users:

- The Settings button keeps its name, "Settings", and says whether the menu is open (`aria-expanded`, `aria-controls`). The picture is hidden from screen readers: the button's name and the menu's heading (the username, or "Anonymous account") say whose it is.
- The menu is a non-modal `role="dialog"` named by that heading. Focus moves to its first button. Escape, or Tab past either end, closes it and returns focus to the button; a click or tap outside closes it. What the emoji buttons did is read from a live region.
- Tablets and desktop: the sections are a vertical `tablist` (one Tab stop; arrow keys, Home and End move and show; the open section is the `tabpanel`). Opening Settings from the menu focuses that section's tab. The dialog keeps one size, so moving between tabs moves nothing.
- Phones: the sections are a list of buttons in a `nav`; each opens its page with the heading focused, and "All settings" returns to the list with focus on that section's row. Opening from the menu focuses the section's heading.
- Terms, Clear this device, Delete my account and Alerts open inside their section, and Back returns to the button that opened them, in that section.
- On phones nothing in the menu or Settings is under 16 px. Hover colours only where a pointer can hover, so a tapped row doesn't stay lit.
- No glass: the menu and Settings are solid, like the dialogs. Colours are existing tokens and values: `--rail`, `--card`, `--surface`, `--line`, `--muted`, the rail's own chip (#39587b, icon #7caee6) and the place rows' icon tint. The picture always sits beside its text, so it has no contrast role.

**Needs a person:** VoiceOver and TalkBack on the menu and both Settings layouts (T2 below).

## One look across the app (14 December 2026)

The owner asked for the whole app to have Settings' new design. The map and its buttons are unchanged. Know Your Rights and the setup now use Settings' layout, and Know Your Rights shares one component for it with Settings (`split-view.tsx`):

- On tablets and desktop: a dialog of one fixed size, with a sidebar in the rail's colours.
- On phones: a page with a list, each row opening a page with a way back.

Everything else takes the same pieces:

- Rounded-square icon chips: Settings' sections, Know Your Rights' groups, the setup's steps, the report form's "What did you see?", each report's status, the place rows.
- Rows and switches on `--card`.
- One look for a page's heading and the line under it.
- The setup's account choices have a radio dot.
- The alert card's dividers are 1 px, as on phones.

What it does for keyboard and screen-reader users:

- **Know Your Rights, tablets and desktop:**
  - The four groups are a vertical `tablist`, with one Tab stop. The arrow keys, Home and End move between the groups and show each one.
  - The open group is a `tabpanel` named by its tab.
- **Know Your Rights, phones:**
  - The groups are buttons in a `nav`. Each opens its page with the heading focused.
  - "All topics" returns to the list, with focus on that group's row.
- **The privacy warning** ("Your information isn't protected there") heads every group, so it is always above the links it is about. It was once at the top of one long page.
- **The setup's sidebar** shows where you are; it doesn't move you anywhere:
  - The steps are an ordered list named "Setup steps".
  - The current step has `aria-current="step"`. Each step done is ticked and says "(done)" to screen readers.
  - "Step N of M: …" stays over each step's heading, which still takes focus.
  - Back and Next stay pinned to the bottom of the dialog.
- **Settings' inner pages:** Alerts, Terms, Clear and Delete keep Back pinned to the bottom of the section's pane, not halfway down it.
- **The new icons** are hidden from screen readers. Each sits beside its words.

Contrast fixes found on the way:

- The switch's "on" track was `--blue-strong`, 2.31:1 on its new `--card` row. It is now `--blue`: 3.8:1 on `--card`, 5.1:1 on `--surface`, and the white knob 3.3:1 on it. `glass-contrast.mjs` now measures the switch on both surfaces.
- One of the four identicon tones, `--lava-3`, was 1.8:1 on `--card`. On phones the picture is all the Settings button shows, so it counts. That tone is now `--text`; the others are 3.8:1 to 5.6:1.

Changes to the checks:

- **`a11y-audit.mjs`, scrolling boxes:** the "text spacing cuts off" check now stops at a box that scrolls. Text there can be scrolled into view. It had flagged text in Settings' scrolling pane as cut off by the dialog's rounded corners.
- **`a11y-audit.mjs`, Know Your Rights states:** "rights" is the opening view (the list on phones). "rights-details" opens the first group, from the list on phones. The new "rights-report" is the group where every resource is highlighted.
- **`capture-layout.mjs`:** waits for the new Know Your Rights.
- **`recovery-flows.mjs`:** "Settings shows the saved account" looked for `.settings-section`, a class Settings stopped using in its redesign, so the run stopped there. It now reads the Account section itself (`section[aria-labelledby="account-title"]`).
- **`alerts-flows.mjs`:** after Cancel on the "last opened" warning, focus goes back to the switch one frame later. The check read focus straight after the click, too soon, and found the page body. It now waits up to 3 seconds, as the "Alerts are on" focus check does. If it fails, it says where focus is.

How it was checked: a production build against the stand-in, offline as above (every request not to this machine fails inside Chromium; search and reverse geocoding stubbed).

- A scripted check of Know Your Rights and the setup's sidebar at 1280×800, 390×844 and 320×568: all 27 steps pass. It covered:
  - Know Your Rights' tabs (one Tab stop, arrow keys, End, wrap-around in both directions) and that the pane is named by its tab.
  - The warning heading each group, and the three highlighted complaints.
  - Escape.
  - The setup's steps: current, done, "(done)" read out, the heading focused, Back and Next at the bottom.
  - Phones: the list of four, the group's heading focused, back to the right row, nothing under 16 px, no sideways scroll.
- The earlier check of the profile menu and Settings, rerun after Settings moved to the shared component: all pass.
- `node scripts/glass-contrast.mjs`: 186 of 186 pass.
- `eslint .` and `tsc` are clean.
- `node scripts/a11y-audit.mjs` on every state, at every size, light and dark: 818 screen states, with no contrast, target, reflow or text-spacing failures.
  - Four states need extras to be reached:
    - `alerts-refused`, `alerts-on` and `alerts-last` need a throwaway `NEXT_PUBLIC_VAPID_PUBLIC_KEY` in the build.
    - `forgot-demo` needs the demo's stand-in.
  - Rerun with both: all 64 of those screens pass.
  - Run `alerts-refused` before `alerts-on`, as the full audit does. Listed after it, alerts are already on, so there is no "Turn on alerts" button to press.
- `node scripts/setup-flows.mjs`: 76 of 76 pass.
- `node scripts/recovery-flows.mjs`: 45 of 45 pass, after the fix to the check above.
- `node scripts/alerts-flows.mjs`: 123 of 124 passed. The one failure was the check's timing (fixed above). Its part, `--only screen`, was then rerun: 39 of 39 pass.

**Needs a person:** VoiceOver and TalkBack on Know Your Rights' tabs and list, and on the setup's sidebar (T2 below).

## New terms and layout baseline (14 December 2026)

With the owner's approval, the terms (`app/_components/policy.tsx`, `POLICY_VERSION` `2026-12-14`) now cover the profile picture:
- "What this device keeps" adds whether the setup was finished and the emoji picked as a profile picture.
- A new item says how a saved account's picture is made.
- "Clear this device" names the emoji.

Everyone is asked to agree again.

Also with the owner's approval, `scripts/layout-baseline.json` was re-recorded from commit adbb6ab, the redesign included.

Before re-recording, `capture-layout.mjs --compare` against the old baseline (6949055) showed what moved:
- 480 differences, all inside dialogs (Settings, Know Your Rights, the account and recovery forms) and the alert card's thinner dividers.
- Nothing on the map, the rail or the map's buttons moved.

Changes to the checks:
- **`capture-layout.mjs`, report form:** it now starts the report form at a searched place, as the audit does. The old baseline had only "could not be reached" for that state.
- **`capture-layout.mjs`, CARTO:** it now blocks CARTO with `blockCarto` (`scripts/stand-in-tile.mjs`), as the audit does.

How it was checked:
- The new baseline: 272 screen states, none unreachable. Compared with itself straight after: no differences.
- `node scripts/a11y-audit.mjs --states consent,policy,starter`: no failures in 48 screen states with the new terms.

## Report form on phones, without scrolling (15 December 2026)

The owner chose this from four versions (`app/_components/report-form.tsx`, `app/globals.css`). On desktop and tablets, "Other", the fifth kind, now spans two cards instead of leaving a hole beside it.

On phones:
- **What did you see?** is two kinds to a row, each an icon and a name, with "Other" across the last row. Below 360 px the kinds are one column.
- **The chosen kind's hint** shows under the kinds. Every hint stays in its card, visually hidden, so screen readers hear it with its kind. The line under the kinds is `aria-hidden`, so it isn't read twice.
- **Details** opens when "Add details (optional)" is tapped, and focus goes into the box. Once something is typed, it stays open.
- **Cancel and Post sit side by side**, and the form's spacing is a little tighter.

A 390×844 phone now fits the whole form (it was 386 px too tall). At 360×667 it is 220 px too tall, instead of 647.

How it was checked, against a production build and the stand-ins, offline:
- **A scripted check at 390×844, 360×667, 320×568, 844×390 and 1280×800:** all pass. It covered:
  - It fits at 390×844, with no sideways scroll at any size.
  - On phones no text is under 16 px and every target is at least 44 px.
  - The hint line keeps "ICE" capitalised.
  - "Add details" opens the box with focus in it.
  - "Other" reaches the end of its row.
  - Desktop still shows the details box and no hint line.
- **`node scripts/a11y-audit.mjs --states report-form,report-nearby,report-error`:** no failures.
- **Forced colours (emulated, 390×844):** every card and button keeps an outline, and the chosen kind stays marked. "Add details" got its outline in this change.
- **`capture-layout.mjs --compare`:** only the phone sizes of the report form changed. The baseline was then re-recorded with the owner's approval of this layout.

## Small things (15 December 2026)

Fixes most people won't notice, found by going through every screen. Nothing moves on the page.

**Report form** (`report-form.tsx`, `globals.css`):
- **Empty details fold back on phones.** Details left empty fold back into "Add details (optional)" when focus moves on, and spaces count as empty. They don't fold while the finger that moved focus is still down, so a tap on Post sighting isn't lost to the form shrinking. They don't fold when only the page lost focus either.
- **Enter moves on.** In a count or Location, Enter goes to the next field, and the phone keyboard shows Next. This never happens while an input method is composing a word.
- **Autofill and autocorrect are off.** Counts and Location have autofill off, so a shared phone doesn't offer past report locations. Location isn't autocorrected or spellchecked, because some browsers' enhanced spellcheck sends the text to their servers. The details aren't spellchecked either, for the same reason (since stage 3, 4.24).
- **Counts ignore the mouse wheel.** The wheel no longer changes a focused count while scrolling.
- **The details box grows** with the text, up to about eight lines.
- **The limit is announced.** Screen readers hear when 20 characters or fewer are left, and when none are.

**Phones and the page** (`layout.tsx`, `base.css`, `globals.css`, `map-app.tsx`, `search-box.tsx`, `place-choice.tsx`):
- **Text size holds on rotation.** iOS no longer enlarges text when a phone turns sideways.
- **No numbers become links.** Phone numbers, addresses and dates in sightings no longer turn into links.
- **Scrolling stays put.** Scrolling a list, card or dialog to its end no longer scrolls or pull-to-refreshes the page behind it.
- **Taps don't wait.** Buttons and fields react without the double-tap-to-zoom wait.
- **Fields stay in view.** A focused field in a dialog stops clear of the dialog's edges.
- **The search box:**
  - no autofill, autocorrect or spellcheck;
  - the keyboard shows Search;
  - on touch screens, the keyboard goes down once there are results so it doesn't cover them (with none, it stays up to try again).
- **Escape:**
  - A held key's repeats don't close layer after layer.
  - An Escape that cancels a word being composed (Chinese, Japanese, Korean input) doesn't close the dialog.
- **Naming a saved place:** the name filled in from the search is selected, so typing replaces it. Spellcheck is off, because the hint promises the name stays on the device.

**Sighting card** (`sighting-card.tsx`, `open-card.tsx`, `lib/sightings.ts`, `app/actions/sightings.ts`):
- **Focus stays in the card.** It no longer drops to the page when the card's buttons change (voting, Delete, confirming a delete, the location check). It goes to the button that took the old one's place.
  - While busy, buttons are `aria-disabled` instead of `disabled`, so a focused button keeps focus.
  - "Try again" says "Checking your location…" while it checks.
- **Location turned on later counts.** If location is turned on in the browser while a card is open, the card notices and offers voting.
- **A vanishing card is explained.** When a card's sighting expires or is taken down while the card is open, the notice says "That sighting is no longer on the map." Focus goes back to the pin or row that opened it.
- **Times say "hr".** "2 hr 5 min ago", not "2h 5m": screen readers read "h" as a letter.
- **Line breaks are kept.** A description's line breaks show. Stray spaces at line ends and runs of blank lines are tidied before saving.

**Accounts and saved places** (`settings-dialog.tsx`, `account-recovery.tsx`, `setup-screen.tsx`, `profile-menu.tsx`, `lib/focus.ts`):
- **Errors send the cursor to the field.** After an error the cursor goes to the field to fix, with its text selected, so typing replaces it. For a wrong login that's the password, or the username if that's what's missing. This covers Save account, Log in, Delete my account, Forgot password and Make a new recovery key.
- **No autocorrect on usernames.** Username fields are never autocorrected.
- **Usernames and keys aren't translated.** A browser's page translation leaves them alone (`translate="no"`).
- **The recovery key is guarded on reload.** While it shows, reloading or leaving the page asks first, as closing Settings already did.
- **Focus stays after Remove and Delete.** After Remove or Delete of a saved place, in Settings or in setup, focus goes to the same row ("Set on map") or the next one instead of the page.

How it was checked, against a production build and the stand-ins, offline (tiles blocked, search stubbed):
- **Two scripted checks, at 390×844 by touch and 1280×800 by mouse, with one run on `/demo`:** all pass. They covered:
  - every item above that a script can reach (the expired card by moving the page's clock forward three days);
  - a tap on Post sighting still reaching it while the empty details fold.
- **`node scripts/a11y-audit.mjs`** on the 19 states these touch, at the 7 sizes in both schemes and the two 320 px sizes (282 screen states): no failures. "profile" couldn't be reached when it ran after the account states, an ordering effect of the audit. Run on its own, it had no failures at all 16 sizes. `glass-contrast.mjs`: 186 of 186.
- **Flows:** `setup-flows.mjs` 76 of 76, `recovery-flows.mjs` 45 of 45, `alerts-flows.mjs` 124 of 124.
- **`capture-layout.mjs --compare`:** the first run found two slips, fixed in the next section: the details box's empty height, and "Password for …" splitting onto two lines on Make a new recovery key. After the fixes there are no differences in 272 screen states.
- **`npx eslint`** on the changed files: no problems. **`tsc`:** no new errors.

## Messages and the report form's Escape (15 December 2026)

Asked for by the owner: people found the notice's pause button odd, and Escape could throw away a typed report.

**Messages (notices)** (`notice-box.tsx`, `lib/use-notices.ts`, `settings-dialog.tsx`, `lib/device-storage.ts`, `globals.css`, `policy.tsx`):
- **A close button replaces the pause button.** It's named "Close message", and is 28.5 px on desktop (2.25rem; 2.5.8 asks for 24) and 44 px on tablets and phones. The notice keeps its place and size.
- **Faster ways to close it:**
  - the close button;
  - Escape while focus is in the notice, which closes only the notice and not a dialog under it;
  - a swipe sideways of more than 4rem on a touch screen. A shorter drag puts it back. The swipe has the close button as its one-tap alternative (2.5.1).
  
  If focus was in the notice, it goes back where it was before.
- **WCAG 2.2.1 without a pause button.** A notice still closes by itself after 20 seconds, and the time limit can be stopped in these ways:
  - **Settings → General → "Keep messages until I close them"** turns it off before it's ever met (2.2.1's "Turn off"). It's off by default and kept on this device only. Clear this device forgets it. The terms now name it in "What this device keeps" and in what Clear this device removes, so `POLICY_VERSION` is `2026-12-15` and everyone is asked to agree once more. The owner approved this on 15 December 2026.
  - **A tap or click on the notice** keeps that notice until it's closed or replaced.
  - **Pointing at it, or focus in it,** stops the time while it lasts, as before.
  
  Screen readers hear every notice from the live region, whatever the timer does.

**The report form** (`report-form.tsx`, `reporting.tsx`):
- **Escape asks first.** With anything entered (a kind, a count, an edited location or details), Escape asks "Discard this report? What you entered won't be sent." in the browser's own dialog, as closing Settings does while a recovery key shows. With nothing entered, it closes as before. The form's Cancel and Close buttons are clear choices, so they don't ask. After an error that leaves it open whether the report arrived, it asks "Close this report? It may already be on the map." instead, and once the form is closed, in any way, a notice says that the sighting may not have been posted.
- **The details box's height is restored.** Since the "Small things" change, an empty details box on tablets and phones was one line high instead of three: a later touch-size rule won. On desktop it was 1.5 px taller. It is now the three rows it was, everywhere.

**Labels.** "Password for …" on Delete my account and Make a new recovery key had moved the username onto a line of its own. It's back on one line.

How it was checked, against a production build and the stand-ins, offline:
- **A scripted check (1280×800 by mouse, 390×844 by touch, `/demo` for the notice, the page's clock moved forward):** all pass. It covered every item above:
  - the time limit, untouched, pointed at, clicked and with the switch on;
  - close, Escape and focus going back;
  - a swipe, a short drag and a tap;
  - the switch saving and forgetting;
  - Escape on an empty and a typed report, both answers, and Cancel not asking.
- **The three scripted checks** (this one and the two for "Small things") all pass on the final build.
- **`node scripts/a11y-audit.mjs`** at the 7 sizes in both schemes and the two 320 px sizes: no failures. It covered the terms, policy, home, alert card, the report form and its error and nearby states, Settings' General and Places, the setup's Places, search results, naming a place, profile, Log in and Save account errors, Forgot password's error, the new recovery key screens and Delete my account (384 screen states over two runs). "newkey" was reached in the audit's own order, after "key".
- **Flows:** `setup-flows.mjs` 76 of 76, `recovery-flows.mjs` 45 of 45, `alerts-flows.mjs` 124 of 124.
- **`capture-layout.mjs --compare`:** no differences in 272 screen states (baseline from commit 19d612d), so the baseline wasn't re-recorded.
- **`npx eslint`** on the changed files: no problems. **`tsc`:** no new errors.

## Finishing touches (15 December 2026)

Asked for by the owner: small details that make the app nicer, including animated icons, a squircle profile picture frame, the desktop list's clipped shadow, and the phone's Back button closing Settings. The owner chose the extra items, the word "sightings", and re-recording the layout baseline.

**Back closes what's on top** (`lib/use-back-layers.ts`, `map-app.tsx`, `settings-dialog.tsx`, `rights-resources.tsx`, `setup-screen.tsx`):
- **What it closes.** The phone's Back button or gesture, the installed app's Back and the browser's Back close one layer at a time, in Escape's order: the profile menu, a dialog, the setup, the report form, naming a place, choosing a spot, a card. After those it closes search results and, on phones, the Reports sheet. Only with nothing open does Back leave ICEPik.
- **One view back inside a dialog.** In Settings, Know Your Rights and the setup, Back first goes one view back, like their own Back links:
  - from Log in, Forgot password and the other account views to their section;
  - on phones, from a section opened from "All settings" to that list;
  - from a Know Your Rights topic to the topics;
  - from a setup step to the step before.
  
  Focus goes where the on-screen Back puts it. A Settings section opened from the profile menu closes on Back, because the person never saw a list behind it.
- **It asks first where Escape does.** With a typed report or a recovery key on screen, Back asks first. If the person stays, the entry comes back, so the next Back asks again.
- **How it works.** Each open layer gets a history entry at the same address. The entry holds only a number (how many layers), never an id, place or anything typed, since browsers keep history on disk. Closing a layer any other way (its button, Escape, a tap outside) takes its entry away, so Back never lands on a closed layer.
- **No reloads and no requests.** Each entry keeps Next.js's own history marker, so Back doesn't reload the page. The check recorded no requests to the server on Back.
- **Without a first tap.** Browsers ignore entries added before the first tap or key press, so a setup that opens by itself on a first visit gets its entry after the first tap. Desktop mouse Back buttons also close layers first.

**Keyboard and screen readers:**
- **Search shortcut.** Ctrl+K (Cmd+K on a Mac) focuses the search box on tablets and desktop, but not while a dialog or the profile menu is open. The box says so with `aria-keyshortcuts`. A Ctrl or Cmd shortcut is outside 2.1.4.
- **Tooltips on icon-only buttons.** These now have a tooltip (`title`) as well as their name:
  - Clear search, Show where I am, Zoom in and out, Full address, Close message;
  - the closers Escape closes, which say "Close (Esc)" and have `aria-keyshortcuts="Escape"`.
- **The tab title names the open dialog:** "Settings · ICEPik", "Know Your Rights · ICEPik" or "Set up · ICEPik". It never names a place, a sighting or the report form. The owner approved this (decision 4, which section 1.2 had left alone).
- **Focus after the pick banner.** When the "Tap the map" banner or the place-name form goes away with focus in it (Cancel, or a place saved by tapping), focus now goes to the map. Before, it went to the page.
- **Tablet list position.** On tablets, closing a card puts the list back where it was, with its row in view. The Reports tab still opens it at the top.
- **Copy feedback.** The recovery key's Copy button shows "✓ Copied" for 2 seconds. Its width doesn't change, and its name stays "Copy". The status under it is emptied and filled again, so a second press is heard too.
- **Times.** Times on rows and cards are `<time>` elements. A no-break space keeps each number with its unit ("40 min", "1 hr", "100 m"). The card's "Posted …" shows the clock time as a tooltip.

**The sightings list** (`panel-cards.tsx`, `sighting-rows.tsx`, `lib/use-live-sightings.ts`):
- **"Sightings".** Counts and list messages say "sightings": "3 sightings", "Loading sightings…", "Couldn't load sightings", "No sightings in this area", "Show all N sightings". The Reports tab, "Nearby reports" and "Submit a report" stay as they are. The panel card's "Know your rights" is now "Know Your Rights", like everywhere else, and the Alerts text says "Places in Settings", the tab's name.
- **Try again.** When the list can't load, it says "Check your connection, then try again." with a Try again button ("Trying again…" while it runs). When the list comes back, focus goes to its heading, not the page.
- **No "0" while loading.** "0 sightings" and the area's 0/0/0 no longer show while the list loads or after a failed first load: in a safety app that read like an all-clear. The count is empty, and each stat shows a dash that screen readers hear as "not loaded".
- **"Not live".** If the browser goes offline, or the live connection drops after it had connected, for more than 3 seconds:
  - the list's count changes to "Not live · updated 12:05 PM";
  - the message "Connection lost. New sightings won't show until you're back online." shows once for each drop.
  
  It goes back to the count as soon as the list is live again. A network that never lets the live connection through isn't flagged: the list then works as it always has.
- **Phone numbers.** The seven hotline numbers in Know Your Rights are `tel:` links, underlined as well as blue (1.4.1). The vanity number "833-4ICE-OPR" stays text, with the digits after it linked.

**Look and motion** (`globals.css`, `icons.tsx`, `sighting-card.tsx`, `alerts-settings.tsx`):
- **Motion everywhere follows `prefers-reduced-motion`.** Every new movement is inside `(prefers-reduced-motion: no-preference)`. Anything that changes state has its end state outside that block, so it still shows without motion. None of it lasts more than 1 second, except the locate pulse, which stops after 4.5 seconds (2.2.2).
- **Icons:**
  - a chosen rail item, Settings tab or report kind pops its icon once;
  - the card's address chevron turns over;
  - "Submit a report"'s + turns into a × while it checks a searched spot;
  - "Show where I am" pulses while it looks, five times at most;
  - a vote that goes through nods its arrow;
  - a finished setup step draws its tick;
  - Settings' Alerts bell rings once after alerts are turned on;
  - close buttons' × turns on hover;
  - links' arrows and chevrons nudge on hover.
- **Messages** ease in. A swipe let go early glides back.
- **Profile picture frame.** The frame is a squircle (`corner-shape: squircle` where browsers have it, a rounded square elsewhere).
- **Desktop list shadow.** The floating list's cards had their shadows cut off at the list's edges, and so did the search box's. The list's scroll area now has room for them, and the map still pads for the cards themselves.
  - The search block and the Nearby card read as one card, but the side shadow beside them used to dip where they meet. Each one now draws its shadow from a layer that reaches 3rem past the join and is cut there, so the shadow runs straight through, at rest and while scrolling.
  - At display scaling that isn't a whole number (125% on Windows, for one), a bright line could show across the join where the two see-through boxes touched. The Nearby card now starts 2px up, under the search block, so the two overlap; its content stays where it was. The join sits on a whole CSS pixel, and the search block's shadow is cut on the row where the list's edge falls. Checked at 42 window sizes for each of 90%, 100%, 110%, 125%, 150%, 175% and 200%: no line and no step in the shadow.
  - With scrollbars that take room (Windows, or macOS set to always show them), the list grows outwards by the scrollbar's width. The cards are now as wide as the search block above them; before, they were 10px narrower. This is a small layout change on those computers.
- **Surfaces and states:**
  - report-kind and setup choices show a hover;
  - rows, tabs and menu items darken while pressed on touch;
  - a focused row's outline is no longer clipped by its list;
  - the split views' Close button is solid over scrolled content;
  - selected text uses the app's blue.
- **Contrast setting.** With "Increase contrast" (`prefers-contrast: more`), glass is solid, as with reduced transparency.
- **Dark controls.** `color-scheme: dark` (and its meta tag) gives the browser's own scrollbars, checkboxes and sliders the dark look from the first paint. The map's light and dark styles still follow the device.
- **Scrollbars.** Dialog and list scrollbars are thin and grey. Wide Settings and Know Your Rights panes keep the scrollbar's space, so content doesn't shift when it appears.
- **iPad text.** On iPad in landscape (desktop layout with touch), fields use at least 16 px text, so Safari doesn't zoom in on focus.
- **iPhone status bar.** In the installed iPhone app, a soft dark fade under the status bar keeps the clock readable over a light map. Forced colours hide it.
- **iPhone switches.** The six switches give Safari's haptic tick on iPhone (iOS 18+) when flipped.

**Installed app and alerts** (`public/sw.js`, `app/manifest.ts`, `scripts/render-icons.mjs`):
- **Android badge.** Alerts on Android show ICEPik's cube in the status bar (`public/icons/badge-96.png`, white on transparent, drawn by `scripts/render-icons.mjs --badge`). Before, it showed a generic square. It's drawn from `design/logos/icepik_icon/icepik_icon-outline.svg`: the cube's outline, thickened, and the camera solid with its lens cut out, so it stays clear at status-bar size.
- **Opening the installed app.** Opening it again goes back to the open window instead of starting a second one (`launch_handler`).

How it was checked, against a production build and the stand-ins, offline:
- **A new scripted check (390×844 by touch, 1280×800, `/demo`):** all pass. It covered:
  - Back through Settings' Log in, the phone section list, Know Your Rights' topics, a card, and a typed report (asking, Stay, Discard);
  - entries taken away when a dialog closes by its button;
  - no reload and no request to the server on Back;
  - the tab titles;
  - Ctrl+K;
  - Try again, with focus moving to the list's heading;
  - the empty counts while loading;
  - "Not live" and its message offline, and the count back online;
  - `tel:` links;
  - `<time>` and no-break spaces;
  - a vote's mark going once its animation has played;
  - no message animation with reduced motion.
- **The three earlier scripted checks** all pass.
- **`node scripts/a11y-audit.mjs`:** 882 screen states, no failures (12 notes); glass contrast 186 of 186.
- **Flows:** `setup-flows.mjs` 76 of 76, `recovery-flows.mjs` 45 of 45, `alerts-flows.mjs` 124 of 124. That now includes a check that alerts carry the badge.
- **`capture-layout.mjs --compare`:** the only differences were the desktop list's scroll area growing to hold the card shadows (it reaches 1.875rem further each side and 2.5rem lower), and the Nearby card starting 2px higher, under the search block. Nothing visible moved. The owner approved re-recording, so the baseline is now re-recorded.
- **`npx eslint`** on the changed files: no problems. **`tsc`:** no new errors.
- **Not checked here:**
  - the haptic and the status bar fade need a real iPhone;
  - the badge needs a real Android phone;
  - Back on Chrome for Android should be tried once on a real phone ([T2](#t2-voiceover-on-ios-and-talkback-on-android)).

## Photo viewer and covers in the report form (21 December 2026)

Asked for by the owner: the card's photo viewer on the report screen, a way to cover faces and license plates before a photo is sent, and covers resized by hand like in a photo editor (`photo-viewer.tsx`, `photo-cover.tsx`, `photo-picker.tsx`, `lib/photos.ts`).

- **One viewer.** The card and the report form share `photo-viewer.tsx`: the browser's modal `<dialog>` with "Photo 1 of 3" as its name and Close (Escape) at the top. Escape and Back close only the photo, never the form, and focus goes back to its tile (2.2). A newly chosen photo opens by itself. Closing it in any way ("Next photo", Close, Escape, a tap outside or Back) shows the next of the photos chosen with it, so none is sent without being seen. The button reads "Next photo" while another is coming, then "Done".
- **Previous and Next (21 December 2026).** Under the photo, in both viewers, when there is more than one. They are real buttons with visible words and a chevron, the same size and edge as the tools (44 px high, `--control-line`), and phone text is 16 px. Previous shows only when there is a photo before, and Next only when there is one after; when the button just pressed goes, focus moves to the other one, so it isn't lost. In the report form, when another photo gets ready, "Next photo" takes the place of Next, and focus on Next goes there. The photo's heading ("Photo 2 of 3") is a polite live region, so a screen reader hears the change on the card, where the photo changes in place. In the report form the dialog closes and the next one opens, as "Next photo" does, so the covers are kept; Undo starts afresh with each opening. On the card, Previous and Next skip a photo that hasn't loaded.
- **Covers without dragging (2.5.7, 3.5).** A tap on the photo puts a cover there. Dragging a cover or a corner is an extra. A tap on a corner of the picked cover, then a tap on the photo or inside the cover, puts that corner there. "Add cover", Undo, "Remove cover" and "Remove this photo" are buttons with words.
- **Keyboard (2.1.1).** Each cover is a button named "Cover 1" and so on, described by its keys: the arrow keys move it (Shift: further), Alt and the arrow keys change its width and height, + and − its size, Delete removes it. A status line says what changed, with plural texts.
- **A double press on "Done" (24 December 2026).** "Done" lies over "Post sighting", so the second press used to post the report, or open the safety tip on a phone. "Post sighting" now ignores a press while a photo is closing and for half a second after. Nothing on screen changes. By keyboard nothing changes either: focus is on the photo's tile then, not on that button.
- **A double press on "Next photo" (24 December 2026).** The next photo opens with the same buttons in the same place, so the second press used to close it before it was seen. On phones "Remove this photo" and Close lie over the form's Cancel and Close, where the second press used to throw the report away: those two ignore a press at the same moments as "Post sighting". For half a second after a photo opens, "Done", "Next photo", "Remove this photo", Close and a tap outside ignore a press, also by keyboard. Escape and Back work at once.
- **Target size (2.5.8).** Corner handles are 44 px to touch below 1280 px, and a cover is never drawn smaller than 44 px on screen, so its handles don't overlap.
- **Screen readers.** A hidden line says plainly that covers are placed by sight, and that the photo can be removed instead.
- **Focus.** Focus stays on a photo's tile when its covered copy replaces it. It moves to "Add cover" when a cover is deleted, or when Undo has nothing left to take back.
- **The look (asked for by the owner, the same day).**
  - **Layout.** On phones the viewer fills the screen, darker, with its buttons at the bottom. On a phone on its side (600 to 1279 px wide, under 500 px tall), the photo sits on the left. On the right are the words, the tools in a 2×2 grid (the owner's choice) and the buttons. Below 600 px wide, as at 400% zoom, the upright layout is used, so the photo keeps its room (1.4.10).
  - **Tools.** Add cover, Undo and Remove cover are separate buttons, each an icon with its name, 8 px apart. Remove cover stays in place, disabled until a cover is picked.
  - **Edges (1.4.11).** Each tool and "Remove this photo" has an edge in `--control-line`. Against the screen behind it, that's 4.56:1 on desktop and about 5.0:1 on the darker phone screen; against the button's own fill it's at least 3.9:1. The edges are borders, not shadows, so they show in forced colours too.
  - **Covers.** The picked cover has a white line with a dark halo, and its corners are white dots. A tapped corner turns blue and grows, a ring spreads from it, and the hint above the photo turns white and bold until the next tap.
  - **Motion.** The viewer fades in as it opens, and a new cover pops in. With reduced motion there's only a short fade: no movement, and no ring.
  - **Text.** Text on phones stays at least 16 px.

How it was checked, against a production build and the stand-ins, offline:
- **`node scripts/photo-flows.mjs`:** 90 of 90 pass. That includes a press on the photo that ends outside it leaving it open, the tap-then-tap way outward and inward, keyboard covering, focus after repainting, and Escape after a click on the photo. It also checks that the stored photo is black where it was covered.
- **`node scripts/a11y-audit.mjs --skip-glass --states key,report-photos-wait,report-photos,report-photo-viewer,report-photo-cover,card-photos,photo-viewer`:** no failures in 112 screen states (851 pointer targets), on the final build, with Previous and Next. It caught the landscape tools' text at 15 px (the phone minimum is 16 px), which is fixed. An earlier version of the side-by-side layout also applied at 320×200, where the photo had no room; the audit caught it, and that layout now starts at 600 px wide.
- **`node scripts/capture-layout.mjs --compare`:** no differences in 286 screen states. The baseline was not re-recorded.
- **Not checked here:** VoiceOver and TalkBack on the cover tool ([T2](#t2-voiceover-on-ios-and-talkback-on-android)). Escape after a click on the photo is guarded for browsers that move focus out of a dialog; Chromium keeps it in the dialog, so the check passes there either way.
- **Ready for translation (21 December 2026).** `node scripts/i18n/leftovers.mjs` finds no English left in the code on any screen at 390x844 and 1280x800, and neither do the cover's spoken messages, checked one by one. The photo viewer's texts fit at eight sizes with likely Spanish and Indonesian wordings and at each note's `max`. On a phone on its side, a tool whose name takes two lines now makes its row taller instead of running into the next one; English looks the same. The notes call a cover "cover" throughout.

## Modern web guidance pass (21 December 2026)

Asked for by the owner: bring the app in line with the `modern-web-guidance` skill where that helps. Its scan for outdated patterns (about a fifth of its guides) found none in `app/`. The guides on forms, sign-in, dialogs, scrolling, text, privacy and security were compared by hand.

- **Account boxes.** Every box in Save account, Log in, Reset password, Make a new recovery key and Delete account is marked `required`, so a screen reader says so (3.3.2, 4.1.2). A phone's Enter key reads Next, and Go in the last box. Enter in a filled box goes on to the next while that one is empty, instead of sending a form that can only answer with an error; with it filled, Enter sends the form as before (`enterToNextEmpty`, `lib/focus.ts`).
- **Scrolling.** A scroll in the photo viewer or over its backdrop doesn't move what's behind it.
- **The report list's scrollbar** uses `--muted`, like the other lists (it was 2.5:1 on `--surface`; 1.4.11 asks for 3:1).
- **Text.** Paragraphs and list items in dialogs, the terms and the sighting card avoid a single word alone on the last line (`text-wrap: pretty`, where the browser has it).
- **Security.** `/api/search` and `/api/reverse` refuse requests from other websites, as `/api/push/renew` did (`lib/same-origin.ts`). Pages send `X-Frame-Options: DENY` and `Cross-Origin-Opener-Policy: same-origin-allow-popups` (`proxy.ts`). The Content-Security-Policy is unchanged.

Left as they are, on purpose:
- **`<meta name="text-scale">`** (follow the phone's own text size): not for pages that set the root font size, which the whole layout here does.
- **`name` on the account boxes:** a browser could then offer a username to the next person on a shared phone.
- **`Clear-Site-Data` on logout:** it would also erase the agreement, language and saved places kept on the device.

How it was checked, against a production build and the stand-ins:
- **`node scripts/capture-layout.mjs --compare`:** no differences in 286 screen states. The baseline was not re-recorded.
- **`node scripts/recovery-flows.mjs`:** 47 of 47 pass, with new checks for Enter and the required boxes.
- **`node scripts/photo-flows.mjs`:** 90 of 90 pass.
- **`node scripts/a11y-audit.mjs --skip-glass`:** no failures in 978 screen states, at all nine sizes.
- **`node scripts/alerts-flows.mjs`:** 128 of 128 pass, with new checks for the page's headers and for requests from other websites.
- **Not checked here:** the Next and Go keys on a real phone's keyboard, and VoiceOver and TalkBack on the account boxes.

## Less clutter (December 2026)

- **Hold to delete.** Delete my account asks for the button to be held for 10 seconds, Clear this device for 5, and both ask once more after it (a saved account: its password). Holding is a pointer gesture not everyone can make (2.1.1, 2.5.1), so Enter, Space, a screen reader's press and "I can't hold the button" start the same count without holding, and a second press stops it. The line above the button is a polite live region.
- **The Know Your Rights card on a desktop** has a Close button. Focus then goes to Know Your Rights in the bar on the left.
- **The counter under Details** shows from 40 characters left on, inside the box. It is `aria-hidden`; the polite line for screen readers is as before.
- **Reports on phones** has no tabs any more: search results take the list's place.
- **The setup's longer steps are short pages, grouped by what they are about.** On phones, Account and Places have two each and Alerts three: the places, the distance, then every warning word for word with "Turn on alerts" after the last one. Each page has its own heading, which takes focus and is read with its place ("Step 5 of 5: Alerts, part 2 of 3"). Tablets and desktop have room for two at once: the account choices with the picked one's warnings under them, what is kept where with the places, and the places to watch beside the distance. Back, and the browser's Back, go one page back. "Not now" on the first Alerts page passes over the rest. On phones under 672 px tall the lines stand a little closer. Only the alerts' warnings scroll, and their page says first that the button is at the end: at 360×640, 390×664, 768×1024, 1024×768 and 1280×720 every other page fits with up to three saved places (`scripts/setup-flows.mjs --only pages` checks it with one). More places, larger text, zoom or a phone on its side can still make a page scroll.

## Changes in this pass

The "Fix now" changes keep every element where it was. The owner then approved eight of the nine Ask-first changes (see [Ask-first findings](#ask-first-findings)); with the test data none of them moves anything either, and `capture-layout.mjs --compare` still reports no difference above 1 px in 188 screen states.

| Change | Files | Checklist lines |
|---|---|---|
| Dialogs take focus when they open; the rail and the map are `inert` behind them, so Tab stays in the dialog layer (the lamp's pause button and the account message stay in reach); focus returns to the control that opened the dialog, or to the nearest one that does the same job. On phones the tab bar stays in reach beside Know Your Rights. Settings pages (Log in, Save account, Terms, Clear, Delete) focus their heading when they open. | `map-app.tsx`, `settings-dialog.tsx`, `globals.css` | 2.2 |
| Escape also closes the report form and the alert card (F11). The order is unchanged: dialog, report form, place being named, choosing a spot, card. | `map-app.tsx` | 2.2 |
| A "Skip to main content" link is the first Tab stop. It shows only while it has focus, is fixed (moves nothing), and focuses `<main>` without changing the URL. No ring is drawn round the map. | `map-app.tsx`, `globals.css` | 2.2 |
| A hidden `<h1>` ("ICEPik map") on the map screens. | `map-app.tsx` | 1.2, 2.1 |
| Choosing a spot with the keyboard: Submit a report, Set on map and Add a place move focus to the map; the arrow keys move it and Enter or Space puts the pin at its center. The banner's words describe the map while it waits (`aria-describedby`), with a hidden line on how to do it by keyboard. "Move pin" focuses the map, and coming back focuses "Move pin". | `map-app.tsx`, `reporting.tsx`, `place-choice.tsx`, `sightings-map.tsx` | 2.2, 4.5 |
| Enter or Space on a focused pin or cluster opens it (Leaflet marks them `role="button"` but only listens for clicks). This was P2. | `pin-layer.ts` | 2.2 |
| On upright phones, while the Reports sheet covers the map, the map, its pins, its credits, Submit and the map buttons leave the Tab order (P17). Submit also leaves it while the account set-up message covers it. | `map-app.tsx`, `map-buttons.tsx` | 2.2, 4.8 |
| The search results close when focus leaves the search box, as they do on a click elsewhere, where they float over the map. In the phone's Reports sheet they are the sheet's content and stay. | `search-box.tsx` | 2.2 |
| Screen readers hear the search: "Searching…", "N places found", "No places found", "Search is unavailable right now" (F13). | `search-box.tsx` | 2.1 |
| Notices ("Account saved", "Logged in", "Sighting posted"…) are read from a live region outside the map and the dialogs, so screen readers hear them while a dialog makes the map inert (part of problem 7). | `notice-box.tsx` | 2.1 |
| Know Your Rights links say "(opens in a new tab)" to screen readers. | `rights-resources.tsx` | 2.4 |
| Form errors are tied to their fields with `aria-invalid` and `aria-describedby`: the report form (what you saw, the counts), Save account (username, password, repeat), Log in (both fields). | `report-form.tsx`, `settings-dialog.tsx` | 2.4 |
| Home and Work buttons in Settings have the place in their name ("Show Home", "Remove Home", "Set on map: Home"). | `settings-dialog.tsx` | 2.4 |
| The duplicate id `nearby-title` (report form and panel) is gone: the form uses `useId()`. | `report-form.tsx` | 2.1 |
| The terms box on the consent screen is a named region (`role="region"`), so its label is read. | `consent-screen.tsx` | 2.1 |
| `scroll-padding` keeps a focused control clear of the phone's title bar and the terms' Back bar. | `globals.css` | 2.2, 3.8 |
| Contrast on solid report rows (phones and tablets): verified text `#ff8085` (was 4.49:1, now 5.14:1), the verified icon `#ff5f65` (was 2.94:1, now 3.82:1), and the selected row's grey line and red (were 3.87:1 and 3.41:1, now 4.75:1 and 4.66:1). | `globals.css` | 2.3 |
| Light map: the credits' links `#00567a` (Leaflet's `#0078a8` was 3.1:1 where the map under the box is dark; now at least 5.0:1). | `base.css`, `globals.css` | 2.3 |
| The search box's focus ring is 2 px outside its edge, like the other fields (it was two 1 px lines, under 2 px at desktop sizes). | `globals.css` | 2.2 |
| `scripts/a11y-audit.mjs` (new). | `scripts/` | 1.5, 2.3, 3.2, 3.4 |
| **Approved A, placed by the owner.** Notices show on top of everything, dialogs included ("Account saved" was hidden under Settings): at the top right on desktop (just left of the alert card while one is open), and at the top center on tablets and phones, under the bar across the top of the map (under the title bar while a phone dialog is open). On upright phones they are narrow enough to clear the map buttons. They now sit outside the map in the page, so their pause button works while a dialog is open. | `notice-box.tsx`, `globals.css` | 2.1, 2.2 |
| **Approved B, as changed by the owner.** Notices stay 20 seconds instead of 6. Each has a pause button (keyboard, touch and mouse) that keeps it until it is played again; the time also stops while the pointer is over it or focus is in it. (15 December 2026: the pause button became a close button; see [Messages and the report form's Escape](#messages-and-the-report-forms-escape-15-december-2026).) | `notice-box.tsx`, `lib/use-notices.ts`, `globals.css` | 2.2 |
| **Approved D, as changed by the owner.** The alert card's heading keeps its one line on desktop (two on phones and tablets). When it is cut short, a chevron button ("Full address", `aria-expanded`) or a click on the heading shows all of it (problem 14). | `sighting-card.tsx`, `globals.css` | 2.4, 3.1, 4.4 |
| **Approved E.** A report row's summary and status line wrap instead of being cut short. | `globals.css` | 3.1, 4.4 |
| **Approved F.** Under 260 px tall (1280×800 at 400%) the + and − buttons, which sat under "Submit a report", are hidden. | `globals.css` | 3.2 |
| **Approved G.** A search that finds nothing says "No places found." | `search-box.tsx` | 2.1 |
| **Approved H.** While the map has keyboard focus, the banner says "Press Enter to put the pin at the center of the map." | `reporting.tsx`, `globals.css` | 2.2 |
| **Approved I.** The root font size is in rem, so the browser's font size setting works; at the default 16 px nothing changes (problem 11). | `base.css` | 3.1 |

## 1. Next.js and Vercel setup

### 1.1 Set `<html lang>` in the root layout. For more than one language, use `app/[lang]/layout.tsx` with `<html lang={lang}>` and `generateStaticParams`.
- **Status:** Pass (one language).
- **Evidence:** `<html lang="en">`. ICEPik is English only in this pass, so there is no `[lang]` segment. A second language is under 4.1–4.3. Since 28 December 2026 Spanish and Indonesian are on: the server sets `en`, `es` or `id` from Accept-Language, and the browser corrects it.
- **Where:** `app/layout.tsx`.

### 1.2 Give every route a unique, descriptive, translated `<title>` with the Metadata API. The route announcer reads `document.title`, then `<h1>`, then the URL path.
- **Status:** Pass, with notes.
- **Evidence:** There is one route, `/`, with the title "ICEPik" (since 25 December 2026 a `<title>` in the page instead of the Metadata API; `app/page.tsx` says why). It is short on purpose: it shows in tabs and in the browser history, and it never names a street (comment in `app/layout.tsx`). The app never changes route, so the route announcer has nothing to announce; the consent screen and the map are the same route. The consent screen has an `<h1>`; the map screens now have one too (hidden, "ICEPik map"). Translated titles: Not in this pass (English only). Changing the title was Ask-first decision 4. On 15 December 2026 the owner approved naming the open dialog: "Settings · ICEPik", "Know Your Rights · ICEPik" or "Set up · ICEPik" (never a place or sighting); see [Finishing touches](#finishing-touches-15-december-2026).
- **Where:** `app/page.tsx`, `app/layout.tsx`, `consent-screen.tsx`, `map-app.tsx`.

### 1.3 Use `next/link` for internal navigation, so client-side transitions are announced.
- **Status:** Not applicable.
- **Evidence:** There are no internal links: one route, and every screen is a state of it. The only links are the three Know Your Rights links and the map credits, which go to other sites. The skip link is a same-page link that moves focus by script.
- **Where:** whole app.

### 1.4 Keep the default viewport (`width=device-width, initial-scale=1`). Do not set `maximumScale: 1` or `userScalable: false`.
- **Status:** Pass.
- **Evidence:** `width: "device-width", initialScale: 1, viewportFit: "cover"`. No `maximumScale`, no `userScalable`. `viewportFit` only lets the page reach under a notch.
- **Where:** `app/layout.tsx`.

### 1.5 Linting: `eslint-config-next` includes jsx-a11y, which finds only some problems. On Next 16, run `eslint .` in CI, because `next build` no longer lints.
- **Status:** Pass for linting; CI is Not in this pass.
- **Evidence:** `npx eslint` passes with no errors or warnings. `eslint-config-next` 16.2.4 turns on only six jsx-a11y rules (`alt-text`, `aria-props`, `aria-proptypes`, `aria-unsupported-elements`, `role-has-required-aria-props`, `role-supports-aria-props`); the Next 16 upgrade guide confirms that `next build` no longer lints. The repo has no CI workflow and adding one is out of scope. **What it would need:** a GitHub Actions workflow that runs `npm ci`, `npx eslint .`, `npx tsc --noEmit` and `npx next build` on every pull request; `scripts/a11y-audit.mjs` could run there too, with the stand-in database.
- **Where:** `eslint.config.mjs`, `package.json`.

### 1.6 Use the Vercel Toolbar's Accessibility Audit on previews. It uses axe and checks WCAG 2.0 A and AA, so the 2.2 items (target size, dragging) need manual checks.
- **Status:** Needs a person.
- **Evidence:** The toolbar runs on Vercel previews, which this session can't open. The same engine (axe-core, with the 2.1 and 2.2 rules as well) ran locally on every screen state: see [axe results](#axe-results). Target size is measured by `scripts/a11y-audit.mjs`; dragging is 3.5 below. Test script: [T1](#t1-vercel-toolbar-audit-on-a-preview).
- **Where:** Vercel preview of this branch.

## 2. Core accessibility

### 2.1 Semantic HTML first (`button`, `nav`, `main`, real headings). ARIA only when native elements cannot do the job.
- **Status:** Fixed.
- **Evidence:** Every control is a `<button>`, `<a>`, `<input>` or `<textarea>`; landmarks are `<nav aria-label="ICEPik">` and `<main>`; dialogs are `<section role="dialog" aria-modal="true">` with a labelled title. Fixed here: the map screens had no `<h1>` (problem 3, now a hidden one); the id `nearby-title` was used twice (problem 4); the terms box had an `aria-label` with no role (problem 5, now `role="region"`); notices and search changes are now in live regions screen readers hear (F13, part of problem 7). The terms' headings follow the consent screen's `<h1>` as `<h2>`, and in Settings its `<h2>` as `<h3>`. Left as they are: map pins come from Leaflet as `<div role="button">` with a `title` (the map files stay as they are).
- **Where:** `map-app.tsx`, `notice-box.tsx`, `search-box.tsx`, `report-form.tsx`, `consent-screen.tsx`; screens: map, consent, report form.

### 2.2 Everything works by keyboard: logical order, no traps, a skip link, and a visible `:focus-visible` outline. Modals move focus in and restore it on close.
- **Status:** Fixed.
- **Evidence:**
  - **Modals:** Settings, Know Your Rights and the report form now take focus on opening, keep Tab inside the dialog layer (`inert` on the rail and the map, not a focus trap), and return focus to the control that opened them (problem 1, F10). Fallbacks when that control is gone: Settings → the Settings button that shows; Know Your Rights → its tab; the report form → the new sighting's card (after posting, or after choosing a sighting nearby), else "Submit a report"; "Set on map" and "Add a place" → the map, ready for Enter. Checked by script at six sizes: Tab never leaves the dialog layer in 30 presses; Escape and Close return focus.
  - **Skip link:** the first Tab stop on the map screens; it moves focus to `<main>`, shows only while focused, moves nothing (problem 2). The consent screen has no navigation before its content, so it has none.
  - **Order:** desktop: skip link, rail, map (arrows pan, + and − zoom), pins, credits, search, report rows, Know Your Rights link, Submit, map buttons. Phones: skip link, tab bar, map, pins, credits, Settings, search, Submit, map buttons. The map comes before the search box because it comes first in the page. With the skip link that order is workable; moving the search first would change what keyboard users meet, so it is left as it is.
  - **No traps:** none found; Escape closes, in order, a dialog, the report form, the place being named, choosing a spot, then a card (F11).
  - **Things that didn't work by keyboard and now do:** placing a pin for a report, home, work or a new place (needed a click on the map; now Enter on the map, and the banner says so while the map has keyboard focus); opening a pin or cluster (P2); the Settings pages (focus was lost when the button that opened them went away).
  - **Focus ring:** a 3 px blue outline (`--blue`), 3.3:1 or more on every surface (glass-contrast.mjs); fields add a 2 px blue ring. The search box's ring was thinner and now matches. Focus put on the dialog, `<main>` or a Settings heading by the app shows no ring; the next Tab lands on a control that has one.
  - **Notices (2.2.1):** they stay 20 seconds. Settings' "Keep messages until I close them" turns the time limit off, and a tap or click on a notice keeps it; the time also stops while it's pointed at or focused. Its close button is the second Tab stop on the page, and one Shift+Tab from a dialog. (Until 15 December 2026 this was a pause button.)
  - **Focus not obscured (2.4.11):** `scroll-padding` keeps focus clear of the phone's title bar and the terms' Back bar (problem 6). Behind the phone's Reports sheet nothing is reachable any more (P17); search results close when focus leaves them. The keyboard pass found nothing fully hidden behind author content except the cases the W3C note allows: pins under the docked alert card and under the place-name form, which Escape now closes without moving focus. At 400% zoom the + and − buttons were hidden under "Submit a report"; they are now left out below 260 px of height (3.2).
- **Where:** `map-app.tsx`, `reporting.tsx`, `place-choice.tsx`, `notice-box.tsx`, `sightings-map.tsx`, `settings-dialog.tsx`, `globals.css`; every screen.

### 2.3 Contrast: 4.5:1 for text and 3:1 for UI components. Never rely on colour alone.
- **Status:** Fixed.
- **Evidence:**
  - `scripts/a11y-audit.mjs` measured 4,837 text elements, 1,139 icons and 454 field edges on opaque surfaces across 354 screen states: no failure. Text over the map (the credits) is measured over white and over black.
  - The 1,396 elements on glass or on the lava lamp can't be measured from the page (the backdrop is the map or an animation). `scripts/glass-contrast.mjs` proves them from the tokens, with the blur not counted: 161 of 161 pass; worst text 4.78:1, worst icon 3.11:1, worst field edge 3.26:1, focus ring 3.31:1.
  - Fixed here: verified text on the solid report rows of phones and tablets (4.49:1, the one axe violation), the verified icon there (2.94:1) and the selected row's grey line and red (3.87:1, 3.41:1); the light map's credit links (3.1:1 over dark map). New values are in the table above.
  - Colour alone: status is shown by colour plus a word (Verified, Unverified, Disputed), an icon (tick, "!", "?") and, on pins and phone rows, a shape or border style (disputed is dashed). Errors have words. The selected row has a white bar (desktop) or a lighter fill and is `aria-pressed`.
- **Where:** `globals.css`; report rows, credits.

### 2.4 Alt text on every image (`alt=""` if decorative), a label on every form field, and descriptive link text.
- **Status:** Fixed.
- **Evidence:** The logo `<img>` has `alt="ICEPik"`; every icon SVG is `aria-hidden`; the lava lamp is `aria-hidden`; map tiles get `alt=""` from Leaflet; pins are named by their `title` (address and status). Every field is inside its `<label>`; the search box has an `aria-label`; the switch has `aria-labelledby` and `aria-describedby`. Fixed: form errors now point at their field (problem 13); the three new-tab links say so (problem 9); Home/Work buttons name their place. Link text: "View resources", the three organisations' names, and the credits' names.
- **Where:** `brand-logo.tsx`, `icons.tsx`, `report-form.tsx`, `settings-dialog.tsx`, `rights-resources.tsx`, `search-box.tsx`, `map-pins.ts`.

### 2.5 Respect `prefers-reduced-motion`.
- **Status:** Pass.
- **Evidence:** With `prefers-reduced-motion: reduce` the app's transitions are off and the lamp is still, with no pause button. Otherwise the lamp moves for more than 5 seconds, so WCAG 2.2.2 applies (decorative motion is not exempt): the pause button (on the consent screen and on Log in and Save account) stops it, and the "Moving background" switch in Settings turns it off on the device. The pause button is reachable by keyboard in both places, including while the Settings dialog is open.
- **Where:** `base.css` ("Lava lamp"), `globals.css` ("Motion"), `lava-lamp.tsx`, `settings-dialog.tsx`.

## 3. Mobile web

### 3.1 Pinch-zoom is allowed, and text scales to 200%.
- **Status:** Fixed.
- **Evidence:** The viewport doesn't block zoom (1.1). On the map, a pinch zooms the map (Leaflet), elsewhere it zooms the page. Playwright has no page zoom, so 200% was emulated as a window half as wide and high at twice the pixel density, and text sizes were compared in device pixels (problem 11):
  - From 1280×800, every measured text is at least 2.02× larger at 200% (the layout becomes the sideways-phone one, at 16 px to the rem).
  - From 1920×1080, every text is 2.02× larger except "Submit a report" and the rail labels, at 1.73× and 1.75×: the tablet layout sets them smaller than desktop does. They reach 2× at about 240% zoom.
  - No sideways scroll and no loss at either.
  - Browser zoom is enough for 1.4.4 (W3C technique G142), so this passed. But the root font size was set in pixels at every width (`clamp(12px, …, 22px)` on desktop, `16px` below 1280), so a browser's default-font-size setting was ignored; EN 301 549 11.7 asks software to follow it. Fixed with the owner's approval (I): the same sizes in rem. With the browser set to 20 px, the root goes from 12.66 to 15 px at 1280×800 and from 16 to 20 px at 390×844; at the default nothing changes.
  - Text spacing (1.4.12, checked by `scripts/a11y-audit.mjs`): the report rows' summary and status lines and the desktop card heading were cut off with the WCAG spacing. Fixed with the owner's approval: the rows' lines wrap (E); the card heading keeps its one line (two on phones and tablets) and, when cut short, has a button that shows all of it (D), so nothing is lost. The audit counts a heading with that button as not cut off.
- **Where:** `base.css` (`html` font size).

### 3.2 No horizontal scrolling at 320 CSS px (400% zoom).
- **Status:** Fixed.
- **Evidence:** `scripts/a11y-audit.mjs` checks the page and every scroll box at 320×568 and 320×200 (1280×800 at 400%): no sideways scroll on any of the 23 states. All controls are on screen and every state can be reached. At 320×200 the map is small (31% of it free on the home screen, 13% while choosing a spot) but a pin can still be placed by tap or by Enter. At 320×200 the + and − buttons sat under "Submit a report": fully covered, but still Tab stops (2.4.11). Fixed with the owner's approval (F): below 260 px of height they are hidden and so leave the Tab order; a pinch, the wheel, or + and − on the focused map still zoom, and "Show where I am" stays.
- **Where:** home screen at 320×200.

### 3.3 Do not lock orientation.
- **Status:** Pass.
- **Evidence:** No `screen.orientation.lock`, no web manifest with an orientation, no CSS that hides content in one orientation. Every state works at 390×844 and 844×390 and at 768×1024 and 1024×768 (layout capture, audit and keyboard checks).
- **Where:** whole app.

### 3.4 Tap targets are at least 24×24 CSS px, ideally 44×44.
- **Status:** Pass.
- **Evidence:** `scripts/a11y-audit.mjs` measured 3,018 pointer targets on 354 states. Below 1280 px every target is at least 44 px high. On desktop two kinds of text button are 16.6 px high ("Move pin" in the report form; Show/Remove/Set on map in Settings): they pass by the spacing exception (a 24 px circle on each touches no other target) (problem 10; the owner chose to leave them, C). Exempt by the W3C rules: map pins (essential: their position is the information) and the credit links (inline in a line of text).
- **Where:** report form, Settings (desktop).

### 3.5 A single-tap alternative to pinch or path gestures, and a non-drag alternative to dragging.
- **Status:** Pass for pinch and the report pin; Not in this pass for moving the map freely (problem 12).
- **Evidence:** Pinch: + and − buttons. On phones they are out of sight until a tap on the map, which shows them until 5 seconds after their last use; they stay while a spot is being chosen, with keyboard focus and with a mouse, and screen readers always find them (22 December 2026, `showZoom` in `map-app.tsx`; `scripts/setup-flows.mjs --only phone` checks it). Don't remove them: nothing else zooms out with one finger. "Submit a report" shrinks to its + while the map is moved: its words stay its accessible name, it stays 56 px, and it keeps its words with keyboard focus and with reduced motion. The report pin can be dragged, or moved with a tap elsewhere ("Drag the pin, or tap somewhere else to move it"). Photo covers (report form, 21 December 2026) can be dragged, and so can their corners, but nothing needs a drag: a tap on the photo puts a cover there; a tap on a corner of the picked cover, then a tap on the photo or inside the cover, puts that corner there (bigger or smaller); "Add cover", Undo and "Remove cover" are buttons; and the keyboard has the arrow keys to move, Alt and the arrow keys for width and height, + and − for size and Delete. `scripts/photo-flows.mjs` checks the tap-then-tap way both outward and inward. Moving the map needs a drag; the W3C page says keyboard panning doesn't count and gives pan buttons as the example. Ways to move the map without a drag today: search an address; tap a report row, a pin or "Show all N sightings"; tap a cluster (zooms to it); "Show where I am"; a saved place in "Your places" or Settings; + and −. These reach any address and every sighting, but not "a bit to the left". **What it would need:** pan buttons (out of scope: "no map pan buttons"), or tap-to-center (a new behaviour that would clash with tapping to place a pin). Both are new features.
- **Where:** map.

### 3.6 Nothing works only by shake or tilt.
- **Status:** Not applicable.
- **Evidence:** No `devicemotion` or `deviceorientation` listener anywhere.
- **Where:** whole app.

### 3.7 Do not make people retype information. Allow paste and password managers in login.
- **Status:** Pass.
- **Evidence:** 3.3.7: a failed post keeps everything typed in the report form; "Repeat password" is the security exception the W3C page allows. 3.3.8: Log in and Save account fields have `autoComplete` (`username`, `current-password`, `new-password`), nothing blocks paste, and there is no puzzle. Remembering a password is a cognitive test, and password managers and paste are the "mechanism" the W3C page accepts. If CAPTCHA is turned on (Cloudflare Turnstile), it is normally a non-interactive check. There is no password reset (stated in Save account): Needs a person to decide whether that is acceptable (it is a product decision, not a WCAG line).
- **Where:** `settings-dialog.tsx`, `report-form.tsx`, `captcha.tsx`.

### 3.8 Test sticky headers and footers with zoom and with the on-screen keyboard open.
- **Status:** Fixed in the browser; Needs a person on a phone.
- **Evidence:** Sticky parts: the phone's dialog title bar, the terms' Back bar, the phone tab bar, the account message. `scroll-padding` now keeps focused fields clear of the title bar and the Back bar (problem 6); the keyboard pass at 390×844 and 360×667 found no focused field more than partly hidden. Emulation can't open an on-screen keyboard. Test script: [T3](#t3-the-on-screen-keyboard-over-the-forms).
- **Where:** report form, Settings, Log in, Save account on phones.

## 4. Non-English speakers

### 4.1 Set `lang` on the page and on passages in another language (WCAG 3.1.1 and 3.1.2).
- **Status:** Pass.
- **Evidence:** `lang="en"`; all text is English. Street names and organisation names are proper names, which 3.1.2 exempts. Text people type (descriptions, place names) has no language marked; it is user content. Since 28 December 2026 Spanish and Indonesian are on: `<html lang>` is `en`, `es` or `id`. A description that a reader has translated (`sighting-description.tsx`) is marked with the reader's language, and Google's badge under it, a picture of English words, with `lang="en"`. So is Google's disclaimer in the privacy policy, which stays in English.
- **Where:** `app/layout.tsx`.

### 4.2 Translate hidden strings too (aria-labels, alt text, titles), and prefer visible labels.
- **Status:** Done on 28 December 2026: hidden and visible texts come from `messages/<code>.json`. The evidence is from before.
- **Evidence:** Hidden strings in use: aria-labels on icon buttons (Settings, Search, Clear search, Save this place, Close, Close sighting, Show where I am, Zoom in, Zoom out, Pause/Play background motion, Show/Remove/Delete <place>), pin titles from `map-pins.ts`, the hidden `<h1>`, the skip link, the hidden status lines (search, notices, searched place, pick hint, "opens in a new tab"), `alt="ICEPik"`, `nav aria-label`. **What it would need:** all of these, and every visible string, moved into per-language message files; most icon buttons have no visible label (Ask first if visible labels are wanted).
- **Where:** `map-app.tsx`, `map-buttons.tsx`, `search-box.tsx`, `settings-dialog.tsx`, `sighting-card.tsx`, `lava-lamp.tsx`, `map-pins.ts`.

### 4.3 Add a language switcher that names each language in itself (Deutsch, Français).
- **Status:** Done on 28 December 2026, without `app/[lang]/` routes: a choice in the setup's first step and in Settings, General. Each language is named in itself, with its own `lang`. The choice is kept on the device only and named in the terms. The consent screen has none: the terms come in the browser's language, or the one chosen before.
- **Evidence:** `scripts/setup-flows.mjs --only picker`. From before: **what it would need:** `app/[lang]/` routes with `generateStaticParams` (1.1), a switcher in Settings and on the consent screen listing languages by their own names with `lang` on each name, the choice kept on the device like the other settings (and added to the terms' "What this device keeps"), translated terms with their own `POLICY_VERSION`, and translated titles. Spanish would be the first to consider for Philadelphia; a person should decide which languages.
- **Where:** `language-choice.tsx`, `lib/i18n/react.tsx`.

### 4.4 For right-to-left languages, set `dir="rtl"`, mirror the layout, and use CSS logical properties. Avoid fixed-size text boxes, because translations run long.
- **Status:** Not in this pass.
- **Evidence:** `globals.css` names a physical side (`left`, `right`, `padding-left`…) in about 134 places and uses logical properties in 4 (the new rules in this pass use `inset-inline-start` and `scroll-padding-block`). Map buttons, the rail and the panel are placed by side. Fixed sizes that would cut translations: the card heading (one line on desktop, two on phones and tablets, with a button to show all of it), the rail labels, the tab bar labels, the Reports tabs. **What it would need:** `dir` from the language on `<html>`, the physical properties rewritten as logical ones, the chevrons and arrows mirrored, Leaflet's controls checked in RTL (the map itself stays as it is), and a pass with long translations.
- **Where:** `globals.css`.

### 4.5 Accept names in native scripts, and keep character limits fair across languages.
- **Status:** Pass for free text; Needs a person for usernames.
- **Evidence:** Descriptions (280), location labels (120) and saved place names (40) accept any script. The database counts characters (`char_length`); browsers count UTF-16 units for `maxLength`, so text in scripts outside the basic plane (and emoji) stops a little earlier in the field than in the database, never later. Place names are cut without splitting an emoji. Usernames allow only `a–z`, `0–9` and `_`: they become a login ID on a reserved domain (`lib/accounts.ts`). That's a design choice with a security reason (no lookalike names); a person should decide whether to allow other scripts.
- **Where:** `lib/sightings.ts`, `lib/device-storage.ts`, `lib/accounts.ts`, `database/`.

### 4.6 Write in plain language: short sentences, active voice, no idioms.
- **Status:** Needs a person.
- **Evidence:** The interface text is mostly short and direct ("Tap the map where you saw ICE.", "You need to be within 1 km."). The terms are longer and include legal ideas (subpoena, warrant); they are a draft the team must review (`policy.tsx`). Test script: [T5](#t5-a-session-with-real-users).
- **Where:** all screens, `policy.tsx`.

## 5. Testing order

### 5.1 ESLint.
- **Status:** Pass. `npx eslint`: 0 problems. See 1.5.

### 5.2 The Vercel Toolbar audit.
- **Status:** Needs a person. See 1.6 and [T1](#t1-vercel-toolbar-audit-on-a-preview).

### 5.3 A keyboard-only pass.
- **Status:** Fixed. Done at 1280×800 and 390×844; every fix re-checked at six sizes. See 2.2.

### 5.4 VoiceOver (iOS) and TalkBack (Android) in mobile browsers.
- **Status:** Needs a person. See [T2](#t2-voiceover-on-ios-and-talkback-on-android).

### 5.5 320 px and 400% zoom.
- **Status:** Fixed. See 3.2.

### 5.6 Real users, including non-English speakers.
- **Status:** Needs a person. See [T5](#t5-a-session-with-real-users).

## 6. Laws

### 6.1 Check whether the European Accessibility Act or similar laws apply. This is not legal advice. The app is for the United States, so it need not follow European law, but it should take the European accessibility rules as a guide.
- **Status:** Needs a person (a lawyer). See [Laws to check](#laws-to-check).

## Ask-first findings

The owner was asked once, with a screenshot and a recommendation for each, and answered on 12 November 2026.

| | Finding | Recommendation | Owner | Result |
|---|---|---|---|---|
| A | Notices show under dialogs: "Account saved" can't be seen (problem 7). Screen readers already hear it (Fix now). | Show the notice on top of the dialog, in the same place. | Yes: "every notice should be on top"; then "on desktop, the top right; on tablets and phones, the top center" | Done. Notices are above everything at every size, and no longer share a place with the account set-up message at the bottom. Desktop: the top right corner, over the map, clear of the dialogs; while an alert card is open (it is docked at the top right), just to the left of it, clear of its heading and Close button. Tablets and phones: centered under the bar across the top of the map, or under a phone dialog's title bar; on upright phones narrow enough to leave the map buttons and Settings clear. |
| B | Notices disappear after 6 seconds (problem 8; WCAG 2.2.1 Timing Adjustable). | Keep each notice until the person's next tap, click or key. | No: "extend the duration or other solutions"; then "let keyboard and touch users pause, with the longer duration" | Done. Notices stay 20 seconds; a pause button keeps one until it is played again (the same pattern as the lava lamp's button: "Keep this message" / "Let this message close"); focus or the pointer in the notice also stops the time. The notice comes right after the skip link in the page, so it is the second Tab stop, and Shift+Tab from a dialog's first control reaches it. 2.2.1 is met by the pause (a person can stop the time limit). On 15 December 2026, at the owner's request, the pause button gave way to a close button; 2.2.1 is now met by Settings' "Keep messages until I close them" and a tap or click on the notice (see [Messages and the report form's Escape](#messages-and-the-report-forms-escape-15-december-2026)). |
| C | Desktop text buttons ("Move pin"; Show/Remove/Set on map) are 16.6 px high (problem 10). They pass 2.5.8 by spacing. | Leave them. | Yes | Left as they are. |
| D | The alert card's heading is cut short on desktop, with the rest only in a `title` tooltip (problem 14); the WCAG text spacing cuts it too. | Let it wrap to two lines, as on phones. | Yes; then "click-to-expand, but stop the wrap at one line" | Done. One line on desktop, as before (phones and tablets keep their two lines from the redesign). Cut short, a chevron button beside it, or a click on it, shows the whole address; the button is there only when the heading is cut short, and it notices text spacing and font size changes. The `title` tooltip is gone. |
| E | A report row's summary and status line are cut short with the WCAG text spacing (1.4.12) on phones and tablets, and the "already reported nearby" status line is cut at 320 px. | Let them wrap; rows grow only when the text doesn't fit. | Yes | Done. `scripts/a11y-audit.mjs` reports no text spacing failure. |
| F | 1280×800 at 400% zoom (320×200): the + and − buttons sit under "Submit a report" but are still Tab stops. | Below 260 px of height, hide them. | Yes | Done (3.2). |
| G | A search that finds nothing shows nothing. Screen readers hear "No places found" (Fix now). | Show "No places found." in the results, like the error. | Yes | Done. |
| H | The keyboard way to place a pin is told only to screen readers. | Show "Press Enter to put the pin at the center of the map." while the map has keyboard focus. | Yes | Done. For home, work and new places it says "Press Enter to choose the center of the map." It shows only for keyboard focus, not after a tap or click. |
| I | The root font size is in px: the browser's font size setting is ignored, and at 200% from 1920×1080 two labels grow only 1.73× (problem 11). | The same sizes in rem. | Yes | Done (3.1). At 200% from 1920×1080 the two labels still grow 1.73–1.75×, because the tablet layout sets them smaller than desktop; they reach 2× at about 240% zoom, which browser zoom allows. |

### The known problems from the handoff

| # | Problem | Result |
|---|---|---|
| 1 | Dialogs don't take, keep or give back focus | Fixed (2.2) |
| 2 | No skip link | Fixed (2.2) |
| 3 | No `<h1>` on the map screens | Fixed (2.1) |
| 4 | `nearby-title` used twice | Fixed (2.1) |
| 5 | `.consent-text` label with no role | Fixed (2.1) |
| 6 | Sticky bars can cover the focused control | Fixed (2.2, 3.8) |
| 7 | A notice that appears while a dialog is open is behind it | Fixed: screen readers (Fix now); on screen, on top of everything (A) |
| 8 | Notices disappear after 6 seconds | Fixed: 20 s, with a way to keep them for every input (B; a pause button until 15 December 2026, now Settings' switch and a tap or click) |
| 9 | New-tab links don't say so | Fixed (2.4) |
| 10 | Desktop text buttons under 24 px | Pass by spacing; left as is (C) |
| 11 | Desktop text size from the window size | Pass by zoom; the browser's font size setting now works (I) |
| 12 | Moving the map needs a drag | Not in this pass (3.5) |
| 13 | Form errors not tied to fields | Fixed (2.4) |
| 14 | Alert card heading cut short on desktop | Fixed: click-to-expand (D) |

## Problems known from earlier rounds

The codes come from the previous handoffs (branches `claude/handoff-icepik-map-1` and `claude/handoff-icepik-map`). They were found before the phone and tablet layouts changed. Only the ones marked "rechecked" were tested in this pass; the others are listed as they were reported and are not regressions of the style pass.

| Code | Problem | This pass |
|---|---|---|
| F10 | Dialogs don't take or keep focus | Fixed (2.2) |
| F11 | Escape doesn't close the report dialog or the cards | Fixed (2.2) |
| F13 | Screen readers hear none of the search changes | Fixed (2.1) |
| P2 | Enter/Space on a focused pin does nothing | Rechecked: still true; Fixed in `pin-layer.ts` (2.2) |
| P17 | Phone Tab reaches buttons behind the panel | Rechecked: still true; Fixed (2.2) |
| P3 | Pin focus lost on the 15 s refresh | Fixed on 25 December 2026 in `pin-layer.ts` (3.2 in `AUDIT.md`); `scripts/setup-flows.mjs --only pins` checks it |
| P4 | Report rows never toggle off | Not rechecked |
| P5 | Credit links blocked at 280 px | Not rechecked (280 px is below the 320 px the checklist asks for) |
| P9 | Panel padding blocks the map | Not rechecked |
| P11, P12 | Long label under the panel or buttons | Not rechecked |
| P15 | Bad coordinates keep the old place | Not rechecked |
| P16 | Focus lost after a mouse pick of a result | Not rechecked |
| P19 | The same place isn't re-announced | Not rechecked |
| P20 | Keyboard search hides the selected pin | Not rechecked |
| P21 | Sideways card is 98 px tall | Not rechecked (the phone layouts changed) |
| P23 | Know Your Rights scrolls at 568×320 | Not rechecked |
| R7 | Sideways banner hides the searched place | Not rechecked |
| E1, E2, E3 | Map stays moved after the card closes; a saved place with a card open zooms out; rotating leaves the pin off screen | Not rechecked |
| M1 | "+" not disabled at zoom 18 | Not rechecked |
| M2 | Group card covers its cluster | Not rechecked |
| M4 | Credit focus ring clipped | Not rechecked |
| S1–S4 | Search: late results, Escape while searching, Escape on a result, Escape cancels placing Home | Not rechecked |
| F2–F20 (others) | Not described in any file in the repo or on its branches | Can't be reported without their descriptions |

## axe results

Run with axe-core 4.10.3 on every screen state (19 states: consent, home, map only, alert card, Reports, phone Search tab, search results, choosing a spot, naming a place, report form, report form with an error, Settings, Terms, Clear this device, Delete my account, Log in, Log in with an error, Save account, Know Your Rights, account set-up), at the 7 sizes, in light and dark: 272 runs.

| | Before this pass | After |
|---|---|---|
| Violations | 1 rule, on 12 of the 14 size and scheme pairs (every size below 1280 px): `color-contrast` on verified text in solid report rows, 4.49:1 | **0** |
| Needs review: `color-contrast` | 1,040 elements (text on glass with a gradient, text over the map or partly covered) | 680 elements, same reasons |
| Needs review: `aria-prohibited-attr` | 14 (the terms box: `aria-label` with no role) | 0 |
| Needs review: `duplicate-id-aria` | 4 (`nearby-title` twice) | 0 |

The "needs review" contrast items are on glass or over the map, where axe can't see the background. `scripts/glass-contrast.mjs` proves the glass (161 of 161 pass); `scripts/a11y-audit.mjs` measures text over the map over white and over black. Only rule ids, counts and CSS targets were recorded, never HTML or URLs.

## Test script for the owner

What only a person can check. Use a Vercel preview of this branch (or a local build with the stand-in database). Write down the device, the browser and its version, and what you heard or saw.

### T1. Vercel Toolbar audit on a preview
1. Open the preview, sign in to Vercel, open the toolbar, choose **Accessibility Audit**.
2. Run it on: the consent screen; the map; Reports open; an alert card; Submit a report → the form; Settings; Settings → Log in; Know Your Rights.
3. Turn on **Recording mode**, then hover and Tab over the report rows, the pins, the buttons and the fields, and open and close each dialog, so hover and focus states are audited too.
4. Expected: no violations. "Needs review" on contrast over the glass and the map is expected: `scripts/glass-contrast.mjs` is the proof for those. The toolbar checks WCAG 2.0 only: target size and dragging are in 3.4 and 3.5.

### T2. VoiceOver on iOS and TalkBack on Android
Use Safari on an iPhone and Chrome on an Android phone, held upright.
1. **Consent:** swipe through. Expect "Before you start, heading level 1", then the intro, then "Terms and privacy, region". Double-tap "I agree" before reaching the end: expect "dimmed" or "disabled" and the hint "Scroll to the end of the terms to agree". Scroll the terms to the end (three-finger swipe), then agree.
2. **Map:** expect "ICEPik map, heading level 1" near the top. The tab bar: "Home, selected", "Reports, collapsed", "Know Your Rights". Swipe to the pins: each says its street and status ("Market Street & 15th, verified"). Double-tap one: its card opens; expect the card's heading. With a long address, expect "Full address, button, collapsed" beside it; double-tap: "expanded", and the heading shows all of the address.
3. **Reports:** double-tap Reports: "expanded". Swipe: the map and its pins should not be reachable now. Each row says its street, what was seen, the status and the time.
4. **Search:** type "city hall" and search. Expect "2 places found, listed after the search box" (or "No places found"). Choose one: expect "Searched place marked on the map".
5. **Settings:** open it. Expect "Settings, dialog" and the title. Swiping should never leave the dialog. Open Log in: expect "Log in to a saved account, heading". Submit empty: expect "Username or password is wrong" and the fields "invalid". Go Back: you land on the Log in button. Close: you land on the Settings button.
6. **Save account:** save with a username and password. Back in Settings, expect "Account saved. Your username is …" to be read. Swipe back from the dialog's Close button: expect the notice and "Close message, button". Double-tap it: the notice goes, and focus goes back into Settings.
7. **Know Your Rights:** each link ends with "opens in a new tab". The tab bar stays reachable.
8. **Submit a report:** expect the banner to be read ("Tap the map where you saw ICE…"). Place the pin by double-tapping the map, Use this spot, then the form: "Report a sighting, dialog". Post with nothing chosen: expect "Choose what you saw" and the choices "invalid".
9. Note anything read twice, skipped, or read in the wrong order.

### T3. The on-screen keyboard over the forms
On both phones, upright and sideways: open Submit a report → the form, Settings → Save account, Settings → Log in, and Name this place (Settings → Add a place → tap the map). Tap each field in turn. Expect: the field you type in is never under the keyboard, the title bar or the Back bar; you can scroll to every button with the keyboard open; nothing is cut off at the right edge. Repeat with the browser's text size at its largest (iOS: aA → larger text; Android Chrome: Settings → Accessibility → Text scaling 200%).

### T4. The glass and the lava lamp on a mid-range phone
On a mid-range Android phone (for example 3–4 years old) in Chrome:
1. Open the consent screen and Settings → Log in. Watch the lamp for 30 seconds: does it stutter, heat the phone, or slow down typing? Press the pause button: it stops at once.
2. Turn on the system "Remove animations" (Android) or "Reduce motion" (iOS): the lamp is still and the pause button is gone.
3. Open the map with Reports, then an alert card: is the text on the glass cards easy to read over busy parts of the map (river, parks, labels)? Try in sunlight.
4. Turn on "Reduce transparency" (iOS) or high contrast text (Android): the cards should become solid.

### T5. A session with real users
Five to eight people, including at least two who don't read English well, one who uses a screen reader, and one who uses only a keyboard or switch control. Use fixture data, never real reports.
- Tasks: read the terms and agree; find the reports near you; open one and say what its status means; submit a report at a spot you choose; save your home; save the account; find legal help.
- Ask: which words were hard; what "Verified", "Unverified" and "Disputed" mean to them; whether they knew a notice had appeared; whether the moving background bothered them.
- For people who don't read English well: which language they would want first, and whether a browser's built-in translation made the app usable (it translates visible words, not the hidden ones in 4.2).

## Laws to check

This is not legal advice and states no legal conclusion. It lists what the sources say and the questions to ask a lawyer. Sources were read on 12 November 2026.

### European Accessibility Act (Directive (EU) 2019/882)
- **What it covers.** Article 2(2) lists the services it covers, "provided to consumers after 28 June 2025": electronic communications, access to audiovisual media, parts of passenger transport, consumer banking, e-books, and "e-commerce services". Article 3 defines e-commerce services as services "provided at a distance, through websites and mobile device-based services by electronic means" at the consumer's request "with a view to concluding a consumer contract", and a "service" by reference to Directive 2006/123/EC (an economic activity normally provided for pay). [Article 2](https://www.legislation.gov.uk/eudr/2019/882/article/2), [Article 3](https://www.legislation.gov.uk/eudr/2019/882/article/3).
- **Who is exempt.** Article 4(5): "Microenterprises providing services shall be exempt" (fewer than 10 people and no more than EUR 2 million turnover or balance sheet). Article 14 allows exceptions for a fundamental alteration or a disproportionate burden. [Article 4](https://www.legislation.gov.uk/eudr/2019/882/article/4).
- **What it asks for.** The accessibility requirements of Annex I (in practice EN 301 549, which contains WCAG 2.1 AA), and, in Annex V, information on how the service meets them, in the "general terms and conditions, or equivalent document". [Annex V](https://www.legislation.gov.uk/eudr/2019/882/annex/V).
- The text on EUR-Lex (CELEX 32019L0882) could not be read from this session; the legislation.gov.uk copy of the Directive as adopted was used.

### United States
- **ADA Title III (businesses and nonprofits open to the public).** The Department of Justice's guidance of 18 March 2022 says Title III covers online offerings and that "The Department of Justice does not have a regulation setting out detailed standards"; it points to WCAG and the Section 508 standards as "helpful guidance". [DOJ guidance](https://www.ada.gov/resources/web-guidance/). Courts differ on whether a website with no physical place is a "place of public accommodation". [CRS Legal Sidebar LSB10845](https://www.everycrsreport.com/reports/LSB10845.html), [Morgan Lewis, April 2022](https://www.morganlewis.com/pubs/2022/04/doj-breaks-silence-on-ada-web-accessibility-with-new-guidance).
- **ADA Title II (state and local government).** The 2024 rule adopts WCAG 2.1 AA for state and local governments' websites and apps ([Federal Register, 24 April 2024](https://www.govinfo.gov/content/pkg/FR-2024-04-24/pdf/2024-07758.pdf)). An interim final rule of 20 April 2026 moved the dates to 26 April 2027 for entities serving 50,000 people or more and to 2028 for smaller ones, as reported in secondary sources ([Consumer Financial Services Law Monitor](https://www.consumerfinancialserviceslawmonitor.com/2026/04/doj-extends-title-ii-ada-web-accessibility-rule-compliance-deadlines-for-state-and-local-governments/)); the Federal Register text should be read before relying on the dates. This matters only if a city office or another public body runs or pays for ICEPik.
- **Section 504 of the Rehabilitation Act and Section 508.** Section 504 applies to programs that receive federal money; Section 508 to federal agencies' own technology. Neither applies unless ICEPik takes federal money or works for a federal agency.
- **States.** Some states have their own laws (for example California's Unruh Act). Not researched in this pass.

### Ideas from EN 301 549 (V3.2.1) that go beyond WCAG
- **11.7 User preferences:** software "shall follow the values of the user preferences for platform settings for: units of measurement, colour, contrast, font type, font size, and focus cursor"; for web content the platform is the browser. ICEPik ignores the browser's default font size (3.1). [EN 301 549 V3.2.1](https://www.etsi.org/deliver/etsi_en/301500_301599/301549/03.02.01_60/en_301549v030201p.pdf).
- **12.1.1 Product documentation:** documentation "shall list and explain how to use the accessibility and compatibility features"; the note names an accessibility statement and help pages. ICEPik has neither. A statement could list the keyboard features (skip link, Enter on the map, Escape), the moving-background switch, what isn't accessible yet (moving the map without a drag, Not in this pass), and how to report a problem.
- **12.2 Support services:** support must give information on the accessibility features and "accommodate the communication needs of individuals with disabilities". ICEPik has no contact or support channel.
- **5.3 Biometrics:** no single biometric as the only way in. ICEPik uses none. Not applicable.
- **5.2 Activation of accessibility features:** turning on an accessibility feature must not need the ability it supports. The moving-background switch and pause button are reachable by keyboard and screen reader: met.

### Questions for a lawyer
1. Is ICEPik, a free community map run by volunteers, a "service" or an "e-commerce service" under the European Accessibility Act, and does that matter for a United States project that people in the EU may open?
2. Is the team or its fiscal sponsor a business or nonprofit "open to the public" under ADA Title III, and does Title III reach a web-only service with no physical place in Pennsylvania's federal courts (Third Circuit)?
3. If a city office, a school or another public body links to, funds or runs ICEPik, does the Title II rule (WCAG 2.1 AA, with the 2027/2028 dates) apply, and to whom?
4. Does Pennsylvania or Philadelphia have rules on the accessibility of websites run by nonprofits or with city partners?
5. Should ICEPik publish an accessibility statement and a way to report barriers, and what should it promise?
6. Does any grant or funder require WCAG 2.1 or 2.2 AA, or Section 508?
7. Is "no password reset" acceptable where a person with a memory-related disability loses access to their account?
