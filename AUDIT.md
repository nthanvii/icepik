# Audit: make ICEPik faster, then easier to change

The full record of this work. The owner reads this file instead of the code, so every problem found is in it. A new session continues from the first open step below.

## Steps

- [x] 1. Look at the other open work (below, "Open work")
- [x] 2. Create `refactor/audit` from `origin/main` and merge the approved layout baseline
- [x] 3. Write `scripts/measure-speed.mjs` and record the baseline
- [x] 4. Audit the code, one area at a time
- [x] 5. Checkpoint 1: the owner says which items to do (below, "Checkpoint 1")
- [x] 5a. The photo covers, 4.1, 4.2, 4.3, 4.31 and 4.26, on `refactor/0-photo-covers`, before stage 1 (below, "The photo covers"). Pull request nthanvii/icepik#38, merged into `main` on 24 December 2026 as `c328fd0`
- [x] 6. Stage 1, loading, on `refactor/1-loading` (finished on 25 December 2026, see "Stage 1"). The first pin still missed its target then, due at the end of stage 2. Pull request nthanvii/icepik#40, merged into `main` on 24 December 2026 as `2e7cdc9`; live since then
- [x] 7. Stage 2, the map, on `refactor/2-map` (finished on 26 December 2026, see "The end of stage 2"). The first pin meets its target, but not by much. Pull request nthanvii/icepik#41, merged into `main` on 26 December 2026 as `796e777`; live since then
- [ ] 8. Stage 3, the rest, in four parts (below, "Stage 3"): `refactor/3-database`, `refactor/3-reports`, `refactor/3-accounts` and `refactor/3-styles`

## Start

- `refactor/audit` starts at `origin/main` = `0b2af950e382c37f54c1ae0d40db930be65e4d8a` (24 December 2026), the same commit the brief's starting numbers were measured at. So no other work has changed the app since.
- `origin/layout-baseline-redesign` (`8dd61cb`, pull request 35) is merged in at `39bd346`. It changes only `scripts/layout-baseline.json`.

## Open work

On 25 December 2026, at the end of stage 1: pull request 33 (the glossary) is on `main` and merged into `refactor/1-loading` (`86b6685`). `main` has nothing newer. The translation is still being checked (`i18n/es-id`), so nothing of it was used here. Pull request 35 is still open, and its file is already in this branch. What follows is how it was before stage 1.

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

## The checks at the baseline

Run on 24 December 2026 on the app's code of commit `0b2af95`, against the stand-in database, each in its own network where nothing outside the machine can be reached. A later stage may not be worse than this.

| Check | Result |
|---|---|
| `npm ci`, `npx next build` | pass |
| `npm run lint`, `npx tsc --noEmit` | pass |
| `npm run i18n:check` | pass: 2,001 checks, 0 problems |
| `scripts/setup-flows.mjs` with `--server-log` | 135 of 135 |
| `scripts/recovery-flows.mjs` with `--server-log` | 47 of 47. An earlier run stopped once, waiting 30 seconds for a new recovery key while the machine was very busy. Six repeats of that part passed, 27 of 27 each. |
| `scripts/alerts-flows.mjs` | 131 of 131 |
| `scripts/photo-flows.mjs` | 92 of 92 |
| `scripts/capture-layout.mjs --compare`, every size, light and dark, English | 286 screens, 0 differences |
| The same in the made-up language `en-XA` | 286 screens recorded in a scratch copy, for later stages to compare with. The script can't reach `nokey` in this language, so I looked at that screen at 390x844, 360x667, 320x568 and 1280x800: long texts wrap and nothing is cut off. |
| `scripts/a11y-audit.mjs`, English | 1280x800, 1024x768, 820x1180, 768x1024, 390x844 and 844x390: 0 failures, light and dark. 360x667: dark 0, light 3 (item 10.2). 320x568 and 320x200: 1 (item 10.3) |
| `scripts/a11y-audit.mjs`, `en-XA` | 820x1180, 768x1024 and 390x844: 0 failures. 1280x800: light 31, dark 28. 1024x768: 1 each. 360x667: light 4, dark 1. 844x390: light 2, dark 0. 320x568 and 320x200: 8. The causes are in items 10.2 to 10.4 |

## Speed at the baseline

Measured on 24 December 2026 with `scripts/measure-speed.mjs`, commit `0b2af95`, 5 runs each, middle values, nothing else running. Processor slowdown 5.6, found by calibration: the first pin came after 3.73 s. Every run is in `docs/speed/baseline.json` and `docs/speed/baseline-languages.json`. Command: `node scripts/measure-speed.mjs --url <build of 0b2af95> --calibrate --out docs/speed/baseline.json`.

| What | The brief | Baseline | Spanish | Indonesian | Target | |
|---|---|---|---|---|---|---|
| Terms screen visible, first visit | 2.6 s | 2.83 s | 3.32 s | 3.28 s | 1.5 s | required |
| Downloaded to show the terms screen | 575 KB | 576 KB | 598 KB | 597 KB | 275 KB | required |
| First pin, returning person, empty cache | 3.7 s | 3.75 s | 4.31 s | 4.34 s | 2.5 s | required |
| "I agree" reacts to a tap | about 2.6 s | 2.85 s | 3.36 s | 3.33 s | not slower | limit |
| From tapping "I agree" to the first pin, tapped at once | about 0.75 s | 1.26 s | 1.13 s | 1.14 s | not slower | limit |
| The same, tapped 5 seconds after the terms showed |  | 0.94 s | 1.05 s | 1.04 s | not slower | limit |
| JavaScript to show the terms screen | 316 KB | 316 KB | 338 KB | 338 KB | 185 KB | goal |
| Main thread blocked while the map loads | 0.4 s | 1.27 s | 1.47 s | 1.56 s | 0.3 s | goal |
| Typing in search |  | 304 ms | 328 ms | 272 ms | 200 ms | goal |
| Moving the map with 200 pins |  | 339 ms | 273 ms | 240 ms | 200 ms | goal |
| Opening the report form |  | 144 ms | 160 ms | 144 ms | 200 ms | goal |
| Opening a pin |  | 576 ms | 624 ms | 712 ms | 200 ms | goal |
| Opening the profile menu |  | 128 ms | 152 ms | 176 ms | 200 ms | goal |
| Opening Settings |  | 264 ms | 312 ms | 368 ms | 200 ms | goal |
| Downloaded before the first pin, returning person | about 460 KB in the trial | 987 KB | 1009 KB | 1009 KB |  | for information |
| First pin, returning person, full cache |  | 2.70 s | 3.08 s | 3.06 s |  | for information |

- Spanish and Indonesian were measured in the same sitting on a scratch build with stand-in texts of about 21 KB, because the translations don't exist yet. English in that build gave 2.86 s for the terms and 3.77 s for the first pin.
- Download sizes are the same as in the brief. Three times are higher, although the first pin is calibrated to the same moment: the terms, the wait after "I agree", and above all the blocked time. This machine is fast and needs a high slowdown (5.6, the brief had 4 and about 2), so work for the processor weighs more here. The targets stay as they are.
- "From I agree to the first pin" is measured twice: with a tap as soon as the button reacts, which is the worst case and the one in the brief, and with a tap 5 seconds later, which is nearer to a person who reads. The setup counts as done, because on a true first visit it covers the map.

## Checkpoint 1: the owner's answer

Given on 24 December 2026: "Yes to all four." The questions and what the answer means:

1. The photo covers (4.1, 4.2, 4.3, 4.31), with 4.26, are fixed on a branch of their own before stage 1: **yes**.
2. Every group A and group C item marked "yes" or "if measured": **yes**. "Yes, low" counts as yes, and comes last in its stage. "If measured" is only done if a measurement shows a gain, and otherwise marked not done with the numbers.
3. These group B items, each by its ID: **yes**.
   - Stage 1: 1.10, 1.16, 1.20, 2.26, 3.4, 10.1
   - Stage 2: 2.16, 2.18, 3.1, 3.13, 3.15, 4.6 (step 1 only), 7.1, 7.2, 7.3, 7.5, 7.9, 7.27
   - Before the pitch: 9.2. Do it in stage 1, in a commit of its own. It touches no style and no translators' file, and the owner has to run the file on the demo project.
4. Every other group B item waits until the end of stage 2: **yes**. Ask again at checkpoint 2. Until then none of them may be done.

Not covered by the answer, so also asked at checkpoint 2: the optional group C items 5.26, 5.27 and 6.5, the database part of 4.10, the comments in `database/` of 9.11, and the texts of 7.24.
Not done: 2.44, 2.46, 6.8 and 6.10, which are not recommended.

The answer for each item is also in its row under "Overview".

The owner also ran the query of 9.4 on the real project. The result is in that item.

## The owner's rule for rare problems

Given on 24 December 2026, after checkpoint 1: "I should note that you should tell me if an issue is really rare, and probably impossible in normal use. You should note that in the `AUDIT.md` document, and only fix it on my decision."

So, for every problem, in every stage:

- Say how often it happens in normal use. If it is really rare, or practically impossible in normal use, say so in its item, tell the owner, and don't fix it until the owner says so. This comes before the brief's rule that bugs found later may be fixed without asking.
- It also holds for the items approved at checkpoint 1, because the owner wasn't told then which of them are rare. All approved items were read again for this on 24 December 2026.
- The owner, later that day: from now on I follow my own advice on really rare problems, and list them in the report. Anything that affects privacy, accounts, visible texts or layout, packages or the database is still asked first.

| ID | What has to happen | What goes wrong then | Advice | Owner's decision |
|---|---|---|---|---|
| 4.39 | Delete is pressed on the keyboard while the mouse still holds the same cover, and the mouse then moves | Another cover jumps to that place | leave | leave |
| 4.40 | "Post sighting" while a cover is being painted, half a second or more after "Done", then "Move pin" before the painting ends | The report is posted while the pin is being moved | leave | leave |
| 4.41 | The account comes back in another tab, and "Post sighting" is pressed within the same few thousandths of a second | The photo is sent without the covers just drawn | leave | leave |
| 4.42 | With a keyboard: "Move pin" while a photo is being prepared, then Escape | The photo closes without having been seen. A side effect left over from 4.36; it was the same before | fix: one line | yes, now |
| 4.43 | With a keyboard: focus is on "Next" at the moment another photo gets ready | Focus is lost once. A side effect of 4.1 | fix: a few lines | yes, now |
| 2.11 | On a slow connection: "Submit a report" at a searched place, tapped, stopped and tapped again before the first check has ended | Cancel doesn't put the map back | leave | leave |
| 4.10 | A request between ICEPik's server and Supabase fails exactly while a photo is being stored | That report's other photo can't be seen | leave | leave |
| 4.25 | Votes make a report Disputed while somebody has its photo open large | The photo closes, and can open again by itself | leave | leave |
| 4.29 | The phone's clock is 4 hours or more ahead | The map shows no sightings | leave: phones set their clock themselves | leave |
| 6.2 | A new person has ICEPik open in two tabs, both in the setup | The setup closes in the second tab, with a recovery key if one is on screen | leave | leave |
| 7.10 | "Clear this device" while an alerts update hangs, and the connection comes back with the page still open | An empty alerts database is left on the phone | leave | leave |
| 1.16 | The terms change while ICEPik is open in two tabs | The tabs ask to agree in turns | leave, but look at it again when the terms change | leave |
| 7.1 | ICEPik is closed in the second or so in which alerts are being turned on | Alerts keep coming, and the app says that they are off | fix: private, and the person can't stop it | yes, in stage 2 |
| 7.27 | "Clear this device" in the second or so in which alerts are being turned on | The exact place of home comes back on a phone that was cleared | fix: private | yes, in stage 2 |
| 4.45 | On a tablet or computer: a double press on "Remove this photo", with a photo already in the report and two or more new ones of different shapes | The next new photo closes before it was seen | leave | leave |
| 4.46 | With a keyboard: focus is on "Next", and another photo gets ready while the person is in another window | Focus is lost once | leave | leave |
| 4.47 | "New sighting near you" can come up after that sighting has already gone | C | 2 | low | small | no | really rare: my own advice | not done: left |
| 2.48 | A new version of the site goes live in the few seconds between a page's arrival and the download of its dialogs. Or one of those downloads fails, and a new version goes live while that page stays open | "Submit a report", Settings or Know Your Rights says "Something went wrong" at every press, until the page is loaded again. The map goes on | leave | leave |
| 1.29 | Given to the owner directly, together with 1.27 | The details follow once 1.27 is live | fix: a few lines | yes, now |
| 1.30 | The sign-in service is down (or, since 1.27, refuses for a while), and someone whose session has just run out votes or posts | The answer takes about 50 seconds. During an outage it was the same before | leave | leave |
| 1.31 | The connection stalls, without failing, right after "I agree" and before the map's code is here | The screen stays empty for as long as that lasts. Before 1.1 the same emptiness came before the terms | leave | leave |
| 1.32 | The connection drops between the terms and the map's code, and "Try again" is pressed while still offline | The browser's own error page shows instead of ICEPik's message. Loading the page again later works | fix: a few lines | yes, now, with the texts that exist |
| 1.33 | A translation tool or a browser extension changes the terms' text before the page's code runs: a slow connection | The page is built again: one dark frame in light mode, and the browser's toolbar loses ICEPik's colour for that visit. The terms and the map work | fix the colour: one line | yes, now: only the colour, not the dark frame |
| 2.51 | A first visit on a very slow connection (about 400 kbps), and the person starts something in the seconds between the map and the setup | The setup opens over it. What is typed into the search in that moment is lost | leave: the setup can be skipped, and the search keeps what was typed before | leave |
| 2.53 | In the first second or two on a slow connection: Enter is held down for half a second on an entry of the profile menu, or a notice is closed right after "Submit a report" | The dialog or the report doesn't open. The next press works | leave | leave |
| 2.55 | A press on the profile button in the first second or two, on a slow connection after a new version or with an empty cache | A saved account is called "Anonymous account" until it has been read | fix in stage 3, with the texts | yes, in stage 3: first without new words, by showing nothing until the account is known |
| 2.56 | The first request for the sightings fails, and the Supabase client's code stalls at the same time | The list goes on saying "Loading sightings…", without "Try again" | leave | leave |
| 2.58 | In the first second or two on a slow connection, while a dialog is on its way: a double tap in the profile menu, a finger that moves the map, or a very busy phone | The map zooms in one level and doesn't fly to the person's city, the dialog opens while the finger is still moving, or a press on something else is lost | fix in stage 2, with 2.57: the same lines | my own advice, as the owner asked |
| 1.34, 1.35, 1.36 | The map's code couldn't be downloaded, and the person presses "Try again" | If the connection stalls just then, the button stays on "Trying again…" until the page is loaded again. If it works only much later, the list first shows the sightings from when the app was opened. With a keyboard, the focus is on nothing afterwards | fix in stage 2: small, and the same few lines | my own advice, as the owner asked |
| 5.30 | "Clear this device", pressed in the first 25 seconds while the sign-in service fails and the session has to be renewed | The first screen comes at once, but the session is forgotten only after up to 25 seconds. The details are with the owner | fix with 5.2 | covered by 5.2, which is approved for stage 2 |

Fixed before the owner gave this rule, on `refactor/0-photo-covers`, and really rare too: 4.2 (approved; never seen without forcing it), 4.34 (never seen without forcing it) and 4.35 (needs a second tab that logs in to another account while a photo is open). Each is a commit of its own, so it can be taken out again. Advice: keep them, because they protect faces and are done and checked.

Decided on 24 December 2026: "Yes to all three.", to these questions: fix 4.37 and 4.38 on the covers branch; fix 4.42 and 4.43 now, 7.1 and 7.27 in stage 2, and leave the other ten; open a pull request for `refactor/0-photo-covers` when that is done and checked (the owner merges it).

"Leave" and "open" both mean: don't fix it. "Open" ones were found after that answer.

## The photo covers

Branch `refactor/0-photo-covers`, from `origin/main` = `0b2af95`, 15 commits, last `0caebdf`. Pull request [nthanvii/icepik#38](https://github.com/nthanvii/icepik/pull/38), which the owner merges.

- Done: 4.1, 4.2, 4.3, 4.26 and 4.31 (approved), 4.34, 4.35 and 4.36 (found by the review), and 4.37, 4.38, 4.42 and 4.43 (approved on 24 December 2026).
- Every new check was run on the code before its fix, where it failed, and after it, where it passes. The five approved items were also built one commit at a time.
- The checks at the end: `photo-flows.mjs` 141 of 141 (it had 92), `setup-flows.mjs` 141 of 141, `recovery-flows.mjs` 47 of 47, `alerts-flows.mjs` 135 of 135 (run in two halves; 4 checks are in both), `capture-layout.mjs --compare` 286 screens with 0 differences, `a11y-audit.mjs` 0 failures on the 98 photo screens, linter, type-check, build and `i18n:check` pass. The last commit changes only a comment and one wait in the photo checks. The photo checks ran with it.
- Reviewed three times by new agents who had not seen the reasoning. In the first two rounds a second agent checked each finding. The first round found 4.34 to 4.38 and weak spots in the new checks. The second found 4.39 to 4.43 and more weak spots. The weak spots are corrected. The third, by reading only, found no new bug: one more, really rare way into 4.37 (written there), and two protections in `aa70ce4` that no check covers, both for really rare moments: `photo-picker.tsx:331` (a tap on a tile in the moment a photo closes) and `:235-241` (painting fails while that photo is open again). No checks were added for them. The fourth, of the last four fixes, found 4.44 to 4.46 and one older check that no longer tested anything, which is corrected.
- Two quick presses of Escape or Back still close two photos. They are ways to leave, so they work at once.
- Not checked: Safari, Firefox, real phones.

Merged on 24 December 2026 (`c328fd0`). How stage 1 starts: from the newest `origin/main` if this branch is merged by then. If not, from `refactor/0-photo-covers`. In both cases merge `refactor/audit` in, for this file, `scripts/measure-speed.mjs` and the layout baseline.

## Stage 1

Branch `refactor/1-loading`, from `origin/main` = `c328fd0` (pull request 38 merged), with `refactor/audit` = `3d221cf` merged in.

- The owner's answer on 4.44, given on 24 December 2026: "Yes, fix the problem." It is done here, in a commit of its own, so that it doesn't wait for stage 2.
- 9.2 is done here too, as decided at checkpoint 1.

What each item changed and what was measured is written in the item itself, under "Done".

### What the reviews found

New agents that hadn't seen the reasons for the changes reviewed the stage on 24 December 2026. Every finding was tried again in a browser, or against the stand-ins, before it was called real, except where it says otherwise. The owner decided on the rare ones the same day: "left" means that.

First round: the data and the map, the screens, the styles and the checks, and how the parts fit together.

| Found | What was done |
|---|---|
| "Submit a report" gives no sign while the account is being read, then starts by itself | fixed, 2.49 (caused by 2.26) |
| A dialog opens over what the person went on to do | fixed, 2.50 (caused by 2.27) |
| A language whose file failed once isn't asked for again | fixed, 1.28 (caused by 1.11; no second language is on yet) |
| After a short loss of connection at the start, live updates come back late | fixed, 2.54 (caused by 2.26) |
| The stand-in loses an account that Supabase keeps | fixed, 5.29 |
| Other answers to a session's renewal | fixed, 1.29 (approved) |
| A vote takes about 50 seconds while the sign-in service is down | left, 1.30 (old) |
| An empty screen after "I agree" while the map's code stalls | left, 1.31 |
| "Try again" while offline ends on the browser's error page | fixed, 1.32 (approved) |
| A translation tool that changes the terms before the page's code runs | the colour is fixed, 1.33 (approved) |
| The setup opens over what was started on a very slow first visit | left, 2.51 |
| A saved account is called "Anonymous account" at first | approved for stage 3, 2.55 |
| The list goes on saying "Loading" | left, 2.56 |
| The tab's title while the setup is open; the simpler map in a background tab | old and small, for stage 2: 2.52, 3.22 |
| The terms turn English while they are read, once there are other languages | for stage 3, with 1.13 (tried by the reviewer only) |
| The same problem as 2.7 | already here, for stage 2 |
| The check for 4.44 didn't try the photo itself, only "Add cover" | fixed: a tablet too. With only half of 4.44's fix the old check passed (tried by the reviewer) |
| The check "no other service is contacted" missed a WebSocket opened by the page's first script, and "the browser keeps nothing" looked only at two kinds of storage | fixed (the app does neither) |
| One condition of the check for the map's styles could never fail | fixed |
| Comments that named the wrong file or old reasons | corrected |
| `eslint-config-next` is still 16.2.4 beside Next.js 16.5.3 | approved for stage 2, see 10.1 |

Second round, on the fixes above:

| Found | What was done |
|---|---|
| 2.50 missed Back, Ctrl+K and a double click | fixed, 2.50 |
| Two ways to lose a press in the first moments | left, 2.53 |
| Dragging the map with the mouse ends the wait, and pressing the same button again starts its second again | left: both are what one would expect |

Third round, on the fixes of the second:

| Found | What was done |
|---|---|
| The double press was only half fixed | fixed, 2.50 |
| With everything loaded, a double press undoes itself | approved for stage 2, 2.57 (old) |
| The stand-in accepts tokens that Supabase would refuse | fixed, 5.29; two differences that no check depends on are left and written there |
| Three checks could pass or fail by speed on a very busy machine | two now wait for code that is held back; the third (a report within a second) has room to spare |
| Back while a dialog is on its way leaves ICEPik | left, see 2.50 |

Fourth round, on the fixes of the third and once more on the whole stage. The reviewer also broke a copy on purpose in a dozen ways, and each time the check meant for it failed:

| Found | What was done |
|---|---|
| While a dialog is on its way: a double tap zooms the map, a finger on the map doesn't end the wait, and a very busy phone can lose a press | really rare: for stage 2 with 2.57, see 2.58 |
| Enter pressed twice loses the press | left, added to 2.53 |
| One sentence in 2.54 wasn't quite true | corrected |

Fifth round: two new agents on the three fixes that the owner had approved (1.29, 1.32 and 1.33). They found no real problem in 1.29 and 1.33:

| Found | What was done |
|---|---|
| "Try again": a stalled connection, old sightings, and the keyboard's focus | really rare: for stage 2, see 1.34, 1.35 and 1.36 |
| "Clear this device" while the sign-in service fails | covered by 5.2, which is approved for stage 2, see 5.30 |
| Two more really rare things about sessions, both older than this work | left. The details are with the owner and follow here once 1.29 is live |
| The stand-in refused sessions only in Supabase's older format, so a mistake in reading the current one would have passed every check | fixed: with such a mistake put in on purpose, 10 of 41 checks fail |
| No check covered a server action that has to renew the session itself | fixed, one new check: with that protection taken out on purpose, it fails |
| A theme check could fail on a busy machine | fixed: it waits for the frames it looks at |

### The end of stage 1

Every number, with the command that shows it, is in `PROOF.md`. Every single run is in `docs/speed/stage-1.json`. `main` (`7507d8f`) is merged in at `86b6685`, and there is nothing newer on it.

Speed, both builds measured in the same sitting on 25 December 2026, 7 runs each, slowdown 3.65:

| What | `0b2af95` | `fd76638` | Target |
|---|---|---|---|
| Terms screen visible, first visit | 2.78 s | 0.64 s | 1.5 s: met |
| Downloaded to show it | 576 KB | 239 KB | 275 KB: met |
| First pin, returning person, empty cache | 3.72 s | 3.09 s | 2.5 s: missed, due at the end of stage 2 |
| "I agree" reacts to a tap | 2.83 s | 2.11 s | not slower: met |
| From "I agree" to the first pin, tapped at once | 1.29 s | 1.15 s | not slower: met |
| The same, tapped after 5 seconds | 1.04 s | 1.08 s, no proven difference | not slower: met |
| JavaScript to show the terms | 316 KB | 151 KB | 185 KB: met |
| Main thread blocked while the map loads | 1.14 s | 1.09 s, no proven difference | 0.3 s: missed |

An agent that had only the repository and `PROOF.md` built both versions again and measured 0.61 s, 239 KB and 3.05 s for the first three rows. Its run missed "not slower" for the tap after 5 seconds by 21 ms. Measured again with 15 runs each, it was 0.90 s before and 0.87 s now, so it isn't slower. "The checker" in `PROOF.md` has all its numbers. Three more such agents ran every bug fix and every flow check again. All their numbers were the same. They corrected some sentences, and the count of security reports for Next.js (38, not 40).

Opening the report form and the profile menu stays under the goal of 200 ms. A key in the search, moving the map, opening a pin and opening Settings miss it, as before. Not measured: Spanish and Indonesian. On 25 December 2026 the owner asked to leave the translation alone until it is checked.

Checks on the final build: see "Every check" in `PROOF.md`. In the made-up language `en-XA` the layout differs from the baseline at 36 places, all in the card of a sighting on computers and tablets. Pull request 33 caused that: it shortened "2 confirmations" to "2 yes". With those four texts put back in a scratch copy, all 286 screens show 0 differences. The accessibility check fails as often as at the baseline: 4 times in English and 76 times in `en-XA`, all for the reasons in items 10.2 to 10.4.

### Where the code is now

For whoever works on the app at the same time, the translators above all:

| Was | Is now |
|---|---|
| `app/globals.css` | The colours, page basics, buttons, terms, lava lamp and safe areas are in `app/base.css`. The rest stays in `globals.css`, which `map-app.tsx` imports instead of `layout.tsx` |
| `app/_components/leaflet.ts` | Gone. MapLibre and `readableLabels`: `app/_components/vector-map.ts`. `hasWebGL2`: `lib/webgl.ts`. Loading it: `app/_components/map-files.ts` |
| `POLICY_VERSION` in `policy.tsx` | `app/_components/policy-version.ts` |
| `photoAccessFor` in `photo-picker.tsx` | `lib/photo-access.ts` |
| The storage keys for the terms, the language and the moving background in `lib/device-storage.ts` | `lib/start-script.ts` |
| `EN` in `lib/i18n/core.ts` | `lib/i18n/english.ts` |
| The first read of the sightings in `lib/use-live-sightings.ts` | `lib/first-sightings.ts` |
| Making the browser's Supabase client in `map-app.tsx` | `useClient` in `lib/supabase/client-code.ts` |
| Loading the outline in `map-app.tsx` and `sightings-map.tsx` | `loadOutline` in `app/_components/map-files.ts` |
| The dialogs' imports in `map-app.tsx` | `app/_components/dialogs.tsx`; Settings and the setup share `settings-and-setup.ts` |
| `app/icon.svg` | `app/icon.png` |
| The package `leaflet-providers` | Gone. The map's address and credit are in `sightings-map.tsx` |

New: `app/_components/map-code.tsx` (loads the map screen), `lib/later.ts` and `lib/idle.ts` (code that loads later), `lib/supabase/renewals.ts`, `scripts/measure-speed.mjs` and `scripts/demo-sql-check.mjs`.

## Stage 2

### Where the code is now (stage 2)

`map-app.tsx` had 2,957 lines at the start of stage 2 and has 1,388 now. `sightings-map.tsx` had 920 and has 622. What left them:

| Was in `app/_components/map-app.tsx` | Is now |
|---|---|
| Search: the box, its results, the searched place's pin | `search-box.tsx`; what a result is: `searched-place.ts` |
| Reporting: the banner for choosing a spot, the check of the spot, the form's window | `reporting.tsx` (`useReport`, `PickBanner`, `ReportDialog`) |
| Choosing Home or Work on the map, naming a place | `place-choice.tsx` |
| The card of a sighting or a group | `open-card.tsx` |
| Your location on the map, and the setup's look at it | `my-location.tsx` |
| The panel's cards (the sightings in view, Your places, Know Your Rights, the counts) | `panel-cards.tsx`; the rows of sightings: `sighting-rows.tsx` |
| The message at the top | `lib/use-notices.ts` and `notice-box.tsx` |
| The notice for new sightings nearby | `lib/alerts/nearby.ts` |
| "Submit a report", + and − | `map-buttons.tsx`; whether they show: `lib/flag.ts` |
| The part of the map that nothing floats over | `free-map.ts` |
| Measuring heights for the stylesheet | `lib/use-measured.ts` |

| Was | Is now |
|---|---|
| The map behind the pins (vector, images, the ways back from a failure), in `sightings-map.tsx` | `base-map.ts` |
| Staying on the covered places, in `sightings-map.tsx` | `stay-in-area.ts` |
| The pins and circles, in `sightings-map.tsx` | `pin-layer.ts` |
| `photosAvailable` in `app/actions/photos.ts` (asked for by the browser) | `lib/photo-server.ts` (comes with the page) |
| `clockTime` in `lib/sightings.ts` | `formatTime` in `lib/i18n/format.ts`, which it only called |
| The titles in the metadata of `app/page.tsx` and `app/demo/page.tsx` | `<title>` in the same files |

New: `instrumentation-client.ts` and `app/api/map-files/route.ts` (the map's files are asked for sooner, 1.37 and 1.38), `lib/pin-check.ts` (loads the check of a spot, `lib/pinnable.ts`, with the report form instead of before the pins, 1.45), `lib/leaflet-parts.js` (the parts of Leaflet that ICEPik uses; `next.config.ts` puts it in Leaflet's place, 1.46), `lib/i18n/formatters.ts` (keeps the browser's number and plural rules), `lib/motion.ts` (`still`: less motion is asked for), `scripts/lib/opened.mjs`, `live-feed.mjs` and `sender.mjs` (for the checks).

### What the review of stage 2 found

Six new agents that hadn't seen the reasons for the changes read the whole stage on 25 and 26 December 2026, each a part of it. Every finding was tried again in a browser before it was called real, on the code of the stage and on the code before it.

| Found | What was done |
|---|---|
| A drag that ends the flight to the person's city leaves all pins in one circle | fixed, 3.1 (caused by 3.1) |
| A sighting that comes while two fingers are on the map leaves the others grouped for the wrong zoom | fixed, 3.1 (caused by 3.1) |
| Tab to a pin to the right of the map or below it: it isn't brought into view | fixed, 3.16 (half done before) |
| A double press on "Use this spot" or "Back to the form" after "Move pin" posts the report, or throws it away | fixed, 2.57 (old) |
| "Set on map" pressed twice saves Home where the second press lands | fixed, 2.57 (old) |
| Two taps on the map for Home: the second one presses a button of the setup (found while fixing the two above) | fixed, 2.57 (old) |
| A message stays after another one was closed while the browser asks for the location | fixed, 2.59 (caused by 2.15) |
| Far to the west, Hawaii and other places can be in view without their pins | left, really rare, 3.14 |
| The search's star drops a report that is being placed | left, really rare, 2.60 (old) |
| Nothing checked that pins get their names | a check, 1.42 |
| AUDIT.md said that the build notices every missing part of Leaflet, and what happens when the check of the spot isn't downloaded | corrected, 1.46 and 1.45 |
| Comments that named a file that isn't there, or promised too much | corrected |
| After "Clear this device", the live updates of whoever agrees next start with the old account's token | fixed, 5.2 (caused by 5.2) |
| "Clear this device" around the moment alerts are turned on, or without a connection: the alerts' row can stay on the server (three cases) | really rare, 7.31, for you to decide (two older and better than before, one caused by 5.2) |
| Three of the translators' tools stop at the first screen | fixed, 3.1 (caused by 3.1) |
| Six checks that could pass although the app was wrong: the map with less motion, the circle around the person's dot, the keyboard after a dialog opened, requests that are still open while the device is cleared, a message that never came, a reload that didn't fail | stricter now. The first four fail on copies that were broken on purpose |
| `setup-flows.mjs` run whole failed at one check; the sender's stand-in gave the network back too early; the accessibility check saw almost no pins any more | corrected |
| A circle pressed during the flight to the person's city takes the map to a place without sightings | fixed, 3.1 (caused by 3.1) |
| A double press on "Cancel" above the map starts a new report, on phones and tablets | 2.61, approved for stage 3 (it was there before stage 2) |
| Two fingers put down without moving during the first flight leave the pins in one circle | 3.23, left: really rare |

A seventh agent read the last two fixes. It found two more really rare things, which are written down in 3.1 and left. So the review ended there.

### Tried in Safari's engine

Safari only runs on Apple's devices. Its engine, WebKit, also exists for Linux, made by the people who make Playwright (WebKit 26.6). On 26 December 2026 the flow scripts for the setup, the recovery and the photos ran in it for the first time, part by part, on the build with the later font (1.9). It lay in a scratch folder: nothing of it is in the repository or in `package.json`.

Of 766 checks, 747 passed, and three parts stopped early. Each failure was looked at, and none is a mistake in ICEPik:

- Finger drags, pinches, double taps and a slowed processor are made through Chromium's own tools, and do nothing in WebKit.
- Notifications and reading the clipboard can't be allowed there. Copying the recovery key works.
- "Try again" after a file failed: WebKit doesn't ask again for a file that Playwright itself stopped. When the server failed (the connection cut, or an error 503), the button brought the map and its pins every time, 4 of 4, as in Chromium.
- The Enter key's name on the phone's keyboard (`enterKeyHint`) doesn't exist in the Linux version.
- Four checks depend on where a button is or how fast the test presses: the + key right after −, the logo, a circle outside the window, a double tap on a photo's tile. ICEPik did the right thing in each.
- WebKit asks for the font before the map's files also for someone who comes back, as every browser did before 1.9.

Not tried this way: alerts, touch, the iPhone's keyboard and Home Screen, HEIC photos, VoiceOver. They need a real iPhone.

### The end of stage 2

Every number, with the command that shows it, is in `PROOF.md`. Every single run is in `docs/speed/stage-2-final/`. Both builds measured in the same sitting on 26 December 2026, 7 runs each, slowdown 5.5. "Checker": an agent that had only the repository and `PROOF.md`, slowdown 5.2. The last build is `d572e19`.

| What | `0b2af95` | `d572e19` | Checker | Target |
|---|---|---|---|---|
| Terms screen visible, first visit | 2.83 s | 0.66 s | 0.63 s | 1.5 s: met |
| Downloaded to show it | 576 KB | 240 KB | 240 KB | 275 KB: met |
| First pin, returning person, empty cache | 3.79 s | 2.46 s (2.40 in the sitting before) | 2.37, 2.37 and 2.34 s | 2.5 s: **met, but not by much** (32 of 35 runs) |
| "I agree" reacts to a tap | 2.85 s | 2.28 s | 2.01 s | not slower: met |
| From "I agree" to the first pin, tapped at once | 1.29 s | 1.03 s | 0.98 s | not slower: met |
| The same, tapped after 5 seconds | 1.04 s | 0.84 s | 0.83 s | not slower: met |
| JavaScript to show the terms | 316 KB | 152 KB | 152 KB | 185 KB: met |
| A key in the search | 256 ms | 64 ms | 48 ms | 200 ms: met |
| Opening a pin | 560 ms | 384 ms | 320 ms | 200 ms: missed |
| Opening Settings | 296 ms | 280 ms, no proven difference | 224 ms | 200 ms: missed |
| Moving the map | 220 ms | 252 ms, no proven difference | 264 ms | 200 ms: missed; in Chrome's own record no difference was found |
| Main thread blocked until the page is quiet | 1.31 s | 1.31 s, no proven difference | 1.01 s | 0.3 s: missed |

The first pin was a tie with its target until the font came later for people who come back (1.9). What stands in the way of more, and what was tried last, is in `PROOF.md` ("The first pin").

All checks pass on the final build, except the four known failures of the accessibility check (10.2 and 10.3; 10.3 is there in dark mode too when it is asked for). Five agents with only the repository and `PROOF.md` ran the commands for stage 2 again: four on the build before the later font, one on the last build. The numbers of the checks, the bugs and the sizes were the same (the bug row of 7.5 and 7.28 depends on chance). The times fit within 10 percent, except those of the taps, of "I agree" and of the blocked main thread, which change by 10 to 40 percent from one sitting to the next. They corrected many sentences of `PROOF.md`, above all what the bug table shows and what it doesn't, and which problems stage 2 caused that are still there (1.9, 1.39, 1.41, 3.1, 3.14, 3.23, 7.30, 7.31).

## The Translate button

"Translate with Google" under a sighting's description, on the branch `translate-descriptions` (pull request nthanvii/icepik#42). It isn't one of the items below: it was made during this work. The owner asked for it to be finished so that it needs no audit later, so its audit is here. It was merged switched off on 28 December 2026 (`descriptionTranslation` in `lib/features.ts`), and switched on with the policy text of 29 December 2026. How it works: `docs/database-handoff.md`, "Sighting description translation".

### What was found, and what was done

"First version" is `da58aa7`. The reviews were made by new agents that hadn't seen the reasons for the code, and further agents tried to refute each finding. Everything here was seen in a browser, a database or the server's log before it was called real.

| ID | Found | How often | Done |
|---|---|---|---|
| T.1 | First version: a vote waited until the translation was there (4.8 of 5 seconds), because a browser sends server actions one at a time | often | a route of its own, `POST /api/translate` |
| T.2 | First version: each look at the same sighting was paid for again (three looks, three requests to Google) | often | each translation is saved once per sighting and language, without who asked, and goes when its sighting does |
| T.3 | First version: Google's badge needed the font Roboto, which iPhones and most computers don't have | often | the PNGs instead of the SVGs |
| T.4 | First version: the badge replaced ICEPik with Google's page | sometimes | a new tab, and screen readers say so |
| T.5 | First version: after "already in your language" the button looked usable, but a press did nothing | sometimes | it looks and says that it is off |
| T.6 | First version: on a computer the button was 19 px high | often | at least 24 px |
| T.7 | First version: when something failed, nothing was written down, so nobody could have found out why | rare | one line in the log for each failure, never with a text, an id or a language |
| T.8 | First version: Google's key was in the address it was sent to, where logs show it | always | in a header |
| T.9 | Before the first review: an answer from Google that stopped halfway kept the reader waiting for minutes. Node 22's `fetch` can miss the signal to stop when it is told to refuse redirects (`redirect: "error"`) | rare | `redirect: "manual"`: the key still goes to no other address, and the signal works. A second timer around every request was there for a while and isn't needed any more |
| T.10 | Before the first review: a description changed by hand in the moment a translation began could get the old text's translation | practically never | the sighting's row is locked for that moment |
| T.11 | First review: running the photo migration again stopped the deletion of translations, without an error | rare | the deletion is a function and an hourly job of its own |
| T.12 | First review: on many phones the message after a press, and Google's badge, came up below the visible part of the card | sometimes | the card scrolls them into view |
| T.13 | First review: with large text the button didn't wrap, and the card scrolled sideways | sometimes | it wraps |
| T.14 | First review: "This description is already in your language" isn't true for people who use ICEPik in another language than their own | sometimes | the text names the language: "already in English" |
| T.15 | First review: a database that said nothing kept the reader waiting, and lost a translation that was ready | rare | 5 seconds for each question. A ready translation is shown even if it can't be saved |
| T.16 | First review: the log didn't say why the database failed when it gave no code | rare | the number, or "nothing" |
| T.17 | First review: an answer that the table can't hold was paid for again by every reader | practically never | it counts as no answer |
| T.18 | First review: where the badge had a line of its own, it was still the short one | often | the long one, if it fits |
| T.19 | First review: the button's check failed as soon as the button ships switched on, and some checks passed on broken copies | always | checks can switch a shipped feature off, and there are 17 more checks |
| T.20 | First review: no check in the repository ran the new SQL | always | `scripts/demo-sql-check.mjs` runs it on a throwaway Postgres |
| T.21 | First review: sentences in the handoff that weren't true, or missing, and a policy draft that could be misread | always | corrected |
| T.22 | While taking the pictures for the owner: on narrow phones the card scrolled 22 to 32 px further than it had to | sometimes | the badge gets its picture only once its size is known, before anything is painted. That also keeps Safari from loading both badges |
| T.23 | Second review: whoever had scrolled past the first line of a long description, down to the button, got no scrolling at all. A longer translation then pushed the badge and the button under the bottom edge (390x664: from about 160 characters) | sometimes | the card scrolls to the row under the text |
| T.24 | Second review: the SQL check missed 13 of 34 deliberate mistakes, for example a cleanup that deletes everything, or tables open for the secret key | always | it misses 2 now: a day that isn't counted in UTC (Supabase's database runs on UTC), and the lock of T.10 (seen only with many connections at once, which was tried separately) |
| T.25 | While merging: Spanish and Indonesian were switched on on 28 December 2026, and no check pressed the button as a reader of either | always | the check opens a card in each language that is on: its language goes to our server and to Google, the button and the badge fit on a small phone, and another language picked meanwhile starts the card fresh |
| T.26 | Last review: at 200 percent text an error message can be taller than the visible part of the card, and then its first line was cut off (390x844: 35 of 179 px, in Indonesian 80 of 224; on very small phones from 150 percent on, on their side from 125) | rare | the card stops at the message's first line, also after a second press by keyboard, which the first repair had missed |
| T.27 | Last review: the owner's steps for switching on left out where the policy text goes, that Google's disclaimer stays English and how the check accepts that, that changed translations are logged and stamped, and that "Your choices stay on this device." in Settings stops being true for the language | always | the steps name them; `scripts/i18n/check.mjs` accepts a text that stays English if its note says so |

A review looked only at the fixes T.22 to T.24 and at T.9's second repair. It found no fault in them; what it saw besides is in the next table. Two more agents then reviewed the button together with Spanish, Indonesian and the choice of language on `main`, others tried to refute what they found, and one more reviewed the repairs: T.26, T.27, and some rows of the next table.

### Rare problems that were left

None of them loses a report or shows anything to the wrong person.

| What has to happen | What goes wrong | Advice |
|---|---|---|
| The owner turns on Vercel's Attack Challenge Mode | The button probably fails with "try again", because its request carries no cookies. Not tried | know it, nothing to do |
| The owner changes a description by hand, or somebody picks another language in a second tab, while the card is open and the keyboard's focus is on the button | the focus is lost once. The next Tab brings it to the new button | leave |
| Google goes on sending after the 8 seconds | the connection stays open a little longer. The reader has the message long before | leave |
| The description's first line and the row under it don't fit on the screen together: a phone on its side, a very low one (320x568, 375x553), or large text on a small phone | the text's start stays in view, so the badge, or part of the button, waits below until the reader scrolls | leave: the reader wants to read first |
| Text at 150 percent or more in a computer window less than about 600 px high, or at 200 percent on a phone of 320x568 | the badge, or a third of a message, stays below the visible part, because there the whole card scrolls and not its middle part. The same at 1024x768 with 200 percent, under descriptions of about 200 characters or more | leave |
| Indonesian at 200 percent on a small phone on its side (568x320, 667x375) | the word "Terjemahkan" is wider than the button may be, so the text part scrolls 43 px sideways, or the word sticks out by 33 px. For the moment of waiting, "Menerjemahkan…" does it at 320x568 too (34 px), and English at 568x320. The whole card scrolls sideways on its side without the button too, by 87 and 41 px | leave. Tried and works: `min-width: 0; overflow-wrap: anywhere` on `.translate-row .text-button` |
| A second tap in the same moment and on the same place, on the right part of the button | "Show original" is shorter than "Translate with Google", so Google's badge lies under the finger by then, and Google's page opens in a new tab. The link says nothing about the sighting | leave |
| A phone exactly 387 px wide with text at 125 percent, or 353 px with 137 percent (no common phone) | the badge takes a line of its own although a shorter one fits beside the button | leave |
| Safari on a screen with one pixel per point (an old external monitor) | it loads the sharper badge too, 6 KB | leave |
| Google answers with half an emoji | the reader sees it, but it can't be saved: the next reader waits up to 15 seconds and pays for it again | leave |
| A vote extends a sighting in the same milliseconds in which the hourly cleanup deletes the links of expired ones (older than this feature) | the links and photos of that sighting go, though it stays on the map. 0 of 40 aimed tries | leave: the simple fix would break "deleted within an hour" |

On `main`, and over by itself: between 19:46 and 20:04 UTC on 28 December 2026, while the Spanish and Indonesian files were in the app but switched off, returning visitors downloaded both for nothing, about 45 KB (`app/api/map-files/route.ts` counted the languages that are on, not the files). `setup-flows.mjs --only loading` fails on `c82d612` because of it. Since stage 3 the start script asks only for the texts of the phone's language (1.12, 1.48).

Seen in other code on the way, for stage 3: `next dev` rewrites a block in `AGENTS.md`, also when `alerts-flows.mjs` starts it, so that change can slip into a commit (`agentRules: false` in `next.config.ts` would stop it). After a vote, the line "Your vote" is below the visible part of the card on phones; the pressed button and the thanks are in view. The searches for an address (`app/api/search`, `app/api/reverse`) set no time limit for Nominatim (read, not tried). At very large text the card itself scrolls sideways, also without the button: by 4 px at 320x640 and 39 px at 667x375 with 200 percent, by 15 px at 568x320 with 160 percent. On the demo's screen for a forgotten password, one line reads at 4.11 to 1 at 360x667 in light mode, and at 320x200 the screen can't be reached: both go with the demo. At 320x200 the search field's shadow lies over the card's grey text, which reads at 4.35 to 1 on a black map (the same kind as 10.3: the real map is light there).

`lib/turnstile.ts` asks Cloudflare in the same way as T.9, but isn't affected: about 50 stuck, silent and half-finished answers in production builds all ended after 5 seconds.

### Tried without finding anything

- The database: 13,023 random changes on 24 connections at once. No deadlock, and every character was counted once. Twelve readers at the same moment make one request to Google.
- Google silent, stuck halfway, dripping or endless: the reader has an answer after 8.1 to 8.2 seconds. An answer of 60 MB: 4.9 seconds.
- Requests from other sites, with other methods, with odd ids or languages: refused. No key, text or id in the server's log.
- Double presses, closing the card, another language or theme halfway, a sighting that goes meanwhile, no connection, errors 403, 429 and 500.
- Keyboard, accessibility tree and announcements, widths from 320 to 1920 px, 400 percent zoom, more space between letters and lines, forced colors, and long, Arabic, emoji and HTML texts.
- With the button off, the page has the same HTML as on `main`.
- Safari's engine (WebKit 26.6) and Firefox 155: pressing, scrolling, the badge, the dark mode and the keyboard.
- Google and the database slow, silent, refusing or stuck halfway in 45 combinations, in a production build: the longest request took 27.4 of its 30 seconds. 12,000 requests for a saved translation left nothing behind on the server.
- Every order of the four newer migrations, each run twice: the same database each time.

`alerts-flows.mjs --only teardown` stopped once on this branch, with the button off, and passed in both repeats. Probably a race in the check itself; not proven.

Not tried: the real Google, Vercel and Supabase, real phones, and real screen readers.

### Checks on the last version

| Check | Result |
|---|---|
| `scripts/translate-flows.mjs`, the button's own check | 105 of 105 |
| Setup, recovery, photos and alerts, button off | 1,126 checks; 1,125 passed at once. The other, the double tap below, passed in all three repeats |
| `scripts/demo-sql-check.mjs` | 10 of 10 |
| Layout, button off, 7 sizes | 286 screens, no difference |
| Accessibility, button on, 9 sizes, light and dark, with three pressed states | 1,398 screens. 10 failures, all known or outside the button: 10.2, 10.3, the demo's screen and the search field's shadow (above) |
| Glass colours | 566 of 566 |
| The database on a private Supabase, up to 24 connections at once | 80 of 80 |
| The whole way: browser, server, private Supabase, stand-in for Google | 14 of 14 |
| Safari's engine and Firefox | 34 and 32 of 35. One is the extra 6 KB above; the three in Firefox come from the test tool (it can't simulate dark mode there, and shows no focus ring after a scripted focus) and passed when tried by hand |
| Types and lint | clean |
| `npm run i18n:check` | only the button's 13 texts, in Spanish and Indonesian. They came to `main` after it, in `741109a` |
| Size with the button off | 1.2 KB more JavaScript (compressed, all pages together) |

Two of these checks fail on `main` alone. "The choice under it works after half a second" (`setup-flows.mjs --only twice`) pressed the choice of light or dark, but since 28 December 2026 the choice of language is in that place; and `--only outdated` expected the account right after the terms. ICEPik does the right thing in both, and both checks were repaired on this branch. A third, the double tap on a photo's tile, fails now and then on `main` too: it depends on how fast the test presses (known since stage 1).

## Stage 3

Started on 28 December 2026 from `704cf87`. Spanish and Indonesian are complete and switched on, so the brief's condition for this stage is met.

### The owner's answers, 29 December 2026

- **Yes,** each by its own number:
  - Database: 9.1, 9.3, 9.4, 9.5, 9.6, 9.7, 9.10, 9.11, 9.12, 4.33
  - Loading, map, reports: 1.14, 1.15, 1.26, 2.19, 2.47, 3.11, 4.7, 4.8, 4.16, 4.17, 4.18, 4.23, 4.24
  - Accounts: 5.4, 5.9, 5.10, 5.11, 5.14, 5.15, 5.24, 5.27, 5.28
  - Setup and alerts: 6.5, 6.18, 6.28, 6.29, 7.6, 7.7, 7.11, 7.12, 7.13, 7.15, 7.18, 7.19, 7.24
  - Styles: 8.3, 8.4, 8.5, 8.6, 8.7, 8.8, 8.9, 8.10
- **No,** they stay as they are: 2.33, 3.12, 4.10 (its database part too), 4.11, 4.19, 5.13, 5.26, 7.8, 7.17, 7.29, 9.8, 9.9
- **Approved before:** the other stage 3 items in the overview, and the part of 1.12 that was left for this stage.

Which option, where an item has several:

- 9.1: (a), delete the photos. The policy stays as it is.
- 9.4: the plain insert right. The list of columns belongs to 9.9, which is a no.
- 9.10: drop `set_my_language`, `preferred_language`, `sightings_near` and `sighting_votes.created_at`. Keep `verification_score`.
- 4.16: correct `PLAN.md` instead of showing the reason.
- 5.10: only while ICEPik is open. Nothing new is kept on the phone, so the policy stays as it is.
- 7.6: (1), forget the spot.
- 7.7: take the spot again when coming back leads to a refresh.
- 8.5: leave the thin line above the buttons alone.
- 8.6: keep today's width.

For what is done, the last column of the overview names the commit.

Also asked for by the owner, on 28 December 2026: the demo at `/demo` is deleted ("yes, delete the demo in stage 3"). Done in `ff4ff03` and `27da07c`: the page, its code, its SQL file, its variables and its parts of the checks. What it kept in a browser goes when ICEPik opens (`setup-flows.mjs --only gone`).

### Four parts

| Part | Branch | What | State |
|---|---|---|---|
| 1 | `refactor/3-database` | The database | done, nthanvii/icepik#44 |
| 2 | `refactor/3-reports` | Loading, map, search, reports and photos: the items 1 to 4 that aren't in part 1 | done, nthanvii/icepik#45 |
| 3 | `refactor/3-accounts` | Accounts, setup, Settings and alerts: items 5 to 7 | done, nthanvii/icepik#46 |
| 4 | `refactor/3-styles` | Styles and the rest: items 8 and 10 | done, nthanvii/icepik#47 |

Within a part, privacy and bugs come first and tidying last, so that the work can stop at any point. What was finished on `refactor/3-rest` before this plan is moved to these branches.

### Part 3 of stage 3: really rare, so nothing was changed

- 7.6: the browser's question about location was closed (not answered with "Block") while a spot from an earlier visit is still stored: the hint says there is no spot to watch yet, though there is one.
- 7.31, the first case: alerts are being turned on in one tab while the device is cleared in another, within the same few seconds.
- 5.28: the account was saved, but its recovery key failed only after a second or so. The message says so and names Settings, but Settings itself doesn't show the sentence "This account has no recovery key yet" until it is opened again. New with stage 3; tried by the reviewer.
- 5.9: the answer to a reset got lost and making the new key failed too. The first message is right (the password was changed), but pressing the button again says that the username and key don't match. Tried by the reviewer.
- 5.9: the answer to "Save account" got lost, and the person then chose another password and saved again: the message speaks of the current password, which this form doesn't ask for. Read in the code only.
- 5.10: logged out elsewhere, logged in again, and the account deleted within the hour: "You were logged out" may show for a moment before "Your account was deleted". Read in the code only.

### Part 3 of stage 3: what its review found

A new agent read the whole part and tried it in a browser. It found nothing about privacy or security. Fixed after it, both new with 5.10: after "Log in" in the message about being logged out, Settings opened at Log in every time from then on, also for people who were logged in again; and Back from that form led to the section that was open last, without the keyboard's focus. The check is in `recovery-flows.mjs --only sessions`: it fails on `01c5ed6` and passes on `d445df0`. The other four things it found are really rare and in the list above.

### Part 4 of stage 3: what its review found

A new agent compared every rule of the old style files with the new ones, and about 45 screens in a browser. No rule was lost, doubled or put in another order. It found nothing about privacy or security. Fixed after it: a very faint line across the lamp behind Log in, where its blurred part ends (new with 8.2), and nine comments that named the wrong style file after the cut (8.14).

A second agent then read the fix for the line, at 9 sizes and 68 window heights. It found nothing wrong in it. Its check only saw a line one pixel high, not a wider gap; it sees both now, and one more comment is corrected (`78db24f`).

A third agent read the last changes, about the first pin (1.12, 1.47, 1.48), and tried them in three languages. It found nothing that a person would notice. Fixed after it: a check that looked at too few files, a way of finding each language's texts that would have failed for a language in another alphabet, and four comments. A fourth agent read those corrections and found two more things that only matter for the next language: while it is switched off, everyone who comes back would have downloaded its texts; and alphabets with separate vowel signs, like Hindi's or Thai's, weren't recognized. Both are fixed. A fifth read that fix (`86a9a64`): it is right for today's app, and what it found is in the list below.

The checker of `PROOF.md` then found that `alerts-flows.mjs` stopped in 5 of 6 runs, after "Clear this device". The check was wrong, not ICEPik: the setup comes back on a cleared device, as it should, and lay over the button that the check pressed next. It leaves the setup out there now, as in its steps before (`ced97fd`): it stopped in 2 of 2 runs before that, and passes since.

Really rare, so nothing was changed:

- The language changes in another tab, and just then the dialogs' texts of the new one can't be downloaded: ICEPik goes to English, although the map's texts are there. It comes right by itself once the connection is back, or when the person returns to ICEPik (1.48).
- For the next language, and it only costs speed (`app/api/map-files/route.ts`, 1.48). A language that is switched on with a text missing also needs the English file, and the page doesn't ask for that one early. A language that is switched off and still has English's longest text untranslated would be taken for English. `npm run i18n:check` reports both. `setup-flows.mjs --only loading` names its three languages by hand, so a new one has to be added there.
- 10.2, in Spanish and Indonesian at 360x667 in light mode: see its row.
- "Delete my account" on a device without an account, and Close while a recovery key is being made, are switched off but still take the hover and pressed colour. Older than stage 3; 8.10 names three other kinds of button.
- With "Know your rights" open, "Log in" in the message about being logged out puts the focus on the Settings window, not on the form's heading (5.10).
- With a recovery key on screen in the setup: "Log in" in that message, "Yes", and then back to the setup shows the key again, and closing no longer asks. Read in the code only.

### Found on the way, without a number yet

For the owner to decide. Nothing of it is changed.

- `/api/search` and `/api/reverse` set no limit of their own on how large a request may be: the whole body is read before the search text is cut to 200 characters. Only ICEPik's own pages may ask (`fromThisSite`), and Vercel refuses a body above 4.5 MB. A limit of a few kilobytes would be enough.
- `next dev` rewrites a block in `AGENTS.md`, also when `alerts-flows.mjs` starts it. `agentRules: false` in `next.config.ts` would stop it.
- After a vote on a phone, the line "Your vote" is below the visible part of the card. The pressed button and the thanks are in view.
- "Try again" under "Couldn't load sightings" and the photo in a sighting's card show no sign of a press. With less motion asked for, neither do the vote buttons, and on a touch screen neither do the choices of light or dark in the setup. All as before stage 3.
- At very large text (160 to 200 percent) the card scrolls sideways by 4 to 39 px at 320x640, 568x320 and 667x375.
- A message's 20 seconds go on while ICEPik is in the background, so a message that comes then can be missed. Only read in the code, not tried.

### Part 2 of stage 3: what its review found

Fixed in `dc51ddb`: two pins after a slow report was left and made again, or corrected after its answer got lost; 7 seconds of waiting at each press without a connection; a logo that can't load bringing up "Couldn't load" (1.14); an error message carried from one dialog to the next (1.14).

A second agent then read those fixes. Fixed after it: a new report on the spot of one whose answer got lost was taken for that one, and not posted; and a list of the map's files that didn't come was taken for ICEPik's own code (1.15).

A third agent read that fix too. Fixed after it: when the pin of a lost report came only while a new form for the same spot was already open, a second pin was possible. The form now remembers what was on the map when it was opened, not when Post was pressed. The check is in `photo-flows.mjs --only lost`: it fails on `0691077` and passes after.

A fourth agent read the two messages of `1d58a4a`. Fixed after it: what was changed while a report was on its way got lost without a word; "Connection lost" took the place of "may not have been posted" after 3 seconds; changes were called missing although a location was only typed and taken out again; after two presses the older one could have the last word; and one small point of privacy, on this branch only (details given to the owner). The checks are in `photo-flows.mjs --only slow,lost`: they fail on `1d58a4a` and pass after.

A fifth agent read those fixes. Fixed after it: "Connection lost" wasn't said at all when it had to wait for "may not have been posted"; it still took the place of "not all its photos could be added"; and a report made again with less in it than the first one was told that changes were missing. The checks are in `--only slow`: they fail on `9a6178e` and pass after.

A sixth agent read that. Fixed after it: a message that came while "Connection lost" was waiting was gone at once; and a street that was taken out by hand in the second report didn't count as a change. The checks are in `--only slow`: they fail on `e65ae1d` and pass after. A seventh agent read these last lines and found only really rare things.

Really rare, so nothing was changed for them:

- Leaving a slow report and making it again about 100 m further away, or with another kind, still makes two pins: ICEPik can't know that they are the same.
- A report whose answer got lost is looked for among the person's own reports that weren't known before. If the list hadn't loaded at the first try, an older one of the same kind on the same spot can be taken for it.
- When closing something takes more than half a second after the press, the rest of a double press isn't ignored (2.61).
- When a slow report is answered at last and its photos follow, Cancel is off again, and loses focus if it was there.
- Three forms for the same spot, one after the other while the answers hang: only the last one left is remembered, so a second pin is possible.
- "ICEPik can't find out whether it was posted" and then a press on Post again: if the first one was posted after all, a second pin is possible.
- After "Sighting posted" was said about a report whose form was closed, Post in a second form for the same spot makes a second pin. The person has been told.
- Two different reports hang, both forms are closed, the first is lost and the second arrives: "may not have been posted" shows for a moment, then "Sighting posted" takes its place.
- Three forms for the same report, the first two closed: when the first fails, "may not have been posted" can show although the third is posting it again.
- A report that was changed and posted three times, and whose first version arrives late: ICEPik says "Sighting posted", but the map has the first version.
- A slow report is left, its answer gets lost, and the same is posted again on purpose: the first pin is marked "Your post" only once ICEPik comes back into view or online. Only read in the code, not tried.
- A slow report is left, had arrived, and is made again without its details or counts: ICEPik says "Sighting posted", and the card that opens shows the first version, with them. ICEPik can't tell whether they were left out on purpose.
- A double press on the X of a message about a report closes "Connection lost" too, which comes in its place. The list still says how old it is.
- In a second form for a report that was left, the street isn't suggested, and the person types a location and takes it out again: ICEPik says that the last changes are missing.
- "Connection lost" comes while a photo is open large, and then a message about a report: only that one shows after the photo.
- Something was changed after the press, and a photo couldn't be added either: only the changes are said to be missing.
- A clear no from the server after the form was closed (too many reports, for example) is also called "may not have been posted". The reason shows when the person reports it again.
- While an answer hangs, a new report of the same kind on the same spot waits for it, until it settles or the page is loaded again.

### The review of pull request 45: what it found

A reviewer who hadn't seen the reasons for the changes read the whole pull request at `ee221d0`, on 29 December 2026. Nothing had to hold it up. Four things were worth fixing, and each check fails on `ee221d0` and passes after:

- After a lost answer, closing the form asked "Discard this report?" and then said nothing, although the report may be on the map. It now asks "Close this report? It may already be on the map.", a text the owner approved, and the notice "may not have been posted" shows afterwards (`7372be0`, `photo-flows.mjs --only lost`).
- A connection that broke off was called "Too many tries" (`e92dfa0`, the same check).
- At about 30 to 50 kbps, the first start showed the failure message after 30 seconds, although files were still coming (`707ac5f`, `setup-flows.mjs --only loading`).
- "You can add up to 3 photos" stayed after a photo was opened and removed (`dc0c973`, `photo-flows.mjs --only form`).

Two limits of the first fix: the question also shows when the phone was offline from the start, and the notice can show above the person's own report, when its pin came in the meantime.

Really rare, so nothing was changed for them:

- A script from outside ICEPik is refused, and the start takes more than 3 seconds: "Couldn't load sightings" shows until the code is there (`lib/start-script.ts`).
- One photo needs more than 60 seconds to send: ICEPik says that not all photos could be added, but that photo can still arrive.
- The server fails while making the page: the error screen shows `error.generic` and `map.list.retry` instead of words (`app/error.tsx`).
- A part of the page crashes and "Try again" repairs it: focus isn't put back (`app/_components/broken-part.tsx`).

A new agent read the four fixes. It found only really rare leftovers:

- After a lost answer, someone types a wrong count, presses Post and then closes the form: the old question comes, and no notice, as before the fix.
- A refusal because of too many tries (429) also asks "It may already be on the map". ICEPik can't tell it from an answer that never came (504).
- Tapping any report of one's own in the form's list closes the form without the notice, also an older one.
- When the first answer was lost, the connection is back and only the look for the report fails, the second press says "You're offline".

About the checks, the app is right in all of these: in `photo-flows.mjs`, "...and no other photo is sent behind it" can't fail, because Next.js sends one action at a time, and the "too far" round runs twice with the blue dot on. No check covers three rules: a closed form sends no photos, two closed forms with the same report send it once, and an earlier report of one's own on the same spot isn't taken for the new one.

## Areas read

Each area was read in full by a new agent, then a second agent opened every place its findings name and tried to refute them, and then I opened the places again before the findings came here. The files read are at the end of each area.

| Area | Read | Checked |
|---|---|---|
| 1. Loading and the app's shell | yes | yes |
| 2. The map screen | yes | yes |
| 3. The map itself | yes | yes |
| 4. Reports and photos | yes | yes |
| 5. Accounts and Settings | yes | yes |
| 6. The setup and small parts | yes | yes |
| 7. Alerts | yes | yes |
| 8. Styles | yes | yes |
| 9. The database | yes | yes |

Areas 4 and 6 were checked in a second session. There, nearly every bug was also tried in Chromium against the stand-in database, by other agents and in part by me. A further agent read each area fresh before seeing the findings, and one more tried to refute what was new. "Seen in a browser" marks what was seen. What could not be tried is said in the item. Where a trial slowed the processor (4 or 6 times, as Chrome's tools do), it says so. Safari, Firefox, real phones and screen readers were not available.

# Overview

One line for each item. The details are under its ID further down. "First" means before stage 1, on a branch of its own. Line numbers are those of `0b2af95`, unless an item says otherwise. Code that stage 1 moved is listed under "Where the code is now".

| Group | First | Stage 1 | Stage 2 | Stage 3 | All |
|---|---|---|---|---|---|
| A, speed and refactors | 0 | 16 | 38 | 32 | 86 |
| B, behavior changes | 4 | 8 | 13 | 62 | 87 |
| C, bugs | 13 | 18 | 54 | 42 | 127 |
| All | 17 | 42 | 105 | 136 | 300 |

"If measured": only if a measurement shows a gain. "Yes, low": yes, with low priority. "After stage 2": the owner decides at checkpoint 2. "Leave": really rare, so the owner decided not to fix it (see "The owner's rule for rare problems"). An empty status means not started.

| ID | What | Group | Stage | Risk | Effort | Recommended | Owner's answer | Status |
|---|---|---|---|---|---|---|---|---|
| 1.1 | The terms screen downloads the whole app | A | 1 | high | large | yes | approved | done in stage 1 |
| 1.2 | Load the map's code while the person reads the terms (already approved) | A | 1 | medium | small | yes | approved | done in stage 1 |
| 1.3 | The terms are drawn only after all the code has run | A | 1 | high | medium | yes | approved | done in stage 1 |
| 1.4 | Every text of the app is downloaded to show the terms | A | 1 | medium | medium | yes | approved | done in stage 1 |
| 1.5 | The four logos are 146 KB each, drawn in 2,446 units for a picture of 160 to 240 px | A | 1 | low | small | yes | approved | done in stage 1 |
| 1.6 | The tab icon is a 139 KB drawing, and it is downloaded on every visit | A | 1 | low | small | yes | approved | done in stage 1 |
| 1.7 | next/image is downloaded to draw an SVG it does not touch | A | 1 | low | small | yes | approved | done in stage 1 |
| 1.8 | The browser gets Supabase's file storage client and a Buffer copy it never uses | A | 2 | medium | medium | if measured | approved if a measurement shows a gain | not done: no gain left |
| 1.9 | The font is fetched ahead of the code | A | 1 | low | small | if measured | approved if a measurement shows a gain | done in stage 2, for people who come back |
| 1.10 | The page itself waits for Supabase's sign-in service, 25 seconds or more during an outage | B | 1 | high | medium | yes | approved | done in stage 1 |
| 1.11 | A change of language throws away what is open | C | 1 | low | small | yes | approved | done in stage 1 |
| 1.12 | In another language, the texts are asked for last | A | 1 | medium | medium | yes | approved | done: part in stage 1, the rest in `e3b062f`: a phone in Spanish or Indonesian no longer downloads the English texts too, 21 KB less (761 to 740 KB of JavaScript, compressed); asked for early again since `2a7a42f` |
| 1.13 | A language file that fails to load leaves English for the whole visit | C | 3 | low | small to medium | yes | approved | done: `e3b062f`. `setup-flows.mjs --only language` fails on `8603d09` and passes after |
| 1.14 | A crash in any part takes the whole screen away | B | 3 | low | medium | yes | yes, 29 December 2026 | done: `4f35ac7`. `setup-flows.mjs --only crash` fails on `f678099` and passes after. Left, really rare: when the server itself can't answer, Next.js still sends its own English page, and a report form that crashes loses what was typed |
| 1.15 | If the code does not arrive, the screen stays empty for good | B | 3 | low | small | yes | yes, 29 December 2026 | done: `ae729c4`, `0691077`, and without JavaScript `641ba1c`. `setup-flows.mjs --only loading,crash` fails on `f678099` and passes after. From the review of the pull request: `707ac5f`, a slow start isn't taken for a failed one |
| 1.16 | After a change of the terms, two open tabs ask in turns | B | 1 | low | small | yes | really rare: leave | not done: left, as the owner decided |
| 1.17 | After "Clear this device" the tab is still called "Settings" | C | 3 | low | small | yes | approved | done: `1617c92`. `setup-flows.mjs --only focus` fails on `8603d09` and passes after |
| 1.18 | Focus is lost when the terms come and go | C | 3 | low | small | yes | approved | done: `1617c92`. `setup-flows.mjs --only focus` fails on `8603d09` and passes after |
| 1.19 | The headings of the terms skip a level | A | 3 | low | small | yes | approved | done: `1617c92` |
| 1.20 | A page the browser fetches ahead of time has no security headers | B | 1 | low | small | yes | approved | done in stage 1 |
| 1.21 | Number, plural and list formats are built anew for every text | A | 2 | low | small | yes | approved | done in stage 2 |
| 1.22 | A hidden logo is downloaded when Settings or the setup opens | A | 2 | low | small | yes | approved | done in stage 2 |
| 1.23 | Tailwind adds classes nobody uses | A | 3 | low | small | yes | approved | done: `4dec5d1`. The first stylesheet is 7.7 KB smaller (1.3 KB compressed) |
| 1.24 | Duplicates, an unused file and needless exports in lib/ | A | 3 | low | small | yes | approved | done: `4e2497e` |
| 1.25 | Comments and one instruction that no longer match | A | 3 | low | small | yes | approved | done: `2493d1e` |
| 1.26 | The account's cookie may also travel over an unencrypted connection | B | 3 | medium | small | yes | yes, 29 December 2026 | done: `96b54c0`. The check (`recovery-flows.mjs --only https`) fails on `704cf87` and passes after |
| 1.27 | Accounts: renewing a session | C | 1 | low | small | yes, soon | approved | done in stage 1 |
| 1.28 | A language whose file failed once isn't asked for again | C | 1 | low | small | yes | caused by 1.11 | done in stage 1 |
| 1.29 | Accounts: renewing a session, the other answers | C | 1 | low | small | yes | approved | done in stage 1 |
| 1.30 | While the sign-in service is down, a vote or a post takes about 50 seconds | C | 1 | low | small | no | rare: leave | not done: left, as the owner decided |
| 1.31 | The screen is empty after "I agree" while the map's code stalls | C | 1 | low | small | no | rare: leave | not done: left, as the owner decided |
| 1.32 | "Try again" without a connection ends on the browser's error page | C | 1 | low | small | yes | approved | done in stage 1 |
| 1.33 | A translation tool that changes the terms before the page's code runs | C | 1 | low | small | yes, the colour | approved: only the colour | done in stage 1 |
| 1.34 | "Try again" waits too long when the connection stalls | C | 2 | low | small | yes, in stage 2 | really rare: my own advice | done in stage 2 |
| 1.35 | "Try again" first shows the sightings from when the app was opened | C | 2 | low | small | yes, in stage 2 | really rare: my own advice | done in stage 2 |
| 1.36 | After "Try again" the keyboard's focus is on nothing | C | 2 | low | small | yes, in stage 2 | really rare: my own advice | done in stage 2 |
| 1.37 | React starts, and only then the map's code is asked for; the map screen is drawn only once Leaflet is here | A | 2 | medium | medium | yes, for the 2.5 s | needed for the required target | done in stage 2 |
| 1.38 | The browser learns the names of the map's files one round trip too late | A | 2 | medium | medium | yes, for the 2.5 s | needed for the required target | done in stage 2 |
| 1.39 | An answer from the database that isn't a list takes the whole page down | C | 2 | low | small | no | really rare: my own advice | not done: left |
| 1.40 | After "Try again" has stalled, the next press waits for the same stalled download | C | 2 | low | small | no | really rare: my own advice | not done: left |
| 1.41 | Finish the setup in one tab while the map is still on its way in another: that one doesn't ask for the location | C | 2 | low | small | no | really rare: my own advice | not done: left |
| 1.42 | The first pins wait for their names | A | 2 | low | small | yes, for the 2.5 s | needed for the required target | done in stage 2 |
| 1.43 | The list of what is in view is drawn before the first pins, and before every move of the map | A | 2 | medium | small | yes, for the 2.5 s | needed for the required target | done in stage 2 |
| 1.44 | All texts are copied once more at the start | A | 2 | low | small | yes, for the 2.5 s | needed for the required target | done in stage 2 |
| 1.45 | The check of the spot loads before the first pins | A | 2 | low | small | yes, for the 2.5 s | needed for the required target | done in stage 2 |
| 1.46 | Leaflet is downloaded whole, with the parts ICEPik never uses | A | 2 | medium | small | yes, for the 2.5 s | needed for the required target | done in stage 2 |
| 1.47 | The map's largest file is asked for among the first | A | 2 | low | small | yes, for the 2.5 s | needed for the required target | done in stage 2, corrected in stage 3: `2a7a42f` |
| 1.48 | The dialogs' texts are downloaded before the first pins | A | 3 | medium | small | yes, for the 2.5 s | needed for the required target | done: `8a629a4`. `setup-flows.mjs --only loading` fails on `2a7a42f` |
| 2.1 | A tapped alert says its sighting is gone when ICEPik was asleep in the background | C | 2 | low | small | yes | approved | done in stage 2 |
| 2.2 | A tapped alert opens its card behind an open dialog | C | 2 | medium | small | yes | approved | done in stage 2 |
| 2.3 | If the map's code fails to load, the list says "Loading sightings…" for ever | C | 1 | low | small | yes | approved | done in stage 1 |
| 2.4 | Asking the map to move before Leaflet has loaded does nothing, and is never repeated | C | 1 | low | small | yes | approved | done in stage 1 |
| 2.5 | A failed reload makes the app forget which reports and votes are yours | C | 2 | low | small | yes | approved | done in stage 2 |
| 2.6 | A slow reload can undo a vote or a post, and one account's answer can replace another's | C | 2 | low | small | yes | approved | done in stage 2 |
| 2.7 | An older sightings reload that answers late overwrites a newer one | C | 2 | low | small | yes | approved | done in stage 2 |
| 2.8 | A late answer to a vote or a delete closes whichever card is open, and focus is lost | C | 2 | low | small | yes | approved | done in stage 2 |
| 2.9 | The card of a group vanishes when only one of its sightings is left | C | 2 | low | small | yes | approved | done in stage 2 |
| 2.10 | Closing a group's card loses the list position and the place focus came from | C | 2 | low | small | yes | approved | done in stage 2 |
| 2.11 | Cancel can fail to put the screen back | C | 2 | low | small | yes | really rare: leave | not done: left, as the owner decided |
| 2.12 | "Show where I am" in the setup keeps waiting after the setup has moved on | C | 2 | medium | small | yes | approved | done in stage 2 |
| 2.13 | The first flight to the person's city can take a just-opened card's pin away | C | 2 | low | small | yes, low | approved | done in stage 2 |
| 2.14 | After dismissing the location question, the locate button never asks again | C | 2 | low | small | yes | approved | done in stage 2 |
| 2.15 | A message can close while someone is reading or using it | C | 2 | low | small | yes | approved | done in stage 2 |
| 2.16 | "Connection lost" stays on screen after the connection is back | B | 2 | low | small | yes | approved | done in stage 2 |
| 2.17 | Late search results replace the Reports list on phones | C | 2 | low | small | yes | approved | done in stage 2 |
| 2.18 | One failed request hides photos for the whole visit, and it is sent when nobody needs it | B | 2 | low | small | yes | approved | done in stage 2 |
| 2.19 | Every failed action is explained as "Too many tries" | B | 3 | low | small | yes | yes, 29 December 2026 | done: `60f5d13` and `a8dfc60`. `photo-flows.mjs --only slow` fails on `ae729c4` and passes after. From the review of the pull request: `e92dfa0`, a connection that breaks off |
| 2.20 | Map buttons can stay reachable under a card that has grown | C | 2 | low | small | yes | approved | not done: can't happen |
| 2.45 | The app announces your own report as a new sighting near you | C | 2 | low | small | yes | approved | done in stage 2 |
| 2.46 | The answer to a vote can put back older counts | C | 2 | low | small | no | not done | not done, as decided at checkpoint 1 |
| 2.48 | A dialog whose file is gone after a new version went live can't open until the page is loaded again | C | 1 | low | small | no | really rare: leave | not done: left, as the owner decided |
| 2.49 | "Submit a report" pressed before the account could be read gives no sign, then starts by itself | C | 1 | low | small | yes | caused by 2.26 | done in stage 1 |
| 2.50 | A dialog pressed in the first moments opens over what the person went on to do | C | 1 | low | small | yes | caused by 2.27 | done in stage 1 |
| 2.51 | On a very slow first visit the setup opens over what the person started | C | 1 | low | small | no | rare: leave | not done: left, as the owner decided |
| 2.52 | The tab's title says "ICEPik" while the setup is open | C | 2 | low | small | yes |  | done in stage 2 |
| 2.53 | Two ways to lose a press in the first moments | C | 1 | low | small | no | really rare: leave | not done: left, as the owner decided |
| 2.54 | After a short loss of connection at the start, live updates come back late while the list looks live | C | 1 | low | small | yes | caused by 2.26 | done in stage 1 |
| 2.55 | The profile menu calls a saved account "Anonymous account" until the client's code is here | C | 3 | low | small | yes | approved: first without new words | done: `8448050`. `setup-flows.mjs --only focus` fails on `8603d09` and passes after |
| 2.56 | If the first sightings fail while the client's code stalls, the list goes on saying "Loading" | C | 1 | low | small | no | really rare: leave | not done: left, as the owner decided |
| 2.57 | A double press on a button that opens something undoes itself | B | 2 | low | small | yes | approved | done in stage 2 |
| 2.58 | Presses and moves on the map while a dialog is on its way | C | 2 | low | small | yes, with 2.57 | really rare: my own advice | done in stage 2 |
| 2.59 | After a message was closed while the browser asks for the location, the next one stays | C | 2 | low | small | yes | really rare: my own advice | done in stage 2 |
| 2.60 | The search's star, pressed while a report's spot is being chosen, drops the report | C | 2 | low | small | no | really rare: my own advice | not done: left |
| 2.61 | On a phone or tablet, a double press on "Cancel" above the map starts a new report | B | 3 | low | small | yes | approved | done: `bc7b98e`. `setup-flows.mjs --only twice` fails on `8603d09` and passes after |
| 2.47 | All sightings are read in one request without an order or a limit | B | 3 | low | small | owner decides | yes, 29 December 2026 | done: `700377a`. Check: `photo-flows.mjs --only lost`, fails before |
| 2.21 | New Intl formatters are made for every row and pin, at every render | A | 2 | low | small | yes | approved | done in stage 2 |
| 2.22 | The 15-second clock redraws every pin, and takes keyboard focus off them | C | 2 | low | small | yes | approved | done in stage 2 |
| 2.23 | A reload redraws every pin and row even when nothing changed | A | 2 | low | small | yes | approved | done in stage 2 |
| 2.24 | Every key press, map drag and position fix renders the whole screen with all rows | A | 2 | medium | medium | if measured | approved if a measurement shows a gain | done in stage 2 |
| 2.25 | Typing a place's name redraws all saved places on the map at each letter | A | 2 | low | small | yes | approved | done in stage 2 |
| 2.26 | The first pins wait for the Supabase client, which they don't need | B | 1 | medium | medium | yes | approved | done in stage 1 |
| 2.27 | All dialogs are part of the first download | A | 1 | medium | medium | yes | approved | done in stage 1 |
| 2.28 | The layout is read from computed style at every render | A | 2 | low | small | if measured | approved if a measurement shows a gain | not done: no proven difference |
| 2.29 | Three effects that measure the same way | A | 2 | low | small | yes | approved | done in stage 2 |
| 2.30 | State that repeats other state | A | 2 | medium | small | yes | approved | done in stage 2 |
| 2.31 | Effects that aren't needed | A | 2 | low | small | yes | approved | done in stage 2 |
| 2.32 | Small leftovers and repeated lines | A | 2 | low | small | yes | approved | done in stage 2 |
| 2.33 | Report rows are announced as toggle buttons that never switch off | B | 3 | low | small | yes, low | no, 29 December 2026 | not done: the owner's answer |
| 2.34 | Move the functions that use no state | A | 2 | low | small | yes | approved | done in stage 2 |
| 2.35 | The message at the top: `useNotices` and `<NoticeBox>` | A | 2 | low | medium | yes | approved | done in stage 2 |
| 2.36 | The panel: `<NearbyList>`, "Your places", the rights card and the area card | A | 2 | low | medium | yes | approved | done in stage 2 |
| 2.37 | Search: `useSearch` and `<SearchBox>` | A | 2 | medium | medium | yes | approved | done in stage 2 |
| 2.38 | The map's buttons and the report button | A | 2 | low | small | yes | approved | done in stage 2 |
| 2.39 | The notice for new sightings nearby | A | 2 | low | small | yes | approved | done in stage 2 |
| 2.40 | Naming a place and choosing Home or Work | A | 2 | medium | medium | yes | approved | done in stage 2 |
| 2.41 | The cards: `useCard` and `<GroupCard>` | A | 2 | medium | medium | yes | approved | done in stage 2 |
| 2.42 | Reporting: `useReport` | A | 2 | high | large | yes | approved | done in stage 2 |
| 2.43 | The setup's preview and centering on the person | A | 2 | medium | medium | yes | approved | done in stage 2 |
| 2.44 | Dialogs, focus, Back and Escape | A | 2 | high | medium | no | not done | not done, as decided at checkpoint 1 |
| 3.1 | The opening view never groups pins: clusters are worked out for zoom 13 | B | 2 | low | small | yes | approved | done in stage 2 |
| 3.2 | Every change throws away and rebuilds every pin, and takes keyboard focus with it | C | 2 | medium | medium | yes | approved | done in stage 2 |
| 3.3 | Opening a cluster with the keyboard loses focus | C | 2 | low | small | yes | approved | done in stage 2 |
| 3.4 | MapLibre and the covered-area outline start before the first pin, and the first pin needs neither | B | 1 | low | small | yes | approved | done in stage 1 |
| 3.5 | Leaflet is only requested after the whole app has been downloaded and has run | A | 1 | medium | small | yes | approved | done in stage 1 |
| 3.6 | A 26 KB list of map providers is loaded before the first pin, for three addresses and one credit line | A | 1 | low | small | yes | approved | done in stage 1 |
| 3.7 | For the approved background loading: `import()` alone misses MapLibre's worker | A | 1 | low | small | yes | approved | done in stage 1 |
| 3.8 | Making the map's names readable takes about ten times longer than it needs, on the main thread | A | 2 | low | small | yes | approved | done in stage 2 |
| 3.9 | The covered area is prepared during the first drag of the map | A | 2 | low | small | yes | approved | done in stage 2 |
| 3.10 | If Leaflet or the outline fails to download, nothing says so and "Try again" can't work | C | 1 | medium | medium | yes | approved | done in stage 1 |
| 3.11 | Address search and street lookup have no time limit, and share copied code | B | 3 | low | small | yes | yes, 29 December 2026 | done: `5dd3d06`. Against a stand-in that never answers: nothing after 25 s before, 502 after 10 s now |
| 3.12 | "1200 block of ..." is probably never suggested | B | 3 | low | small | yes | no, 29 December 2026 | not done: the owner's answer |
| 3.13 | With reduced motion the map still flies | B | 2 | low | small | yes | approved | done in stage 2 |
| 3.14 | Dragging west to Guam shows Guam without pins, and a home saved there breaks alerts | C | 2 | medium | small | yes | approved | done in stage 2 |
| 3.15 | Tapping a cluster can put its pins under the panel | B | 2 | low | small | yes | approved | done in stage 2 |
| 3.16 | A focused pin can be completely hidden under the panel, or above the map's edge | C | 2 | low | small | yes | approved | done in stage 2 |
| 3.17 | The map takes keyboard focus but has no name and no role | C | 2 | low | small | yes | approved | done in stage 2 |
| 3.18 | Enter on the pin being placed can throw it to the corner of the window | C | 2 | low | small | yes | approved | done in stage 2 |
| 3.19 | One 330-line effect holds the whole start of the map | A | 2 | medium | medium | yes | approved | done in stage 2 |
| 3.20 | Two exported functions of the pin check are never used | A | 3 | low | small | yes | approved | done: `6f4d477` |
| 3.21 | After the map has been dragged, Enter on a pin or cluster does nothing | C | 2 | low | small | yes | approved | done in stage 2 |
| 3.22 | Opened in a background tab and looked at later, the map keeps the simpler picture | C | 2 | low | small | yes |  | done in stage 2 |
| 3.23 | Two fingers put on the map and lifted without moving, during the first flight, leave the pins in one circle | C | 2 | low | small | no | really rare: my own advice | not done: left |
| 4.1 | Covers drawn on one photo are lost when another photo finishes loading, and the face is posted | C | first | low | small | yes | approved | done, `aa70ce4`, in pull request 38 |
| 4.2 | A cover that has just been painted can be replaced by the uncovered photo again | C | first | low | small | yes | approved | done, `24d0d22`, in pull request 38 |
| 4.3 | "Post sighting" pressed at the moment a photo closes sends it without its new covers | C | first | low | small | yes | approved | done, `40cad7f`, in pull request 38 |
| 4.4 | "Move pin" and the nearby reports still work while a report is being posted or a photo is being prepared | C | 2 | low | small | yes | approved | done in stage 2 |
| 4.5 | While its photos are being sent, your own report is shown to you as somebody else's | C | 2 | low | small | yes | approved | done in stage 2 |
| 4.6 | A card's photos hold up votes, deleting and posting, and go on loading after the card is closed | B | 2 | low | small | yes, step 1 | step 1 approved | step 1 done in stage 2 |
| 4.7 | When the answer gets lost, the report can be posted twice | B | 3 | medium | medium | yes | yes, 29 December 2026 | done: `7077d80`, `dc51ddb`, `0691077`, `7be26e7`, `1d58a4a`, `9a6178e`, `e65ae1d` and `cab637d`, with two texts the owner approved: a report that was left while it was slow and then fails is no longer passed over in silence, and changes made before a second press are no longer called posted. The checks (`photo-flows.mjs --only lost` and `--only slow`) fail on `704cf87` and pass after. From the review of the pull request: `7372be0`, closing the form after a lost answer |
| 4.8 | On a stalled connection the report form can't be left | B | 3 | low | small | yes | yes, 29 December 2026 | done: `cf80ced`, `dc51ddb`. `photo-flows.mjs --only slow` fails on `ae729c4` and passes after |
| 4.9 | Back closes a card together with the photo on it | C | 2 | low | small | yes | approved | done in stage 2 |
| 4.10 | A photo that fails half-way hides the next one, and its answer is not checked | C | 3 | low | small | yes | no, 29 December 2026 | not done: the owner's answer |
| 4.11 | The server's clean-up of a JPEG stops at the image data | B | 3 | low | small | yes, low | no, 29 December 2026 | not done: the owner's answer |
| 4.12 | While a report is posted, focus and the progress words are lost | C | 3 | low | small | yes | approved | done: `1310a67`. The check (`photo-flows.mjs --only form`, `5a7167b`) fails on `704cf87` and passes after |
| 4.13 | "Preparing photo…" sits inside an area marked as busy, so screen readers may never say it | C | 3 | low | small | yes | approved | done: `5a7167b`, the same check |
| 4.14 | Messages stay after the mistake is corrected | C | 3 | low | small | yes | approved | done: the form in stage 2, the card in `8b3542a` |
| 4.15 | A count the browser can't read is posted as "Not sure" | C | 3 | low | small | yes | approved | done: `1310a67`, the same check |
| 4.16 | After a refused photo the next ones are still uploaded, and the reason is dropped | B | 3 | low | small | yes | yes, 29 December 2026 | done: `7077d80`. Check: `photo-flows.mjs --only refused`. `PLAN.md` corrected |
| 4.17 | A photo that failed to load stays failed while the card is open | B | 3 | low | small | yes | yes, 29 December 2026 | done: `7077d80`, the same check as 4.7 |
| 4.18 | Closing a card doesn't stop a vote that is still waiting for the location | B | 3 | low | small | yes | yes, 29 December 2026 | done: `7077d80`, the same check as 4.7 |
| 4.19 | The card downloads full-size photos for small squares | B | 3 | high | large | no | no, 29 December 2026 | not done: the owner's answer |
| 4.20 | Photos are drawn and packed on the main thread | A | 2 | medium | small to medium | yes, low | approved | not done: no gain in Safari's engine |
| 4.21 | The same code in several places | A | 3 | low | small | yes | approved | done: `a26cb11` |
| 4.22 | Small leftovers | A | 3 | low | small | yes | approved | done: `5d90329` |
| 4.23 | Tapping a nearby sighting throws away the filled-in report without asking | B | 3 | low | small | yes | yes, 29 December 2026 | done: `7077d80`, the same check as 4.7 |
| 4.24 | Details are open to the browser's online spellcheck, Location is not | B | 3 | low | small | yes | yes, 29 December 2026 | done: `7077d80`, the same check as 4.7 |
| 4.25 | A photo open from a card vanishes when the report becomes Disputed, and can open again by itself | C | 3 | low | small | yes | really rare: leave | not done: left, as the owner decided |
| 4.26 | A double press on "Done" posts the report | B | first | low | small | yes | approved | done, `a52eb7b`, in pull request 38 |
| 4.27 | The message about a refused photo is out of sight, and "Remove this photo" deletes it unread | C | 3 | low | small | yes | approved | done: `5a7167b`, the same check. From the review of the pull request: `dc0c973`, the message goes once a photo is opened |
| 4.28 | A card that says you are too far away never looks again | C | 3 | low | small | yes | approved | done in stage 2 (`1d8b306`): the blue dot follows the phone, and an open card looks again with it. Without the dot a card still looks once |
| 4.29 | With a clock that runs ahead, the map says there are no sightings | C | 2 | medium | medium | yes, low | really rare: leave | not done: left, as the owner decided |
| 4.30 | A notice that comes while a photo is open is hidden, and its 20 seconds run out unseen | C | 2 | low | small | yes | approved | done in stage 2 |
| 4.31 | A new cover isn't centred on the tap when the photo is small on screen | C | first | low | small | yes | approved | done, `371a992`, in pull request 38 |
| 4.32 | The same message twice is announced only once | C | 3 | low | small | yes, low | approved | done: `1310a67` and `3c91f7f`, the same check |
| 4.33 | Photos and votes send updates that change nothing to every open map | B | 3 | low | small | yes | yes, 29 December 2026 | done: `7082232`. The SQL check fails on `704cf87` and passes after |
| 4.34 | On a busy phone, the end of a drag is lost when "Done" follows at once | C | first | low | small | yes | found later, no answer needed | done, `d6712ac`, in pull request 38 |
| 4.35 | When the account changes in another tab, covers being drawn are lost and the photo can go out without them | C | first | low | small | yes | found later, no answer needed | done, `3316fbf`, in pull request 38 |
| 4.36 | "Move pin" while a photo is being prepared: the photo opens out of sight and freezes the map | C | first | low | small | yes | found later, no answer needed | done, `ce49c72`, in pull request 38 |
| 4.37 | A double press on "Next photo" closes the next photo before it was seen | B | first | low | small | yes | approved | done, `72bca80`, in pull request 38 |
| 4.38 | On phones, a double tap on "Remove this photo" or on the photo's X throws the whole report away | B | first | low | small | yes | approved | done, `cc93c09`, in pull request 38 |
| 4.39 | Deleting a cover while the mouse still holds it moves another cover | C | first | low | small | no | really rare: leave | not done: left, as the owner decided |
| 4.40 | "Move pin" doesn't stop a report that waits for a cover to be painted | C | first | low | small | no | really rare: leave | not done: left, as the owner decided |
| 4.41 | For a moment after the account is back, a report could be sent before the form knows of the open photo | C | first | low | small | no | really rare: leave | not done: left, as the owner decided |
| 4.42 | Escape out of "Move pin" also closes the photo that was waiting | C | first | low | small | yes | approved | done, `403a902`, in pull request 38 |
| 4.43 | Focus on "Next" is lost when another photo gets ready | C | first | low | small | yes | approved | done, `1dfd600`, in pull request 38 |
| 4.44 | A double tap on a photo's tile puts a cover on the photo | B | 1 | low | small | yes | approved | done in stage 1 |
| 4.45 | A double press on "Remove this photo" can land on Previous, and the next new photo isn't seen | B | first | low | small | no | really rare: leave | not done: left, as the owner decided |
| 4.46 | Focus on "Next" is still lost if the window wasn't active when another photo got ready | C | first | low | small | no | really rare: leave | not done: left, as the owner decided |
| 5.1 | Closing Settings while a recovery key is being made loses that key without a word | C | 2 | medium | small | yes | approved | done in stage 2 |
| 5.2 | "Clear this device" shows the terms while an account is still signed in on the device, sometimes for 25 seconds | C | 2 | low to medium | small | yes | approved | done in stage 2 |
| 5.3 | Saving an account leaves three "code-verifier" cookies, and the clean-up misses two | C | 2 | low | small | yes | approved | done in stage 2 |
| 5.4 | Log in and Forgot password leave the replaced session, with its IP address, on the server | B | 3 | low | small | yes | yes, 29 December 2026 | done: `4288528`. `recovery-flows.mjs --only sessions` |
| 5.5 | `recovery-flows.mjs` can type into the wrong field and then stop | A | 1 | low | small | yes | approved | done in stage 1 |
| 5.6 | After an answer from the server, focus may not move to the field with the mistake | C | 3 | low | small | yes | approved | done: `3bf1907`. `recovery-flows.mjs --only focus` |
| 5.7 | Buttons switched off while a form works drop the keyboard's focus | C | 3 | low | small | yes | approved | done: `3bf1907`. `recovery-flows.mjs --only focus` |
| 5.8 | A log-in or deletion that ends late closes whatever dialog is open by then | C | 2 | low | small | yes | approved | done in stage 2 |
| 5.9 | When the answer to a reset, save, new key or deletion gets lost, the person is told the wrong thing | B | 3 | medium | medium | yes | yes, 29 December 2026 | done: `4288528`. `recovery-flows.mjs --only lost` |
| 5.10 | A phone signed out by a reset elsewhere quietly gets a new, empty account | B | 3 | low | small to medium | yes | yes, 29 December 2026 | done: `4288528` and `d445df0`, only while ICEPik is open, as decided; nothing new is kept on the phone. `recovery-flows.mjs --only sessions` |
| 5.11 | After "Just view the map", the app keeps saying that the account "is still being set up" | B | 3 | low | small | yes | yes, 29 December 2026 | done: `4288528`. `recovery-flows.mjs --only words` |
| 5.12 | "Clear this device" tells a person without an account to log back in with a password | C | 3 | low | small | yes | approved | done: `4288528`, with the text for a person without an account. `recovery-flows.mjs --only words` |
| 5.13 | If a new profile picture can't be stored, only screen readers hear it | B | 3 | low | small | no | no, 29 December 2026 | not done: the owner's answer |
| 5.14 | Without a connection, the account forms say "Something went wrong" | B | 3 | low | small | yes | yes, 29 December 2026 | done: `4288528`. `recovery-flows.mjs --only words` |
| 5.15 | The security check pushes the buttons down when it arrives, and is too wide for small phones | B | 3 | low | small | yes | yes, 29 December 2026 | done: `3bf1907`. `recovery-flows.mjs --only security` (needs a build with a site key) fails on `4288528` and passes after |
| 5.16 | If the security check's script hangs, forms stay off and the first account never gets a way out | C | 3 | low | small | yes | approved | done: `3bf1907`: after 20 seconds the check says that it couldn't load, with "Try again". `recovery-flows.mjs --only security` (needs a build with a site key) fails on `4288528` and passes after |
| 5.17 | The profile menu jumps to the corner when the phone is turned | C | 3 | low | small | yes | approved | done: `3bf1907`: turning the phone closes the menu. `setup-flows.mjs --only focus` |
| 5.24 | Deleting the account leaves its emoji and a mark of the account on the phone | B | 3 | low | small | optional | yes, 29 December 2026 | done: `4288528`. `recovery-flows.mjs --only lost,sessions` |
| 5.25 | On iPhones, Safari may forget an unsaved account after 7 days | B | 3 | high | medium | no | leave | not done: left, as the owner decided |
| 5.26 | Two open tabs can each create an account | C | 3 | low | small | optional | no, 29 December 2026 | not done: the owner's answer |
| 5.27 | A sign-up that answers late can replace the account someone just logged in to | C | 3 | low | small | optional | yes, 29 December 2026 | done: `4288528`. `recovery-flows.mjs --only sessions` |
| 5.28 | When asking about the recovery key fails, Settings speaks as if there were one | B | 3 | low | small | optional | yes, 29 December 2026 | done: `4288528`. `recovery-flows.mjs --only words` |
| 5.29 | The stand-in ends an account that Supabase would keep, when a session is renewed twice at once | A | 1 | low | small | yes | a fault of the checks | done in stage 1 |
| 5.30 | "Clear this device" while the sign-in service fails | C | 3 | low | small | yes, with 5.2 | covered by 5.2, which is approved for stage 2 | done in stage 2 |
| 5.31 | "Clear this device" with ICEPik open in a second tab | C | 2 | low | small | yes | partly from 5.2, so fixed with it | done in stage 2 |
| 5.18 | Settings works out the profile picture a second time and shows the grey one first | A | 3 | low | small | yes | approved | done: `3bf1907` |
| 5.19 | The security check, signing in and the form's frame are written out several times | A | 3 | low | small to medium | yes | approved | done: `3bf1907` |
| 5.20 | settings-dialog.tsx (1,321 lines): move the forms out | A | 3 | low | small | yes | approved | done: `b170a02`: `account-forms.tsx` (Save account, Log in) and `delete-forms.tsx` (Delete account, Clear this device) |
| 5.21 | settings-dialog.tsx: give each section its own component | A | 3 | low | medium | yes | approved | done: `b170a02`: `settings-sections.tsx`. `settings-dialog.tsx` has 513 lines, from 1,321 |
| 5.22 | The switch row exists six times | A | 3 | low | small | yes | approved | done: `768788e`, `cd78441` |
| 5.23 | Comments that no longer match, and exports nobody uses | A | 3 | low | small | yes | approved | done: `dcbc4fa` |
| 6.1 | Settings opened while the setup or a report waits behind the map looks in the wrong dialog | C | 3 | low | small | yes | approved | done: `3bf1907`. `setup-flows.mjs --only focus` |
| 6.2 | With ICEPik open in two tabs, finishing the setup in one closes it in the other, and with it a recovery key or an error | C | 2 | low | small | yes | really rare: leave | not done: left, as the owner decided |
| 6.3 | "Still being set up. Try again in a moment" stays after the account is ready | C | 3 | low | small | yes | approved | done in stage 2 (`1d8b306`) |
| 6.4 | After you tap Allow, the setup still says "Waiting for your answer in the browser's question…" | C | 2 | low | small | yes | approved | done in stage 2 |
| 6.5 | After Remove or Delete in the setup, the line keeps the place's name in the old language | C | 3 | low | small | optional | yes, 29 December 2026 | done: `b170a02`, with 6.12. `setup-flows.mjs --only places` fails on `44f8343` and passes after |
| 6.6 | The setup's last page says "Location: Off" while the location is being found | C | 3 | low | small | yes | approved | done: `3bf1907`. `setup-flows.mjs --only finish` |
| 6.7 | The lamp's pause button is already faded when it first appears | C | 3 | low | small | yes, low | approved | done: `3bf1907` |
| 6.8 | If the phone's storage is full, a choice jumps back and nothing says why | C | 3 | low | small | no | not done | not done: left |
| 6.9 | VoiceOver doesn't treat most of the app's lists as lists | C | 3 | low | small | yes | approved | done: `3bf1907`. `setup-flows.mjs --only focus` |
| 6.10 | A foldable, a small tablet or a resized window that changes layout empties the page of the setup you are on | C | 3 | medium | small to medium | no | not done | not done: left |
| 6.19 | "Open setup" does nothing while a spot is being chosen, and later covers the report form | C | 2 | low | small | yes, low | approved | done in stage 2 |
| 6.20 | Back while logging in or saving inside the setup: a new recovery key is never shown, or the late answer moves the person | C | 2 | medium | small | yes | approved | done in stage 2 |
| 6.21 | "Home removed from this device." still shows after Home has been set again | C | 3 | low | small | yes | approved | done in stage 2 (`1d8b306`) |
| 6.22 | After turning alerts off you can't turn them on again until you leave the screen | C | 3 | low | small | yes | approved | done: `fab2611` |
| 6.23 | The setup's Alerts step can't be passed when alerts only watch "where I last opened ICEPik" | C | 3 | low | small | yes | approved | done: `0d420dc` |
| 6.24 | When notifications are blocked, focus is lost and the setup's step counter jumps back | C | 3 | low | small | yes | approved | done: `0d104b0` |
| 6.25 | Turning alerts off in the setup never says that they are off | C | 3 | low | small | yes | approved | done: `03121a0` |
| 6.26 | After alerts are turned on in the setup, Back and Next count wrongly | C | 3 | medium | small | yes, low | approved | done: `3bf1907`. `setup-flows.mjs --only alerts` |
| 6.27 | With focus on the sidebar's tabs, the keyboard's Back switches tabs instead | C | 3 | low | small | yes | approved | done: `3bf1907`. `setup-flows.mjs --only focus` |
| 6.28 | The setup's last page says location can be changed in Settings | B | 3 | low | small | yes | yes, 29 December 2026 | done: `50e22e2`, in the three languages, as approved |
| 6.29 | In the setup's Alerts step a screen reader finds two or three areas with the same name | B | 3 | low | small | yes, low | yes, 29 December 2026 | done: `50e22e2`. `setup-flows.mjs --only alerts` fails on `44f8343` and passes after. Also: without a saved place, the setup's page "Places to watch" says so, instead of showing only its heading (approved by the owner on 29 December 2026) |
| 6.11 | "Start at the top and take focus" is written four times | A | 3 | medium | small | yes | approved | done: `3bf1907`: `startAtTop` in `lib/focus.ts` |
| 6.12 | The list of saved places exists twice, in the setup and in Settings | A | 3 | low | medium | yes | approved | done: `b170a02`: `places-list.tsx`, for the setup and Settings; nine texts of the setup that said the same are gone |
| 6.13 | A mile is written in three places | A | 3 | low | small | yes | approved | done: `29fc612` |
| 6.14 | Two icons, a field, two options and a few small things nobody uses | A | 3 | low | small | yes | approved | done: `0c324fd` |
| 6.15 | The setup's list of steps includes "done", and then takes it out again | A | 3 | low | small | yes | approved | done: `b92770c` |
| 6.16 | Comments and documents that no longer match | A | 3 | low | small | yes | approved | done: `c8640f6` |
| 6.17 | Every icon on the map screen is described anew each time the screen renders | A | 2 | low | small | if measured | approved if a measurement shows a gain | not done: no proven difference |
| 6.18 | Starting to scroll with a finger on a row plays its icon | B | 3 | low | small | yes | yes, 29 December 2026 | done: `3bf1907`. `setup-flows.mjs --only focus` |
| 7.1 | If ICEPik closes while alerts are being turned on, alerts keep coming although the app says they are off | B | 2 | low | small | yes | approved | done in stage 2 |
| 7.2 | A place or distance changed during "Turning on…" never reaches the server | B | 2 | low | small | yes | approved | done in stage 2 |
| 7.3 | When the network comes back, a changed subscription is not sent, only the squares | B | 2 | low | small | yes | approved | done in stage 2 |
| 7.4 | The Alerts screen checks only once whether alerts are possible and ready | C | 3 | low | small | yes | approved | done: `fab2611` |
| 7.5 | "Also alert near where I last opened ICEPik" comes back by itself when alerts are turned on again | B | 2 | low | small | yes | approved | done in stage 2 |
| 7.6 | With location refused, the last-opened spot is still watched while the screen says there is none | B | 3 | low | small | yes | yes, 29 December 2026 | done: `44f8343`: blocked location makes ICEPik forget the spot, on the server too. `alerts-flows.mjs --only sync` fails on `3bf1907` and passes after |
| 7.7 | Coming back to an ICEPik that stayed open doesn't move the last-opened spot | B | 3 | low | small | owner decides | yes, 29 December 2026 | done: `44f8343`: the first position after coming back, if the last refresh is an hour old. `alerts-flows.mjs --only sync` fails on `3bf1907` and passes after |
| 7.8 | Nobody is told when the server didn't take a change | B | 3 | low | small to medium | yes, low | no, 29 December 2026 | not done: the owner's answer |
| 7.9 | One failed question to the database, and nobody is alerted about a sighting | B | 2 | low | small | yes | approved | done in stage 2 |
| 7.10 | A late answer creates the alerts' database again after "Clear this device" | C | 3 | low | small | yes | really rare: leave | not done: left, as the owner decided |
| 7.11 | After a change of the VAPID key, phones say "Alerts are on" and get none | B | 3 | low | small | yes | yes, 29 December 2026 | done: `44f8343`. `alerts-flows.mjs --only sync` |
| 7.12 | Notifications blocked while ICEPik is open: for up to an hour the app says both "Alerts are on." and "blocked" | B | 3 | low | small | yes | yes, 29 December 2026 | done: `44f8343`. `alerts-flows.mjs --only stop` fails on `3bf1907` and passes after |
| 7.13 | When the browser drops the subscription, ICEPik says notifications were blocked | B | 3 | low | small | yes, low | yes, 29 December 2026 | done: `44f8343`. `alerts-flows.mjs --only stop` |
| 7.14 | Focus is lost after three buttons | C | 3 | low | small | yes | approved | done: `bebb837` |
| 7.15 | "Turning on…" has no end on a connection that hangs | B | 3 | low | small | yes | yes, 29 December 2026 | done: `44f8343`: it ends after 30 seconds, and a late answer's row is deleted. `alerts-flows.mjs --only enable` fails on `3bf1907` and passes after |
| 7.16 | The test alert isn't quite how an alert looks | C | 3 | low | small | yes | approved | done: `6f3a434` |
| 7.17 | An iPhone that is too old is sent through the installation first | B | 3 | low | small | yes, low | no, 29 December 2026 | not done: the owner's answer |
| 7.18 | The three steps for an iPhone have no numbers | B | 3 | low | small | yes | yes, 29 December 2026 | done: `50e22e2` |
| 7.19 | Settings, Alerts starts with an empty area | B | 3 | low | small | yes | yes, 29 December 2026 | done: `50e22e2`. `setup-flows.mjs --only focus` |
| 7.27 | "Clear this device" while alerts are being turned on: the exact place of home comes back on the phone | B | 2 | low | small | yes | approved | done in stage 2 |
| 7.28 | Leaving the Alerts screen and coming back during "Turning on…" gives "Alerts are on" without any alerts | C | 2 | low | small | yes | approved | done in stage 2 |
| 7.29 | Turning alerts off by hand can be reported as "Alerts stopped because this phone's subscription ended" | B | 3 | low | small | yes, low | no, 29 December 2026 | not done: the owner's answer |
| 7.20 | The code for alerts loads for everyone, also with alerts off | A | 2 | medium | medium | if measured | approved if a measurement shows a gain | not done: no gain |
| 7.21 | All saved places are turned into text at every render of the map screen | A | 2 | low | small | yes | approved | done in stage 2 |
| 7.22 | Nothing checks the sender, and nothing checks that the worker's sums stay the same as the page's | A | 3 | low | small | yes | approved | done: `50e22e2`: `push-check.mjs`, 11 checks in Node, no browser and no network. Six mistakes made on purpose were each caught |
| 7.23 | Small things written twice | A | 3 | low | small | yes | approved | done: `8968a19` |
| 7.24 | Leftovers | A | 3 | low | small | yes | yes, 29 December 2026 | done: `9828c89`, `44f8343` (three texts nobody saw) |
| 7.25 | What IndexedDB returns is believed, not checked | A | 3 | low | small | yes, low | approved | done: `44f8343`. `alerts-flows.mjs --only sync` |
| 7.26 | Comments and documents that no longer match | A | 3 | low | small | yes | approved | done: `26a42f6` |
| 7.30 | Alerts say they are on, but a second tab that was just being opened ended them | C | 2 | medium | small | no | really rare: my own advice | not done: left |
| 7.31 | "Clear this device" around the moment alerts are turned on, or without a connection: the alerts' row can stay on the server | B | 3 | medium | small to medium | yes, low | approved for stage 3 | done: `44f8343`, the second and the third case; the first (two tabs) is really rare and stays. `alerts-flows.mjs --only teardown` |
| 8.1 | The terms screen waits for the styles of the whole app | A | 1 | medium | medium | yes | approved | done in stage 1 |
| 8.2 | Behind Log in and Save account, the blur covers the whole screen, though only the top 30% shows it | A | 3 | medium | small | if measured | approved if a measurement shows a gain | done: `b7547ab`, and the commit "No line across the lamp" (its first version left a very faint line where the blur ends, on phones with 2.625 pixels to a point, at 125 percent on Windows and at some zoom levels of the browser; `scripts/style-flows.mjs` checks it) (`scripts/glass-contrast.mjs` and `scripts/lib/seen-behind.mjs` follow it). Measured in Chrome without a graphics chip, 29 December 2026: at 390x844 with three pixels to a point 38.5 to 41.5 pictures a second before and 57.2 to 60 after, and 24 to 26 ms against 15 to 17 ms of drawing for each; at 1280x800 11.5 to 12.4 and 17.3 to 19.9. A computer without a graphics chip exaggerates it. The pictures differ by at most 4 of 255 steps |
| 8.3 | Light mode: selected text is dark on blue | B | 3 | low | small | yes | yes, 29 December 2026 | done: `9b3debf`. `scripts/style-flows.mjs` (new) fails on `583d4ae` and passes after |
| 8.4 | High contrast mode: the search box doesn't show that it has focus | B | 3 | low | small | yes | yes, 29 December 2026 | done: `9b3debf`. `scripts/style-flows.mjs` (new) fails on `583d4ae` and passes after |
| 8.5 | Light mode on a phone: "Remove this photo" turns white on light grey while pressed | B | 3 | low | small | yes | yes, 29 December 2026 | done: `9b3debf`. The thin line above the buttons is as before, as the owner decided. `scripts/style-flows.mjs` (new) fails on `583d4ae` and passes after |
| 8.6 | The setup dialog never gets the width its rule asks for | B | 3 | low | small | owner decides | yes, 29 December 2026 | done: `9b3debf`. The rule without effect is deleted, so the dialog keeps today's width, as the owner decided |
| 8.7 | Reduced motion: a photo cover's corners still spring | B | 3 | low | small | yes | yes, 29 December 2026 | done: `9b3debf`. `scripts/style-flows.mjs` (new) fails on `583d4ae` and passes after |
| 8.8 | Phones: the keyboard hint while choosing a spot is 14 px | B | 3 | low | small | yes, low | yes, 29 December 2026 | done: `9b3debf`. `scripts/style-flows.mjs` (new) fails on `583d4ae` and passes after |
| 8.9 | Less transparency: two dialogs keep their see-through layer | B | 3 | low | small | yes, low | yes, 29 December 2026 | done: `9b3debf`. `scripts/style-flows.mjs` (new) fails on `583d4ae` and passes after |
| 8.10 | Hover colours stay on after a tap, and show on buttons that are switched off | B | 3 | low | small | yes, low | yes, 29 December 2026 | done: `9b3debf`. The main, second, danger, report, icon and map buttons also have a pressed colour of their own now, for people who asked for less motion. `scripts/style-flows.mjs` (new) fails on `583d4ae` and passes after |
| 8.11 | Old rules still place notices where they no longer are | A | 3 | low | small | yes | approved | done: `94d9920` |
| 8.12 | Rules that a later rule always replaces | A | 3 | low | small | yes | approved | done: `927b0d4` |
| 8.13 | Names nobody uses | A | 3 | low | small | yes | approved | done: `c708639` |
| 8.14 | One file of 8,075 lines | A | 3 | low | small | yes | approved | done: `ab98be5`. `app/globals.css` (2,029 lines) and twelve files in `app/styles/`. The finished stylesheet has the same rules in the same order. `scripts/glass-contrast.mjs` finds the files in `map-app.tsx` by itself |
| 8.15 | Comments that are no longer true | A | 3 | low | small | yes | approved | done: `fa3b6cf` |
| 9.1 | Photos of a Disputed report stay in storage until the report expires, but the policy says they are deleted within an hour | B | 3 | low | small | yes | yes, 29 December 2026 | done: `7082232`, with an hourly job of its own. The SQL check fails on `704cf87` and passes after |
| 9.2 | The demo's SQL file can no longer run: it drops a column that the photo policy needs | B | 1 | low | small | yes | approved | done in stage 1 |
| 9.3 | Running the recovery-keys migration again undoes a part of the photo migration | B | 3 | low | small | yes | yes, 29 December 2026 | done: `f65d8db`: the order of the files and a query that shows which ones a project has are in `docs/database-handoff.md` |
| 9.4 | The files never grant the browser roles the right to read the tables, and the photos table may be missing it | B | 3 | low | small | yes | yes, 29 December 2026 | done: `7082232`. The SQL check fails on `704cf87` and passes after |
| 9.5 | The rule that removes a house number also removes the number of a numbered street | B | 3 | medium | small | yes | yes, 29 December 2026 | done: `7082232`, `34b8986`. The SQL check fails on `704cf87` and passes after |
| 9.6 | Privacy when an account is deleted | B | 3 | medium | medium | owner decides | yes, 29 December 2026 | done, votes only: `7082232`. Details given to the owner |
| 9.7 | Two votes on one sighting at the same moment can make one of them fail | B | 3 | low | small | yes | yes, 29 December 2026 | done: `7082232`. The SQL check fails on `704cf87` and passes after |
| 9.8 | After an account was deleted on another device, posting and voting only say "Something went wrong" | B | 3 | low | small | optional | no, 29 December 2026 | not done: the owner's answer |
| 9.9 | A signed-in person can write a sighting straight to the database, past the rules that only the server action has | B | 3 | medium | large | no | no, 29 December 2026 | not done: the owner's answer |
| 9.12 | Privacy: what the hourly clean-up leaves in the database | B | 3 | low | small | yes | yes, 29 December 2026 | done: `7082232`, `34b8986`. Details given to the owner |
| 9.10 | Parts of the database that nothing calls | B | 3 | low | small | optional | yes, 29 December 2026 | done: `7082232`. `verification_score` stays |
| 9.11 | Notes and instructions about the database that are out of date | A | 3 | low | small | yes | yes, 29 December 2026 | done: `f65d8db`, `34b8986` |
| 10.1 | Next.js 16.2.4 has known security holes that later 16.x versions fix | B | 1 | medium | small | yes | approved | done in stage 1, `eslint-config-next` in stage 2 |
| 10.2 | The profile menu's shadow makes the map's credits hard to read on a small phone | C | 3 | low | small | yes, low | approved | done: `65272e6`. In English 4.60 to 1. In Spanish and Indonesian the menu is taller: 4.17 to 1 over a black map (3.10 before). Light mode's map is light, so it is really rare, and left |
| 10.3 | Accessibility failures of the script that are no problem for people | A | 3 | low | small | yes, low | approved | done: `583d4ae` |
| 10.4 | Places where longer words don't fit | C | 3 | low | small | yes | approved | nothing to change: measured on 29 December 2026 in Spanish and Indonesian at 1280x800, 1024x768, 820x1180 and 390x844, with normal and with wide text spacing. The card shows all its lines, and no word in the side bar is wider than the bar |

# Findings

Groups: A speed and refactors, B behavior changes, C bugs. Stages: 1 loading, 2 the map, 3 the rest.

# Area 1: Loading and the app's shell

## Facts, from the source and a build of 0b2af95 (area 1)

- Files of the terms screen (measure-speed's own run, with headers): page 5.5 KB, font 32.5, CSS 3.5 + 25.1, JavaScript 316 in 9 files (Next.js and React about 150, the app's chunk `0-~w7n7l3mrvg.js` 166), the wide logo 53.6, `/icon.svg` 139.2 because the local server sends it uncompressed. Sum 575.5.
- The app's chunk, compressed, cut into slices again for this check: Supabase about 60 KB (auth 29, realtime 16, storage with its Iceberg client 7.5, postgrest 5.5, functions 1.5, @supabase/ssr 2.4), a copy of Node's Buffer 7, messages/en.json 21, next/image about 5, everything else (map-app, Settings, setup, alerts, photos, report and so on) about 70.
- Leaflet, MapLibre and lib/service-area.json are not in it: they are `import()`ed (sightings-map.tsx:318 and :527, map-app.tsx:164, leaflet.ts:27-31).
- A returning visit downloads no logo on a phone: the rail's two logos are `loading="lazy"` and hidden there (map-app.tsx:2042-2043, brand-logo.tsx:13), and the measured return run lists no logo file. The brief's lead "the hidden logo (22 KB) can wait" is already solved.
- The build's loader never asks twice for a file that failed (`turbopack-*.js`: `if(r.loadingStarted)return r.promise`, `onerror=()=>{r.reject()}`, and nothing removes the kept promise). After one failure, every later `import()` of that file fails at once, without a request, until the page is reloaded. This matters for 1.1, 1.2 and 1.13.

## Items (area 1)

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
- Done in stage 1: `app/_components/map-code.tsx` loads the map screen (`map-app.tsx`, Leaflet and Supabase with it) with `import()`: as soon as the shell runs for someone who agreed before, else at "I agree". `POLICY_VERSION` has a file of its own (`policy-version.ts`). If that download fails, the screen says so with the list's own words, and "Try again" loads the page again: a newer version of the site may no longer have the old files. Changed later: 1.2 loads the code while the terms are read, and since 1.32 "Try again" asks for the code first and loads the page again only if the site answers. The new checks in `setup-flows.mjs` (`loading`, on a computer and a phone) fail on the old code.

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
- Done in stage 1: `loadAhead` in `app/_components/map-code.tsx`, started by the terms screen once it is there: the map screen's code, then (since 2.26 and 2.27) the dialogs with the Supabase client, the outline, and MapLibre with its worker where WebGL2 works, one after the other and each when the browser is idle. It stops when the person agrees; the map takes over. The new part `terms` in `setup-flows.mjs` checks that before "I agree" every request goes to ICEPik's own address and is a GET, no connection is opened ahead of time, nothing is kept on the device and location isn't asked for. The sentences in README.md, docs/database-handoff.md and the comments say it as it is now; the terms' text is unchanged.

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
- Done in stage 1: the server draws the terms. `lib/start-script.ts` is the inline script: it leaves marks on `<html>` (`data-start`: hold, updated, still), `base.css` follows them, and the app shell takes them away in the frame in which the right screen comes (points 2, 3, 5, 6, 10). The language and the terms' texts go down as context, and nothing on the server calls `activate()`; the same `pickLang()` decides in the inline script whether the page is in the phone's language (point 4; also tried on a scratch build with a second language switched on). Both logos are in the page and one is downloaded (point 1). Point 8 can't happen: the terms need 2,355 to 6,257 px and their box is 156 to 1,080 px high at nine sizes. Point 11: the return visit's first pin costs about 75 ms more at the measuring slowdown (3.47 s against 3.39, seven runs), still well under the baseline. Measured (three runs, the final numbers are under "The end of stage 1"): terms after 0.87 s instead of 3.06, 259.6 KB. New checks in `setup-flows.mjs` (`terms`, `language`); `waitForLanguage`, `capture-layout.mjs` and `a11y-audit.mjs` wait for `data-start` to go. For stage 3: the comments in `lib/i18n/languages.ts` ("English is bundled", "while the splash shows") and `scripts/i18n/visit.mjs` ("the splash gone") are out of date.

### 1.4 Every text of the app is downloaded to show the terms
- Group: A. Stage: 1 (no change to messages/). Risk: medium. Effort: medium. Recommend: yes.
- Where: lib/i18n/core.ts:10 (`import en from "@/messages/en.json"`), imported by lib/i18n/react.tsx:10-23 and so by every component with `useT()`.
- Problem: 945 texts, 74 KB in the chunk, 21.0 KB compressed. The terms screen uses 47 of them at most (`policy.*`, `consent.*`, `lava.*`, `error.siteDataBlocked`, `error.consentScrollFirst`, `demo.about`, `page.*`, `meta.*`): 10.8 KB, 4.2 KB compressed. Splitting map-app.tsx (1.1) does not help here, because consent-screen.tsx needs `useT()`.
- Fix: keep the `en.json` import out of what the consent screen imports. app/page.tsx and app/demo/page.tsx (server) pick the terms' texts out of the language's file and hand them to the shell; the map's bundle brings the full English file and registers it. Every fallback to `EN` has to move with it: core.ts:13, :28, :67 and :77, react.tsx:57 and :97. The type `MessageKey` stays as it is (`import type`). messages/ and languages.ts do not change.
- Gain: about 17 KB, 0.08 s. It is needed: after 1.1 and 1.5 to 1.7, the estimate for the terms screen is 5 to 10 KB page, 32.5 font, 28.6 CSS, about 165 JavaScript, 27 logo and 3 to 5 icon, so 261 to 268 KB against the target of 275.
- Checks: `npm run i18n:check` for the texts themselves; a11y-audit.mjs and capture-layout.mjs state `consent`.
- Done in stage 1: the page brings the terms' texts (`pageLanguage()` in `lib/i18n/server.ts`), with the few for when the map's code can't be downloaded. The full English file is a download of its own (`lib/i18n/english.ts`), asked for with the map screen's code. If it can't be downloaded, the screen says that the map couldn't load, with "Try again", instead of an app without words. Measured (three runs, the final numbers are under "The end of stage 1"): 254.8 KB instead of 271.6 until the terms show, and 2.4 s instead of 2.7. New checks in `setup-flows.mjs` (`terms`).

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
- Done in stage 1: half the drawing size in whole units: 81 KB, 24 KB compressed, each (the wide one was 147 and 53). The script also writes the camera in the same units as the rest, and rounds every point from its exact place, so nothing drifts. Compared with the old files at 96, 144, 160, 192 and 240 px, at 1x, 2x and 3x, all four logos: the average difference is about 1 step of 255 in each picture, at most 1.2% of the dots differ by more than 24 steps, all on edges, and enlarged side by side they look the same. A quarter of the size (19 KB) was left out: twice as many dots differ.

### 1.6 The tab icon is a 139 KB drawing, and it is downloaded on every visit
- Group: A. Stage: 1. Risk: low. Effort: small. Recommend: yes.
- Where: app/icon.svg (138,893 bytes, 50.0 KB compressed, 306 paths, one decimal, 1209x1190). Next.js puts it in the page as `/icon.svg?<hash>` with `sizes="any"`, and the measured browser took it, not app/favicon.ico (8,526 bytes; 16, 32 and 48 px).
- Problem: the browser downloads it to draw 16 to 32 px. The local server sends it uncompressed (139.2 KB measured). Next.js serves it with `public, max-age=0, must-revalidate` (`.next/server/app/icon.svg.meta`), so it is asked for on every visit: the trial run with a full cache (try1.json, `cachedKb`) still downloaded 150.6 KB. Without the icon's 139.2 KB, 11.4 KB are left, which fits the page and its data. That run has no list of files, so this is worked out, not seen. The live host may compress it or answer "not changed"; that can't be seen from here.
- Fix: replace app/icon.svg with app/icon.png made from the same drawing. Sizes from the first auditor's trial, not repeated: 64 px 5.1 KB as a plain PNG and 3.3 KB with a palette, 96 px 10.9 and 4.8 KB. Take 96 px with a palette, because browsers also show the icon larger, for example among shortcuts and bookmarks. Deletes app/icon.svg, adds app/icon.png. If scripts/render-icons.mjs should draw it, it needs more than an entry in `ICONS`: another source (`icepik_icon-faithful.svg`, without the white backing) and a transparent page, as its badge has. design/logos/README.md:38 and :44 name icon.svg. Nothing else in the code uses it; scripts/measure-speed.mjs already matches both names.
- Gain: about 134 KB locally, about 45 KB where the host compresses it, on the first visit, and up to that again on later visits.
- Checks: none. Look at the tab at 1x and 2x in light and dark browser windows.
- Done in stage 1: `app/icon.png`, 96 px with 256 colours, 3.3 KB, instead of `app/icon.svg` (139 KB). Compared with the full-colour drawing at 96, 48, 32 and 16 px on white and on a dark tab: no visible difference. `scripts/render-icons.mjs` does not draw it. In the final measurement Chrome took `app/favicon.ico` (8.9 KB) and not the PNG, so the saving there is 130 KB.

### 1.7 next/image is downloaded to draw an SVG it does not touch
- Group: A. Stage: 1. Risk: low. Effort: small. Recommend: yes.
- Where: app/_components/brand-logo.tsx:1, 27-31, 37 (`getImageProps`). The only use of next/image in the app.
- Problem: Next.js never optimises an `.svg` (next/dist/shared/lib/get-img-props.js:278 sets `unoptimized`), so the call returns the file's own address and size. For that the client part of next/image is in the bundle, with its `Image` component: about ten small modules, 14 KB, about 5 KB compressed.
- Fix: use the imported file directly: `<source srcSet={darkText.src}>` and `<img src={file.src} width={file.width} height={file.height} loading={loading} decoding="async" alt="ICEPik">`. No eslint comment is needed: the rule `no-img-element` skips an `<img>` inside `<picture>`. `getImageProps` also sets `style="color:transparent"`; keep it, so a missing logo looks as it does now. The comment at :37 goes.
- Gain: about 5 KB, 0.03 s.
- Checks: capture-layout.mjs (`brand-logo`, `consent-logo`, `auth-logo`), npm run lint.
- Done in stage 1: `brand-logo.tsx` uses the imported files directly, with the same attributes `getImageProps` gave (`decoding`, the size, `color: transparent`). The largest script went from 1,094 KB to 1,053 KB before compression.

### 1.8 The browser gets Supabase's file storage client and a Buffer copy it never uses
- Group: A. Stage: 2 (it moves to the map's code with 1.1, and delays the first pin there). Risk: medium. Effort: medium. Recommend: try it, and keep it only if it can be done without a patch to a package.
- Where: lib/supabase/client.ts:1 and 14 (`createBrowserClient` of @supabase/ssr, which always builds the full supabase-js client).
- Problem: the browser uses sign-in, four tables, `rpc()` and one realtime channel (use-live-sightings.ts:84, use-my-activity.ts:25-27, settings-dialog.tsx, account-recovery.tsx). No browser code calls `.storage` or `.functions`: photos go through app/actions/photos.ts. In the bundle, storage-js with its Iceberg client is about 7 KB compressed and functions-js 1.5. Line 1630 of storage-js/dist/index.mjs mentions `Buffer`, the only place in the packages the browser gets, and because of it Turbopack adds a 22.5 KB (7 KB compressed) copy of Node's Buffer.
- Fix: first try `turbopack.resolveAlias` in next.config.ts to give the browser, and only the browser, an empty `buffer` (proxy.ts:42 uses Buffer on the server). Then, if that works, a stand-in for storage-js. The larger lead in the brief, not needing Supabase for the first pins at all, belongs to area 2.
- Gain: 7 KB for the Buffer copy, about 15 KB in all, so 0.03 to 0.08 s on the first pin.
- Checks: all flow scripts sign in through this client.
- Not done in stage 2. Since stage 1 the Supabase client only arrives after the first pins (2.26), so the size of its file can't make the first pin come sooner any more, and what is left would need a stand-in for a part of a package.

### 1.9 The font is fetched ahead of the code
- Group: A. Stage: 1. Risk: low. Effort: small. Recommend: only if measuring shows a gain and the change of font isn't noticeable.
- Where: app/layout.tsx:12-15 (`Outfit({ variable, subsets: ["latin"] })`).
- Problem: next/font preloads the 32.5 KB file by default, so it shares the line with the scripts and styles. It blocks nothing by itself: the font is `font-display: swap` with a size-adjusted stand-in, so text shows without it. The `latin` part has every letter Spanish and Indonesian use, so no second file is needed for them (the `latin-ext` file in the build is not preloaded).
- Fix: `preload: false`. The browser then asks for it when the styles have arrived and text needs it. With 1.3 the terms' text exists early, so people would see the stand-in font, and then the change, for longer than now. How the text looks must stay: judge it on the recorded video, and leave this item if the change can be seen.
- Gain: up to 0.16 s on the terms and on the first pin.
- Checks: capture-layout.mjs, but it does not wait for the font (no `document.fonts` in it, unlike scripts/i18n/visit.mjs), so a later font could make its comparison unsteady. If it does, leave this item.
- Not done: measured on 24 December 2026 on a scratch build, five runs each, against the build with 8.1: no clear gain, so it is left out, as decided at checkpoint 1. The terms came after 0.67 s instead of 0.73 (the runs overlap: 0.65 to 0.72 and 0.67 to 0.75), the first pin after 3.77 s instead of 3.59, and the font would change in front of the person's eyes for longer.
- Measured again at the end of stage 2, when it had become the only thing left that seems to help the first pin: 50 to 110 ms sooner in three sittings (2,429 to 2,350, 2,514 to 2,406 and 2,383 to 2,330 ms; 8 to 12 runs each in turns; the ranges overlap). It can be done for people who come back only, so that the terms look as now: someone with an account and an empty cache on a slow connection would see the first texts beside the pins in Arial for a moment (0.7 to 0.8 s when it was built and measured), and then in the right font. That needs the two font files in the repository instead of `next/font/google`, or the page can't know their address. Asking for the font after the map's files, but before the first text, changes nothing for the eye and brings nothing either.
- The owner, 26 December 2026: yes, it doesn't matter if people see Arial for a second.
- Done in stage 2, for someone with an account's cookie (`app/layout.tsx`): the font is asked for when the first text needs it. Everyone else, so whoever reads the terms for the first time, gets it as before. The two files are the ones that Google Fonts gave the build until now, byte for byte, with their licence (`app/fonts/`), and the rules in `app/base.css` are the ones `next/font/google` wrote. So a build no longer asks Google for anything. New check: `setup-flows.mjs` (`loading`), which failed on the build before. In turns with that build, 12 runs each at a slowdown of 4.5: 2,480 to 2,406 ms (the ranges overlap).
- A new agent reviewed it on 26 December 2026. The font files, their rules and the pages are the same as before, `next dev` works, and with `NEXT_DEPLOYMENT_ID` the font still comes from one download. It found two really rare things, which are left:
  - Someone with an account who has to agree again, because the terms have a new version, and whose browser has nothing of ICEPik stored any more, reads the terms in Arial for about a second on a slow connection. The start script knows the stored version, but it waits for the styles, so it could only ask for the font 0.2 s later than the page itself does.
  - The page for an address that doesn't exist downloads the font (32 KB) and doesn't use it, for people without an account's cookie. Asking for the font in the two pages instead of in the layout would end that.

### 1.10 The page itself waits for Supabase's sign-in service, 25 seconds or more during an outage
- Group: B (it changes when and how often the server contacts Supabase). Stage: 1. Risk: high. Effort: medium. Recommend: yes for a limit during an outage, no for removing the call.
- Where: lib/supabase/proxy.ts:40 (`await supabase.auth.getClaims()` in `updateSession`), called for every page by proxy.ts:51.
- Problem: a person with an account gets no byte of the page until this returns. An access token lasts an hour by default, and auth-js renews it from 90 seconds before that, so most return visits first renew it. When the service can't be reached, auth-js tries again with growing pauses until 30 seconds are nearly used up. The first auditor measured it with the app's packages, an expired session and a network that fails at once: 25.4 seconds and 8 requests before `getClaims()` returned, which is what the code adds up to. If the service accepts connections but doesn't answer, it can take longer, because auth-js sets no time limit on a request. To make it happen: have an account, wait an hour, open ICEPik while Supabase's auth is down. What a person sees: an empty tab, or the host's own time-out page. Know Your Rights, which needs no server, can't be opened either. People without an account are not affected (no cookie, no request).
- Fix: for page views (GET), stop waiting after the first failed try, or after a few seconds without an answer, and answer the page without a renewed session; the browser's own client renews it later. Three things to get right, because a mistake here loses accounts, and an unsaved account can't be recovered:
  1. Once the page has been answered, no further try may leave the server. A try that succeeds then exchanges the refresh token for a new one, and no cookie carries the new one to the phone. Make later requests of that client fail like a lost connection.
  2. Don't answer a try with a made-up error of another kind: auth-js deletes an expired session on any error that isn't a failed connection (`_callRefreshToken`).
  3. Don't drop the renewal itself: it is what sets the account's cookie from the server (see "For other areas" on Safari).
- Checks: none. scripts/mock-supabase.mjs would need two switches: a session whose access token has expired, and `/auth/v1/token` not answering (its POST /__mock/expire ends sightings, not sessions). Then check in recovery-flows.mjs that the page answers within a few seconds and the account is still there afterwards.
- Done in stage 1: for page views (GET) the server gives up after the first try that fails, or after 4 seconds without an answer, and answers with the session as it was; the browser's own client renews it later (`patience()` in `lib/supabase/proxy.ts`). After that no request of that client leaves the server any more: to the client it looks like a lost connection, the one error after which it never deletes a session (points 1 and 2). A renewal that works still sets the cookie from the server (point 3), and server actions wait as before. New switch in `mock-supabase.mjs` (POST /__mock/renewals) and new checks in `recovery-flows.mjs` (`outage`): on the build before it the page didn't come within 15 seconds.

### 1.11 A change of language throws away what is open
- Group: C. Stage: 1, because react.tsx is changed there anyway; it must be done before Spanish or Indonesian is switched on. Risk: low. Effort: small. Recommend: yes.
- Where: lib/i18n/react.tsx:160 (`return wantedKey !== undefined && wantedKey === appliedKey`, `useLanguageSetup`) and app/_components/icepik-app.tsx:25.
- Problem: as soon as another language is wanted, this is false until its file has loaded and been applied, even when the file is already there, so the shell replaces `<MapApp />` with the splash and React removes the whole map screen. Everything in it is gone: the open dialog, a half-written report with its photos, the search, the map's position, the live connection. It happens when a language is picked in ICEPik (`rememberLanguage`, waiting for the language picker), when it is picked in another tab, and when the phone's language changes while ICEPik is open (`languagechange`, react.tsx:90). The code elsewhere expects the opposite: sightings-map.tsx:163 "redraw them when the language changes" and :873 "Only a new result moves the map, not a redraw for a new language".
- How to see it: only English is enabled today, so nobody can meet it yet. Use a build with NEXT_PUBLIC_I18N_DEV=1 and `en-XA` (`npm run i18n:pseudo` first): open the report form, type, then in a second tab set `icepik.language` to `en-XA`. The form is gone.
- Fix: the splash only until the first language is in place. After that keep the old language on screen until the new file has loaded, then switch.
- Checks: none. Add one to setup-flows.mjs, or to a script that already uses such a build.
- Done in stage 1: `useLanguageSetup` answers yes from the first language on, so the old one stays on screen until the next has loaded. New part `language` in `setup-flows.mjs`; it runs only on a build with the fake language and is skipped, with a line that says so, on any other.

### 1.12 In another language, the texts are asked for last
- Group: A. Stage: 1 for the terms, 3 for the rest (loading English like the others touches languages.ts). Risk: medium. Effort: medium. Recommend: yes.
- Where: lib/i18n/react.tsx:140-158 (the file is loaded in an effect), lib/i18n/languages.ts:22 (`load`), app/layout.tsx:70 (the server knows the likely language and uses it only for `<html lang>`, the description, the demo's title and the manifest).
- Problem: the request starts only after all scripts have arrived, run and hydrated, and the splash stays until it is answered. There is no limit: on a stalled connection the screen stays empty. English is downloaded as well, 21 KB that Spanish and Indonesian readers never see once their file is complete, because core.ts:67 and react.tsx:57 fall back to it key by key.
- Fix: with 1.3 and 1.4, the server puts the terms' texts of the guessed language into the page, so the terms wait for no second file. For the map screen: start loading the language's file at the same moment as the map's code (1.1, 1.2), not in an effect. In stage 3, once `npm run i18n:check` guarantees complete files: load English like the other languages, so each phone downloads one language.
- Gain: the 0.25 s and 22 KB in the brief on the terms; 21 KB more for the map in stage 3.
- Checks: measure-speed.mjs with a stand-in language.
- Done in stage 1: the terms' texts come with the page in the language the server picked, so they wait for no second file. For the map screen, the file of the phone's language is asked for together with the screen's code (`loadLanguage()` in `lib/i18n/react.tsx`, called by `map-code.tsx`), no longer in an effect. The third part, English like the other languages, stays for stage 3. ICEPik shows only English today, so nothing can be measured yet; checked with the fake language (`language`).
- Corrected in stage 3: once Spanish and Indonesian were on, the script that asks for the map's files early (`app/api/map-files/route.ts`) couldn't tell which texts to ask for and left them out, in every language. They came only after the code had run. Now the page's first script hands it the phone's language. Check: `setup-flows.mjs --only loading`, "...with the texts of this phone's language, and no others"; it fails on `d1cb5fa` in all three languages.

### 1.13 A language file that fails to load leaves English for the whole visit
- Group: C. Stage: 3 (nothing to load until the languages are there, and the fix touches languages.ts). Risk: low. Effort: small to medium. Recommend: yes.
- Where: lib/i18n/react.tsx:147-154 (`useLanguageSetup`): `const lang = messages ? wanted : DEFAULT_LANG; appliedKey = wantedKey;`, and the `load` lines of lib/i18n/languages.ts.
- Problem: falling back to English is meant (comment at :109), but nothing ever tries again, for two reasons. The wanted language is marked as applied, so the effect does nothing more, also not when the connection is back or the person picks the same language again. And `load` is an `import()`, whose failure the build's loader keeps, so even a second call would fail at once without a request until the page is reloaded (see "Facts"). The person sees English, while the picker would show their language as chosen. To make it happen, once a language is on: block its file, open ICEPik, unblock it. It stays English until a reload.
- Fix: load the language's file in a way that can be asked for again, for example as a static file with `fetch`, remember the failure apart from `appliedKey`, and try again on the browser's `online` event and when the language is picked. Without the change to `load`, trying again does nothing.
- Checks: none.
- Also (review of stage 1): since 1.1 the server draws the terms in the phone's language. If that language's file then fails, they turn English while someone reads them. Keep the texts that the page brought, and ask for the file again at "I agree".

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
- How often: really rare in normal use. Approved before the owner's rule for rare problems, and asked again: leave it (24 December 2026).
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
- Done in stage 1: the `missing` list is gone. The new check in `alerts-flows.mjs` failed before (all six headers were missing with `Purpose: prefetch`) and passes now.

### 1.21 Number, plural and list formats are built anew for every text
- Group: A. Stage: 2. Risk: low. Effort: small. Recommend: yes. (Area 2 found the same from the list's side; the fix is here.)
- Where: lib/i18n/core.ts:78 (`new Intl.PluralRules`), :85 (`new Intl.NumberFormat`), lib/i18n/format.ts:13 (`toLocaleTimeString` with options), :21, :92 (`new Intl.ListFormat`).
- Problem: every plural text makes two such objects. Every row of the list (`SightingRow`, map-app.tsx:2808) has "5 minutes ago", up to two counts and a joined list, so up to seven objects for each row at each redraw, and the clock of use-live-sightings.ts:169 redraws every 15 seconds. In Node on this machine: making and using one costs about 30 µs (number), 25 (plural), 10 (list) and 80 (time of day); using a kept one costs 0.3 to 4.
- Fix: keep them in a small Map per locale and options inside format.ts, with one function that both files use. core.ts can't import format.ts today without a circle (format.ts imports core.ts), so the Map goes into core.ts or a file of its own.
- Gain: with 200 rows, 20 to 40 ms per redraw on this processor, several times that on a phone.
- Checks: every script that reads the list; `npm run i18n:check` does not cover it.
- Done in stage 2: `lib/i18n/formatters.ts` keeps each format, by locale and options. Times of day are still made anew: a kept one would go on using the old time zone. `voteLimit` in `lib/units.ts` is worked out only when it is asked for, because the first number format takes a slowed phone about 45 ms, and the first pins need none.

### 1.22 A hidden logo is downloaded when Settings or the setup opens
- Group: A. Stage: 2. Risk: low. Effort: small. Recommend: yes.
- Where: app/_components/map-app.tsx:2687 and 2735 (`<BrandLogo className="account-logo-image" />` inside `.account-logo`).
- Problem: without `loading="lazy"` a browser downloads a picture even when its box is `display: none`. `.account-logo` is hidden except behind Log in and Save account on large screens (globals.css:5573-5577 and :5645). So the first time a returning person with an empty cache opens Settings, 53 KB is downloaded for nothing. After a first visit the terms have already loaded the same file.
- Fix: `loading="lazy"` on these two, as the rail's logos already have (map-app.tsx:2042-2043). The logos inside the forms (settings-dialog.tsx:881 and 1011, account-recovery.tsx:174, 331, 477 and 548) can stay as they are: they exist only while such a form is open, and then the same file shows anyway. The logo then arrives when Log in or Save account opens, so for that person it can appear a moment after the form; its box keeps its size.
- Gain: 53 KB, or 27 after 1.5, once per empty cache, at the moment Settings opens.
- Checks: capture-layout.mjs (`auth-logo`) for the box; look at the logo above Log in on a large screen.
- Done in stage 2, as described. New check in `setup-flows.mjs` (`settings`): it fails on the code before it.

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
- Found at the end of stage 1: `app/layout.tsx` (the comments at `appleWebApp` and `viewport`) says that `globals.css` pads the safe areas. Since 8.1 that is `base.css`.

### 1.26 The account's cookie may also travel over an unencrypted connection
- Group: B (it changes a cookie). Stage: 3. Risk: medium. Effort: small. Recommend: yes, after a look at what the live host sends.
- Where: lib/supabase/client.ts:14-17, lib/supabase/proxy.ts:16-17 and lib/supabase/server.ts:20-21: `cookieOptions` holds at most a name. @supabase/ssr's own defaults (dist/main/utils/constants.js) are path, SameSite=Lax, HttpOnly off and 400 days, without `Secure`.
- Problem: the cookie holds the account's access and refresh token. Without `Secure`, a browser also sends it with a plain `http://` request to the same host. Somebody on the same Wi-Fi who gets the phone to make one such request could read it, act as that account and see which reports and votes are its own. Browsers prevent this once the host has told them to use only https (HSTS). Vercel normally sends that header, but nothing in the repository sets or mentions it, so it can't be confirmed from here. HttpOnly can't be used, because the browser's own client reads the cookie.
- Fix: add `secure: true` to `cookieOptions` in the three places, only on https, so that the checks against `http://127.0.0.1` keep signing in. The name and the content of the cookie stay, so nobody is signed out; existing cookies get the mark when they are next written. First check the live site's answer for `Strict-Transport-Security`: if it is there with a long time, this is a second lock and not urgent.
- Checks: none. All flow scripts sign in through this cookie; add a look at the attribute to recovery-flows.mjs, which needs an https stand-in or a small Node check of the options.

### 1.27 Accounts: renewing a session
- Group: C. Stage: 1. Risk: low. Effort: small. Recommend: yes, soon. Found while checking 1.10, 24 December 2026. It was there before this work.
- How often: not seen in normal use with few people, but not practically impossible either.
- Where: `lib/supabase/`.
- Problem: when Supabase answers "too many requests" (429) to the renewal of a session, its client deletes the session. An unsaved account is lost for good that way, and with it the person's own reports. Many people behind one address, as on a school's Wi-Fi, can bring that answer about. Tried in a browser against the stand-in database.
- Fix: a `fetch` of our own for every client (`lib/supabase/renewals.ts`): to the client that answer looks like a lost connection, so it keeps the session and tries again.
- Checks: `recovery-flows.mjs` (`outage`).
- Done in stage 1: in a commit of its own, with checks in `recovery-flows.mjs` (`outage`): on the code before it three of them fail, with it all pass. Live since 24 December 2026, so the details are here now. `docs/database-handoff.md` names the file too.

### 1.28 A language whose file failed once isn't asked for again
- Group: C. Stage: 1. Risk: low. Effort: small. Recommend: yes. Caused by 1.11, found by the review of stage 1, 24 December 2026.
- How often: never today, because only English is on. With a second language: when its file fails once, and the person then chooses English and that language again.
- Where: `lib/i18n/react.tsx` (`loadLanguage`, `complete`).
- Problem: the language counted as loaded even when its own file had failed, so English stayed until the page was loaded again.
- Fix: it counts as loaded only with its own file.
- Checks: none in the repository. A development build takes another path, so the check could only fail on a normal build with a second language. Tried in a scratch copy with one: English stayed before, the language shows now.
- For whoever builds the choice of a language: `useLanguageSetup` asks again only when the wanted language changes. On a phone set to Spanish whose Spanish file failed, choosing Spanish changes nothing, so the choice itself has to call `loadLanguage()`.
- Done in stage 1: as described.

### 1.29 Accounts: renewing a session, the other answers
- Group: C. Stage: 1. Risk: low. Effort: small. Recommend: yes. Found by the review of stage 1, 24 December 2026. It was there before this work.
- How often: really rare.
- Problem: the client also deletes the session after nearly every other refusal of its renewal, for example a page from something between here and Supabase (a firewall's 403). Tried against the stand-in database.
- Fix: the session only ends when Supabase says that it is over: logged out, expired, its account deleted or blocked, or a token that isn't valid any more. After anything else the client keeps it and tries again.
- Done in stage 1: in a commit of its own, with checks in `recovery-flows.mjs` (`outage`) for both sides: on the code before it five of them fail, with it all pass. Live since 24 December 2026.

### 1.30 While the sign-in service is down, a vote or a post takes about 50 seconds
- Group: C. Stage: 1. Risk: low. Effort: small. Recommend: no. Found by the review of stage 1, 24 December 2026. It was there before this work.
- How often: only during an outage of the sign-in service, for someone whose session has just run out.
- Where: `lib/supabase/proxy.ts`, `lib/supabase/server.ts`.
- Problem: the page's request and then the action itself each try to renew the session for about 25 seconds, 16 tries together. Measured with a vote: 51 seconds, on 0b2af95 and today. Then it goes through. The web host may stop it earlier: not known.
- Fix, if wanted: one short limit for both, as pages have since 1.10, and the action answers with an error. The session must stay.

### 1.31 The screen is empty after "I agree" while the map's code stalls
- Group: C. Stage: 1. Risk: low. Effort: small. Recommend: no. Found by the review of stage 1, 24 December 2026. A side effect of 1.1.
- How often: rare. On an ordinary phone connection the code is there before anyone has read to the end of the terms. It needs a connection that stalls without failing.
- Where: `app/_components/icepik-app.tsx`.
- Problem: a download that fails shows a message with "Try again"; one that stalls shows nothing. Before 1.1 the same emptiness came before the terms.
- Fix, if wanted: after some seconds, show the message that a failed download shows.

### 1.32 "Try again" without a connection ends on the browser's error page
- Group: C. Stage: 1. Risk: low. Effort: small. Recommend: yes. Found by the review of stage 1, 24 December 2026. A side effect of 1.1.
- How often: really rare: the connection has to drop between the terms and the map's code, a few seconds.
- Where: `app/_components/icepik-app.tsx` (`MapFailed`).
- Problem: the button loads the page again, which can't work offline.
- Fix, if wanted: ask for the code first, and load the page again only if that fails with a connection.
- Done in stage 1: "Try again" asks for the code again. If that fails too, one small request finds out whether the site answers: then the page is loaded again (a newer version is out), otherwise the message stays, with the texts it has. New checks in `setup-flows.mjs` (`loading`): without a connection, once it is back, and with this version's files gone. The first two fail on the code before it.

### 1.33 A translation tool that changes the terms before the page's code runs
- Group: C. Stage: 1. Risk: low. Effort: small. Recommend: yes, the colour. Found by the review of stage 1, 24 December 2026. A side effect of 1.1.
- How often: not known. It was only made to happen, not seen with a real browser's translation. It needs a slow connection.
- Where: `lib/theme.ts` (`showTheme`), `app/_components/icepik-app.tsx`.
- Problem: the server's page now has the terms in it. If their text isn't what React expects, React builds the whole page again. In light mode one dark frame shows, and the tag with the toolbar's colour is gone for that visit.
- Fix, if wanted: add the tag again when it is missing.
- Done in stage 1: the tag is added again when it is missing. The dark frame stays, as the owner decided. New check in `setup-flows.mjs` (`theme`), which fails on the code before it.

### 1.34 "Try again" waits too long when the connection stalls
- Group: C. Stage: 2. Risk: low. Effort: small. Recommend: yes, in stage 2. Found by the review of 1.32, 25 December 2026. Side effect of 1.32. Tried by me too.
- How often: really rare. It starts where 1.32 starts (the map's code couldn't be downloaded), and the next try must stall instead of failing.
- Where: `app/_components/icepik-app.tsx` (`MapFailed`).
- Problem: the button stays on "Trying again…" and ignores every press until the browser gives up the stalled download, also when the connection is good again. Before 1.32 a second press loaded the page again. Loading the page again still helps.
- Fix: a time limit for the new try, for example 15 seconds. After it, go on as if the download had failed.
- Done in stage 2: after 15 seconds the new try counts as failed. If the site answers, the page is loaded again; if not, the button can be pressed again. New check in `setup-flows.mjs` (`loading`), which fails on the code before it.

### 1.35 "Try again" first shows the sightings from when the app was opened
- Group: C. Stage: 2. Risk: low. Effort: small. Recommend: yes, in stage 2. Found by the same review. Side effect of 1.32 and 3.4. Tried by me too.
- How often: really rare. As 1.34, and the new try must come long after the first.
- Where: `lib/first-sightings.ts`, `app/_components/icepik-app.tsx` (`MapFailed`).
- Problem: the sightings that were asked for at the start are kept until the map is there. With live updates the list is right again about a second later. Without them, sightings that came since are missing, and ones that were taken down still show, until the person comes back to the app. Expired ones are left out.
- Fix: ask for the sightings again when "Try again" is pressed.
- Done in stage 2: "Try again" asks for the sightings anew. New check in `setup-flows.mjs` (`loading`), which fails on the code before it.

### 1.36 After "Try again" the keyboard's focus is on nothing
- Group: C. Stage: 2. Risk: low. Effort: small. Recommend: yes, in stage 2. Found by the same review. Side effect of 1.32. Tried by me too.
- How often: really rare, as 1.34.
- Where: `app/_components/icepik-app.tsx` (`MapFailed`).
- Problem: the button goes away when the map comes. The next Tab goes to "Skip to main content", so nobody is stuck, but a screen reader isn't told that the map is there. After "I agree" to changed terms it is the same, and always was.
- Fix: as the list's own "Try again" does: move the focus to the heading "Nearby reports".
- Done in stage 2: the focus goes to the heading "Nearby reports", or to the main content where the list is closed (phones), as "Skip to main content" does. New check in `setup-flows.mjs` (`loading`), which fails on the code before it.

### 1.37 React starts, and only then the map's code is asked for; the map screen is drawn only once Leaflet is here
- Group: A. Stage: 2. Risk: medium. Effort: medium. Recommend: yes: without it the first pin stays above 2.5 seconds. Found while measuring in stage 2, 25 December 2026.
- Where: `app/_components/icepik-app.tsx`, `app/_components/map-code.tsx`, `app/_components/map-app.tsx`, `lib/first-sightings.ts`, `lib/use-live-sightings.ts`.
- Problem: for someone who agreed before, three things waited for each other although they needn't. The map's code and the sightings were asked for only when React had started. The map screen was drawn only when all of its code was here, with Leaflet, the largest file, as the last. Then it was drawn a second time for the sightings, which had arrived long before.
- Fix: `instrumentation-client.ts`, which Next.js runs before React starts, asks for the code and the sightings, only when today's terms were agreed to on this phone. Leaflet and the map in it are a download of their own, and React prepares the rest of the screen out of sight meanwhile (`<Activity>`: nothing of it runs or shows before the map is there). Sightings that are here already are in the first drawing.
- Done in stage 2, as described. New checks in `setup-flows.mjs` (`loading`). The numbers are under 1.38.

### 1.38 The browser learns the names of the map's files one round trip too late
- Group: A. Stage: 2. Risk: medium. Effort: medium. Recommend: yes, as 1.37. Found while measuring in stage 2, 25 December 2026.
- Where: `lib/start-script.ts`, `app/api/map-files/route.ts` (new).
- Problem: only the shell's own code knows which files the map needs, so they were asked for once all of it had arrived. On a slow connection the line is then empty for a whole round trip.
- Fix: a small script of ICEPik's own, at the new address `/api/map-files`, knows the names, which the build writes into it. The page asks for it only when today's terms were agreed to on this phone. It asks for the map's files when at most one of the shell's is still missing: earlier, they would slow the shell down. If the build can't find the names, the script does nothing and everything loads as before.
- It sends nothing about the person: the address is the same for everyone, and it is a file made at the build. It is a new address on ICEPik's own site, so the owner is told.
- With a second language (stage 3) the script leaves the texts to the map's code, because it can't tell which language the phone shows.
- Tried and left out: preloading through React's own script tags (no gain); starting when two or three of the shell's files are still missing (slower); drawing the list a frame after the pins (no proven difference).
- Done in stage 2, as described. First pin of a returning person with an empty cache, 1.37 and 1.38 together, 5 runs each at a slowdown of 5.55: 3673 (3604 to 3809) ms before all stages, 2461 (2423 to 2550) ms with them. With a full cache: 2494 (2290 to 2686) before, 1272 (1201 to 1552) with them. New checks in `setup-flows.mjs` (`loading`): the names are the ones the map loads, nothing is downloaded twice, also where the host adds a version to every address.

### 1.39 An answer from the database that isn't a list takes the whole page down
- Group: C. Stage: 2. Risk: low. Effort: small. Recommend: no. Found by the review of 1.37, 25 December 2026, and tried in a browser.
- How often: really rare, probably impossible in normal use. The database always answers with a list, and the page of a Wi-Fi login isn't JSON and is handled.
- Where: `lib/first-sightings.ts` (`readSightings`). It comes from 1.37.
- Problem: the first question for the sightings is answered with status 200 and JSON that isn't a list. The answer is now used while React draws, so the page says "This page couldn't load". Before 1.37 the map showed and the list stayed on "Loading sightings…".
- Fix, if wanted: `return Array.isArray(sightings) ? sightings : null;`, as after any other failure.

### 1.40 After "Try again" has stalled, the next press waits for the same stalled download
- Group: C. Stage: 2. Risk: low. Effort: small. Recommend: no. Found by the review of 1.34, 25 December 2026, and tried in a browser.
- How often: really rare. The map's code must fail, the new try must stall, and ICEPik's site must be out of reach at that moment.
- Problem: when the connection is back and the person presses again, no new download starts. After 15 seconds the page loads again and the map comes. Still better than before 1.34, when the button stayed on "Trying again…".
- Fix, if wanted: remember that the try stalled; at the next press ask first whether the site answers, and then load the page again at once.

### 1.41 Finish the setup in one tab while the map is still on its way in another: that one doesn't ask for the location
- Group: C. Stage: 2. Risk: low. Effort: small. Recommend: no. Found by the review of 1.37, 25 December 2026, and tried in a browser.
- How often: really rare. It needs two tabs, a slow download and the setup finished in just those seconds.
- Problem: the waiting tab doesn't ask for the location on that visit. The location button on the map, or loading the page again, helps. With the permission already given or refused nothing is different.
- Where: `lib/use-my-position.ts` (`begin`, `holdFirstAsk`). It comes from 1.37.

### 1.42 The first pins wait for their names
- Group: A. Stage: 2. Risk: low. Effort: small. Recommend: yes: without it the first pin stays above 2.5 seconds. Found while measuring in stage 2, 25 December 2026.
- Where: `app/_components/pin-layer.ts` (`create`, `update`), `app/_components/sightings-map.tsx`.
- Problem: every marker was drawn with its name (`title`). The browser takes long to make its first number, plural or list format, about 90 ms on a slow phone, and the first pins waited for it.
- Tried first: making the formats while the browser is idle (there is no idle moment before the pins), and doing without formats for small numbers and lists of one (the next format then took the 90 ms). No gain, both undone.
- Done in stage 2: the first names come right after the first picture of the pins (`nameAll`). Later pins have theirs at once.
- The numbers are under 1.47.
- The part `pins` checks since the stage's review that every pin has its name, also a new one: with the call taken out, both checks fail.

### 1.43 The list of what is in view is drawn before the first pins, and before every move of the map
- Group: A. Stage: 2. Risk: medium. Effort: small. Recommend: yes: without it the first pin stays above 2.5 seconds. Found while measuring in stage 2, 25 December 2026.
- Where: `app/_components/map-app.tsx` (`onViewChange`), `app/_components/sightings-map.tsx` (`reportView`).
- Problem: the map told the screen what is in view while it was being made, and after every move. React drew the list in the same go, about 145 ms on a slow phone, before the browser could show the pins or the map in its new place.
- Done in stage 2: at the start the map says so after the first picture of the pins, and React draws the list as a transition (`startTransition`), which lets presses and the map's own picture go first. The list shows its loading rows until then, as before. The first pins gain from it; for a move of the map no difference could be measured (263 ms instead of 268, 5 runs each).
- The numbers are under 1.47.

### 1.44 All texts are copied once more at the start
- Group: A. Stage: 2. Risk: low. Effort: small. Recommend: yes: without it the first pin stays above 2.5 seconds. Found while measuring in stage 2, 25 December 2026.
- Where: `lib/i18n/react.tsx` (`loadLanguage`).
- Problem: `{ ...(own ?? EN), ...wanted.texts }` copied close to a thousand texts, 30 ms on a slow phone, although only a build for translators has texts to put over them (`wanted.texts`).
- Done in stage 2: copied only then.
- The numbers are under 1.47.

### 1.45 The check of the spot loads before the first pins
- Group: A. Stage: 2. Risk: low. Effort: small. Recommend: yes: without it the first pin stays above 2.5 seconds. Found while measuring in stage 2, 25 December 2026.
- Where: `lib/pin-check.ts` (new), `lib/pinnable.ts`, `app/_components/reporting.tsx`, `app/_components/dialogs.tsx`.
- Problem: `lib/pinnable.ts` (5 KB), which finds where a pin may go, came with the map screen, but nothing needs it before the report form.
- Done in stage 2: it is downloaded with the report form, right after the first pins. The map keeps the address of its tiles for it until then (`setTileTemplate`). If the download fails, "Submit a report" says so, and the next press tries again.
- The numbers are under 1.47.

### 1.46 Leaflet is downloaded whole, with the parts ICEPik never uses
- Group: A. Stage: 2. Risk: medium. Effort: small. Recommend: yes: without it the first pin stays above 2.5 seconds. Found while measuring in stage 2, 25 December 2026.
- Where: `lib/leaflet-parts.js` (new), `next.config.ts` (`turbopack.resolveAlias`).
- Problem: `import "leaflet"` always brings the whole library: 43 KB with the map in it, the largest file before the first pins. ICEPik uses neither its popups, tooltips, zoom and scale controls, nor its shapes other than the circle.
- Done in stage 2: one file lists the parts that are used, from Leaflet's own source files in the same package, and takes the place of `leaflet` in the build, also for MapLibre's plugin. 31 KB instead of 43. No new package, and Leaflet itself is unchanged. If a part that ICEPik itself uses is missing in that list, the build stops and names it (tried). It says nothing about a part that only MapLibre's plugin uses: then the map stays on its simple pictures, and `setup-flows.mjs --only drawing` fails (2 of its 5 checks, tried by the stage's review).
- When Leaflet gets a new major version, or the plugin is updated, this list must be looked at and that check run.
- The numbers are under 1.47.

### 1.47 The map's largest file is asked for among the first
- Group: A. Stage: 2. Risk: low. Effort: small. Recommend: yes: without it the first pin stays above 2.5 seconds. Found while measuring in stage 2, 25 December 2026.
- Where: `app/api/map-files/route.ts`.
- Problem: the file with Leaflet was asked for before the texts, so on a slow connection all came late together, and React could prepare the rest of the screen only when Leaflet was there already.
- Done in stage 2: the largest group of files is asked for last. The order is worked out at the build from the sizes.
- Tried and left out, each 9 runs in turns with the build before it, ranges overlap: the font later (1.9), not preparing the hidden terms for someone who agreed before, the alerts' code later (7.20). At the end of the stage five more, none with a gain except the font: see "The first pin" in `PROOF.md`.
- Numbers, 1.42 to 1.47 together, first pin of a returning person with an empty cache, 7 runs each in turns at a slowdown of 5.45: 2642 (2599 to 2678) ms before, 2458 (2408 to 2494) with them. One by one most of them are too small to prove (20 to 60 ms, and the ranges overlap); they stay because the required 2.5 seconds needs them together. The calibrated comparison with the first build is in `docs/speed/stage-2.json`.
- Corrected in stage 3: the order was worked out from the sizes, and stage 3's styles grew past Leaflet by 806 bytes (107,969 against 107,163). So Leaflet was asked for among the first again. The order now goes by what is in the files, not by their size. Check: `setup-flows.mjs --only loading`, "...and Leaflet, the largest, after the styles and the texts"; it fails on `d1cb5fa`.

### 1.48 The dialogs' texts are downloaded before the first pins
- Group: A. Stage: 3. Risk: medium. Effort: small. Recommend: yes: without it the first pin stays above 2.5 seconds. Found while checking `PROOF.md`, 29 December 2026.
- Where: `lib/i18n/languages.ts` (`load`), `lib/i18n/english.ts`, `app/_components/dialogs.tsx`.
- Problem: since stage 2 the dialogs' code comes after the first pins, but their texts still came before them: 9 to 10 KB of the 22 to 24 KB of each language.
- Done: `messages/<code>.json` stays one file. A small loader (`lib/i18n/text-parts.cjs`, used by `next.config.ts`) makes two downloads of it while the app is built. The later one holds the texts of Settings, the setup, the recovery key, the report form and Know Your Rights, and comes with their code. A dialog opens only with both, so none shows without its texts; if they can't be downloaded, the message is the one for a dialog's code.
- Checks: `setup-flows.mjs --only loading` ("...and the texts of the dialogs are asked for after the first pins", "If the dialogs' texts can't be downloaded…", "...the next press asks again and opens it, with all its texts", "...and another language picked there comes with them too"). `npm run i18n:check` follows the code that is there before the dialogs and says when it names a text that comes later, or when a text needn't come early any more.
- Numbers, with the corrections of 1.12 and 1.47: see "The first pin" in `PROOF.md`.

## Looked at and left alone (area 1)

- lib/device-storage.ts: every value read from localStorage is checked before use (types, known choices, JSON in try/catch); damaged values become the defaults. `clearDeviceStorage` covers every key defined in the file, for the map and the demo, and no other file of the app writes to localStorage or sessionStorage.
- Damaged session cookies do not break the page: @supabase/ssr 0.12.7 treats them as absent (the first auditor tried six kinds of damage; not repeated).
- app/globals.css is 25 KB compressed on the terms screen, which needs little of it: area 8. leaflet.css (about 3.5 KB with headers) loads with it in layout.tsx:8; moving it behind globals.css could change which rule wins, for almost no gain.
- Large install icons (icon-512.png 80 KB, maskable-512.png 59 KB) are only downloaded when the app is installed. icon-192.png (23 KB) is also the notification's picture (public/sw.js:20).
- package.json: every dependency is used. `leaflet-providers` for three addresses only, see below. `react-dom` and the `@types` packages are needed by Next.js and tsc.
- next.config.ts, tsconfig.json, eslint.config.mjs, the workflow and its script, lib/features.ts, lib/supabase/config.ts, pick.ts, server.ts, dev.ts, lava-lamp.tsx, theme-script.ts, icon-tap.ts: no problem found beyond the items above. The pause button is rightly hidden with reduced motion (globals.css:5917-5922).
- Secrets: the area's browser code reads only `NEXT_PUBLIC_` values. Nothing in the area's files logs.

## For other areas (area 1)

- Area 5 (accounts), please check first, because it can lose accounts: on a first visit the account's cookie is written by the browser (`document.cookie` in @supabase/ssr, through `createBrowserClient`, lib/supabase/client.ts:14, and `signInAnonymously`, account-starter.tsx:66). Safari limits cookies written by a page's own script to 7 days, whatever date they carry. If that holds here, an iPhone user in Safari who doesn't come back within a week loses an unsaved account, and with it the right to delete their reports. Only a renewal by lib/supabase/proxy.ts writes the cookie from the server, for 400 days, and a later renewal by the open page writes it from the browser again. The code path is confirmed; the limit is general knowledge of Safari, not tested, and no document in the repository mentions it.
- Area 5: two tabs open on the terms. Agreeing in one shows the map in both (`storage` event), and both AccountStarters look for a session at the same moment, find none and sign up (account-starter.tsx:46-66). Possible result: two accounts, the last one kept. The code allows it; not run.
- Area 3: `leaflet-providers` is about 6.8 KB compressed (area 3 measured it; the 8.4 KB chunk also holds `readableLabels`) for three tile addresses and their credits (sightings-map.tsx:353, 354, 360, 421), and it is loaded before the first pin. Writing the three addresses out would save it and a dependency (area 3, 3.6).
- Areas 2 and 3: a failed `import()` is never asked for again by the build's loader, so every "try again" around one has to reload the page (area 3, 3.10; area 2's item on the same `import("./leaflet")` leaves this question open: the answer is that the button must reload).
- Area 2: `photosAvailable(demo)` (map-app.tsx:307, app/actions/photos.ts) sends a server action, a POST to `/`, on every start (1.3 KB in the measured return visit), and each one passes through the session renewal of proxy.ts too.
- Area 7: public/sw.js:26-60 formats numbers and works out distances itself, "Keep in step" with lib/i18n/format.ts:58-67.
- Area 8: the glass card over the moving background on the terms screen (globals.css:5421-5566): four layers of 110vmax with `will-change: transform` behind a `backdrop-filter`.

## Read (area 1)
By the first auditor, in full, and read again in full for this check unless marked: app/layout.tsx 84, app/page.tsx 5, app/demo/page.tsx 20, app/manifest.ts 33, app/_components/icepik-app.tsx 29, consent-screen.tsx 97, policy.tsx 71, brand-logo.tsx 41, demo-context.tsx 21, lava-lamp.tsx 52, lib/theme.ts 66, lib/theme-script.ts 24, lib/i18n/core.ts 97, dev.ts 51, en-xa.d.ts 7 (first auditor only), format.ts 93, index.ts 6, languages.ts 49, pick.ts 38, react.tsx 167, server.ts 26, lib/device-storage.ts 427, lib/features.ts 37, lib/supabase/config.ts 49, lib/supabase/proxy.ts 43, proxy.ts 84, next.config.ts 72, package.json 40, tsconfig.json 34, eslint.config.mjs 20, .github/workflows/update-modern-web-guidance.yml 71, .github/scripts/update-modern-web-guidance.sh 40. Also account-starter.tsx 125, lib/icon-tap.ts 41, lib/supabase/client.ts 35 and server.ts 38. For this check also postcss.config.mjs 7.

By script only (size, compressed size, paths, decimals, dimensions): app/icon.svg, app/favicon.ico, app/apple-icon.png, public/brand/*.svg, public/icons/*.png.

Not opened: .env files, and the files the brief says never to open whole.

# Area 2: The map screen

## State and effects of map-app.tsx (area 2)
43 `useState`, 32 effects (2 of them `useLayoutEffect`), 9 `useEffectEvent`, 38 `useRef`.

| Group, and what it would become | State (line) | Refs (line) | Effects (line) | Functions and markup |
|---|---|---|---|---|
| Notice: `useNotices` + `<NoticeBox>` | notice 374, noticeKind 376 | 377, 460, 466, 468, 469, 502, 577, 580, 596 | 461 keep setting, 496 demo notice, 503 connection lost | 470-492, 575-627, 1970-1978; 2000-2040, 2800-2802 |
| Search: `useSearch` + `<SearchBox>` | query 430, results 431, searching 432, searchError 433, noResults 435, searchResult 436 | 437, 438, 439 | 1136 tap outside | 92-153, 1029, 1798-1911; 2158-2261 |
| Panel and lists: `<Panel>`, `<NearbyList>` | panelOpen 367, bounds 373, sheetCovers 426, retrying 513 | 911 listScroll | 912 (layout) list position, 1121 inert map, 1198 desktop join, 1243 sheet measure | 514, 1185, 1376-1409, 1478-1486, 1913-1944; 2144-2405; SightingRow 2808-2839 |
| Cards: `useCard` + `<GroupCard>` | selectedId 338, revealCount 341, groupIds 342, controlsCovered 322 | 423, 1171 | 1161 gone, 1179 (layout) grow, 1274 reveal, 1313 reveal on resize, 1324 covers the buttons | 894-907, 1146-1177, 1436-1457, 1771-1796; 2407-2448 |
| Report and choosing a spot: `useReport` | picking 348, draft 352, reportFormOpen 353, reportSearch 356, checkingSpot 358, restoreTick 364, reportBusy 747 | 360, 361, 363, 679, 742 | 672 restore view, 680 latestScreen, 880 `--dock`, 1127 aria-describedby | 631-669, 1488-1643; 2484-2535, 2637-2680 |
| Naming a place: `usePlaceNaming` + `<PlaceForm>` | naming 319, placeDraft 351 (picking is shared) | 320 | none | 1649-1747, mapPlaces 1750; 2450-2483 |
| Setup preview and location: `useSetupPreview` | setupOpen 327, preview 387, setupLocationProblem 404, previewHeld 410 | 335, 336, 406, 407 | 825, 844 preview, 1304 position, 1357 status | 763-855, 1278-1303, 1348-1374; 2536-2558, 2682-2722 |
| Dialogs, focus, Back, Escape: stays in MapApp | modal 343, lavaPaused 347, profileMenu 718, settingsTab 731, backSteps 977 | 378, 416, 418, 421, 751, 1040 | 400 title, 1009 keys, 1085 focus | 685-760, 941-1007, 1041-1084; 2724-2788 |
| Account | supabase 287, user 291, starterHidden 371, starterCovers 1092 | none | 444 auth, 1093 starter measure | 2790-2796 |
| Photos | photoServer 303 | none | 304 | none |
| Map buttons and report button: `<MapControls>`, `<ReportButton>` | zoomShown 858, roaming 868, mapKeyboardFocus 428 | 859, 869 | 865, 875 cleanups | 860-874; 2559-2624 |
| Alerts | openRequest 526 | 293, 540, 554, 1466 | 546, 555 in-app notice, 1467 open | 527-537, 1461-1465 |
| Used by nearly all | none | 332 mapApi | none | none |

Order in which they can be moved, one at a time: 2.34 to 2.43. `closeTop`, `backPressed` and `backDepth` (941-1007) read nearly every group, so each move has to leave their order as it is.

## The questions asked for this area (area 2)
**What waits for the Supabase client before the first pins.** See 2.26.

**What re-renders.** Everything is one component without `memo`, and React Compiler is off, so any state change renders all of MapApp, including every row of `nearby`, also while the phone's list is closed.

| What happens | State that changes | What is redone |
|---|---|---|
| Clock, every 15 s | `now`, and a new `sightings` array | all of MapApp, every row, **every pin on the map** (2.22) |
| A pin changes | `byId` | the same |
| A reload with nothing new | `byId`, `now`, `lastSync` | the same (2.23) |
| The person moves | `position`, a new object at each fix | all of MapApp and every row; the blue dot; the covered-area test (2.13). Not the pins |
| A key in search | `query` | all of MapApp and every row. Not the pins |
| A map drag | `roaming` on, `bounds`, `roaming` off | all of MapApp three times |
| A tap on the map | `zoomShown` on and off | all of MapApp twice |
| A key in "name this place" | `naming` | all of MapApp, and every saved place on the map (2.25) |

**Dialogs imported statically.** See 2.27.

## Bugs (area 2)

### 2.1 A tapped alert says its sighting is gone when ICEPik was asleep in the background
- Group: C. Stage: 2. Risk: low. Effort: small. Recommend: yes.
- Where: map:1461-1471 (`openRequested` and its effect); `lib/use-live-sightings.ts:78-103` (`reload`)
- Problem: the effect waits only for the first load ever: `loadState !== "ready"`, and `loadState` never goes back to "loading". After that, `openRequested` decides on the list it has: `if (sightings.some((s) => s.id === request.id)) return showSighting(...)`, otherwise `showNotice(msg("alerts.sightingGone"))`. Steps: open ICEPik on a phone with alerts on; switch to another app long enough for the phone to freeze the page (Realtime events are missed); someone posts near a saved place; tap the alert. `public/sw.js:321-328` focuses the window and posts `open-sighting`. The reload for "visible again" (`use-live-sightings.ts:154`) has only just started and needs the network, while `takePendingOpen()` reads IndexedDB in milliseconds. The person sees "That sighting is no longer on the map." and no card; the pin appears a moment later. In this app that reads as an all-clear.
- Fix: if the sighting is not in the list, wait for the reload that is already under way (keep its promise in the hook, so no extra request is sent), then look once more. Allow for the worker's message arriving just before the page's "visible" event, when no reload has started yet. If that reload fails, or the list isn't live, move the map there without saying the sighting is gone. No text changes.
- Checks: `scripts/alerts-flows.mjs`, part "tap" (starts at `if (wants("tap"))`), covers only a page that is awake. Add a case where the sighting reaches the stand-in without a Realtime event.
- Done in stage 2, as written: `lib/use-live-sightings.ts` says when the list has caught up (`caughtUp`), without a request of its own. New checks: `alerts-flows.mjs` (`asleep`).

### 2.2 A tapped alert opens its card behind an open dialog
- Group: C. Stage: 2. Risk: medium. Effort: small. Recommend: yes.
- Where: map:1453-1465 (`showSighting`, `openRequested`)
- Problem: neither calls `setModal(null)` or `setProfileMenu(null)`, though the comment at 1459 says the alert opens "as tapping its pin does". Steps: leave ICEPik in the background with Settings or Know Your Rights open, tap an alert. The card opens in the map, which is `inert` behind the dialog (2104), so nothing seems to happen. With the report form open, the card also opens behind it, and Cancel then puts back the card from before (`cancelReport`, 657). While a spot is being chosen on a phone, `globals.css:3968` hides the card.
- Fix: in `openRequested`, close Know Your Rights and the profile menu first. In every other case (setup, report form, choosing a spot, naming a place) keep the request in `openRequest` until they close, and do the same for Settings while one of its account forms is open. Settings on a plain section can close.
- Watch out: `closeGuard` is not enough to protect Settings. It is set only once the recovery key is on screen (`settings-dialog.tsx:180`). Closing Settings while "Save account" is still working (`settings-dialog.tsx:847-874`) would drop the key it is about to show, which is shown once.
- Checks: none. Same place as 2.1.
- Done in stage 2, as written, with its warning: Settings only closes when none of its forms is open. New checks: `alerts-flows.mjs` (`busy`).

### 2.3 If the map's code fails to load, the list says "Loading sightings…" for ever
- Group: C. Stage: 1. Risk: low. Effort: small. Recommend: yes. The same problem as 3.10 (its first point): one fix.
- Where: `app/_components/sightings-map.tsx:318` (`import("./leaflet").then(...)`, no `catch`); map:1935 (`loadState === "loading" || !bounds`)
- Problem: `bounds` is only set once Leaflet runs (`sightings-map.tsx:626`), and the line for "still loading" comes before the one for errors. Steps: open the map on a connection that drops during that download, or from an old tab after a new deployment. The person sees an empty map and "Loading sightings…" with no "Try again", although the sightings themselves arrived.
- Fix: catch the failed import, tell MapApp, and show the existing `error.listLoadFailedTitle` / `error.listLoadFailed` with its "Try again". In this case the button must reload the page. No new text.
- Checks: none. Add one to `setup-flows.mjs` that aborts the Leaflet file.
- Done in stage 1: with 3.5, Leaflet is part of the map screen's code, so a failed download is the case of 1.1, with its message and button. `setup-flows.mjs` (`loading`) aborts that file, and brings it back for "Try again".

### 2.4 Asking the map to move before Leaflet has loaded does nothing, and is never repeated
- Group: C. Stage: 1. Risk: low. Effort: small. Recommend: yes, before or together with 2.26.
- Where: `sightings-map.tsx:175-177` (`showPoint`), `188` (`showPoints`), `197` (`centerOn`: `if (!L || !instance) return Promise.resolve()`), `225` (`focusSpot`); callers map:832, 1272, 1294, 1301, 1463; map:1127-1132 (looks for `.leaflet-container` once)
- Problem: `mapApi.current` exists from the first render, so `if (!mapApi.current) return` at 1280 and 1285 does not mean the map is there. `onMyPosition` sets `centeredOnMe.current = true` and then calls a `centerOn` that does nothing: the map stays on the whole country, although 1297 says "from the whole country, fly to the person's city". Steps: a returning person with location allowed, whose position and covered area arrive before Leaflet. Today that is rare, because the covered area is the larger download (about 96 KB compressed against 43). It becomes likelier once stage 1 fetches more in parallel. In the same way an alert tapped to open ICEPik doesn't bring its pin into view if the sightings arrive before Leaflet, and a spot chosen that early never gets `aria-describedby`.
- Fix: a yes or no, `mapReady = bounds !== null` (`bounds` is set by `reportView()` at `sightings-map.tsx:626`, after the map exists), in the conditions and the dependencies of the effects at 1127, 1274, 1304 and 1467. Not `bounds` itself, which changes with every move.
- Checks: none looks for the missing flight. Add one to `setup-flows.mjs` that delays the Leaflet file.
- Done in stage 1: `mapReady` in the four effects, as described. The new check in `setup-flows.mjs` (`loading`) holds Leaflet back until the position is known: before the fix the map stayed on the whole country, now it flies to the person. With 3.5 the map starts together with the screen, so the four effects need no `mapReady` any more and it was taken out again; the check stays.

### 2.5 A failed reload makes the app forget which reports and votes are yours
- Group: C. Stage: 2. Risk: low. Effort: small. Recommend: yes.
- Where: `lib/use-my-activity.ts:24-34` (`reload`)
- Problem: `error` is never looked at, and `new Set(posts.data?.map(...))` is an empty set when `data` is null. Steps: post a sighting, lose the connection, switch away and back (`visibilitychange` reloads). Once supabase-js has given up (it repeats a failed read up to three times), your own card shows Confirm and Dispute instead of Delete, "Your post" and your vote marks are gone, and Settings shows "–" for your totals, until a later reload works.
- Fix: when a query failed, keep that part from before (for the same `userId`).
- Checks: none.
- Done in stage 2: what couldn't be read in a reload of the person's own rows (posts, votes, totals) stays as it was. Checks: `setup-flows.mjs` (`late`), with the connection cut and the page coming back; both failed on the code before.

### 2.6 A slow reload can undo a vote or a post, and one account's answer can replace another's
- Group: C. Stage: 2. Risk: low. Effort: small. Recommend: yes, together with 2.5.
- Where: `lib/use-my-activity.ts:22-35` (`reload`), `53-59` (`update`)
- Problem: `lib/use-live-sightings.ts:26-28` replays changes made during a reload "so a slow reload can't undo them"; this hook does not. Its three queries are used only when the slowest has answered (`Promise.all`). Steps: come back to the tab (a reload starts, and one of its queries is slow or repeated) and vote meanwhile; the answer from before the vote arrives after it and "your vote" disappears from the card until the next reload. The vote itself is saved. `update` also drops a post or vote made before the first load (`current && current.userId === userId ? … : current`). After logging in to another account, a late answer for the old one overwrites the new rows; line 83 then hides them, so the new account shows nothing of its own until the next reload.
- Fix: replay the changes made during a reload, as the other hook does, start from an empty set when nothing has loaded yet, and ignore an answer whose `userId` is no longer the current one. This sends nothing extra.
- Checks: none.
- Done in stage 2: votes and posts made while the person's own rows are being loaded are put on top of the answer, also before the first load. An answer for the account before this one is ignored. Checks: `setup-flows.mjs` (`late`), three of them failed on the code before.

### 2.7 An older sightings reload that answers late overwrites a newer one
- Group: C. Stage: 2. Risk: low. Effort: small. Recommend: yes.
- Where: `lib/use-live-sightings.ts:86-102` (`reload`)
- Problem: only the health flags are guarded (`if (attempt === reloads.current)`); `setById(pins)` and `setLastSync(synced)` run for every answer. Two reloads at once are normal: at the start (`load()` at 151 and again at 142 on SUBSCRIBED), and when "online" and "visible" come together. If the first answers last, pins posted between the two disappear from the map until the next event or reload, and "updated 12:05" is too recent. Realtime events during both are replayed, so this needs a missed event, which is exactly the case reloads are for.
- Fix: remember the number of the last reload applied and ignore an answer that is older. An older answer is still used when the newer one failed.
- Checks: none.
- Done in stage 2: the app remembers which reload's answer is on the map and ignores an older one that comes last. An older one still counts when the newer one failed. Checks: `setup-flows.mjs` (`late`); the first failed on the code before.

### 2.8 A late answer to a vote or a delete closes whichever card is open, and focus is lost
- Group: C. Stage: 2. Risk: low. Effort: small. Recommend: yes.
- Where: map:1785-1796 (`gone`, `deleted`); called after unmount from `app/_components/sighting-card.tsx:324-326` and `457-464`
- Problem: both call `setSelectedId(null)` without looking at which card is open. Steps: open your own report, Delete, confirm, and tap another pin before the server answers: the other card closes. Without tapping anything else: after Delete the card goes with focus inside it, and nothing moves focus, so a keyboard or screen reader user is back at the top of the page. `closeCard` (894) and `onSelectedGone` (1152) both take care of that; these two don't. If the live event of the deletion arrives before the server's answer, `onSelectedGone` first says "That sighting is no longer on the map." and then "Sighting deleted." follows.
- Fix: `setSelectedId((open) => (open === id ? null : open))`, and the same focus step as `onSelectedGone` (opener, then the map). For a delete, the opener was the deleted row or pin, so focus lands on the map.
- Checks: none; no script votes on or deletes a sighting.
- Done in stage 2: the answer to a delete or a vote only takes the sighting off the map. The card then closes in the one place that closes a card whose sighting is gone, so another open card stays, and the focus goes to what opened the card, or to the map. Checks: `setup-flows.mjs` (`late`), four of them failed on the code before. Left as it was: if the live event of the deletion comes before the server's answer, "That sighting is no longer on the map." still shows for a moment before "Sighting deleted.".

### 2.9 The card of a group vanishes when only one of its sightings is left
- Group: C. Stage: 2. Risk: low. Effort: small. Recommend: yes.
- Where: map:1164-1170, 2420 (`group.length > 1`), 988, 1002 (`selectedId || groupIds`)
- Problem: the card needs two sightings, but `groupIds` stays set. Steps: open a group of two (same spot), wait until one expires or is deleted. The card disappears without the notice that a single card gives ("A vanishing card is explained", `docs/accessibility-checklist.md:229`), focus falls to the page, and the next Back or Escape does nothing visible, because an invisible layer is still counted. Seen in a browser: when one of two expired, the card was gone, no message came and focus was on the page.
- Fix: keep the group's card while one sighting is left (`> 0` instead of `> 1` at 1169, 1170 and 2420; the text for one, `map.group.title.one`, exists: "1 sighting here"). When none is left, clear `groupIds` and do what `onSelectedGone` does, with its notice.
- Checks: none.
- Done in stage 2, as written. New checks: `setup-flows.mjs` (`cards`), which failed on the code before.

### 2.10 Closing a group's card loses the list position and the place focus came from
- Group: C. Stage: 2. Risk: low. Effort: small. Recommend: yes.
- Where: map:2122-2125 (`onSelectGroup`) against 1436-1451 (`selectSighting`)
- Problem: `selectSighting` stores `listScroll` and `cardOpener`; `onSelectGroup` only does `setSelectedId(null); setGroupIds(ids)`. Steps on a tablet: scroll the list down, tap a cluster whose pins share one spot, close the card: the list is back at the top (`globals.css:4661` hides the list while a card is open). `docs/accessibility-checklist.md:312` promises that "closing a card puts the list back where it was". With the keyboard, focus goes to the map, or to the opener of an earlier card, instead of the cluster. Seen in a browser: the focus half, at 768x1024 and 1024x768. The list half did not happen in Chrome at these sizes, because Chrome gives a hidden list its place back by itself, so check it in Safari first.
- Fix: move the lines that remember the opener and the list position into one function that both use. Focus on the cluster comes back only if its marker still exists, so that half needs 2.22 (or 3.2).
- Checks: none.
- Done in stage 2: both kinds of card remember the list and where focus was in one function. The group on the map is still there when its card closes, so focus goes back to it. New check: `setup-flows.mjs` (`cards`, 1024x768). The list half could not be made to fail in Chrome.

### 2.11 Cancel can fail to put the screen back
- Group: C. Stage: 2. Risk: low. Effort: small. Recommend: yes.
- How often: really rare in normal use. Approved before the owner's rule for rare problems, and asked again: leave it (24 December 2026).
- Where: map:1577-1580 (`reportAtSearchedPlace`)
- Problem: a check that was overtaken clears the snapshot of the one that overtook it: `if (spot === "stale") { reportSnapshot.current = null; return; }`. Steps, on a slow connection: choose a searched place, tap Submit a report (the spot is being checked), tap it again or press Escape (stops it), tap it once more before the first check has ended. The first check then ends as "stale" and wipes the new tap's snapshot. The form opens; Cancel leaves the map, the card and the search as they are, although 641-643 promises they go back.
- Fix: keep the snapshot this call was started with, and clear it only if `reportSnapshot.current` is still that one.
- Checks: none; no script covers Cancel putting the screen back.

### 2.12 "Show where I am" in the setup keeps waiting after the setup has moved on
- Group: C. Stage: 2. Risk: medium (location, setup and preview meet here). Effort: small. Recommend: yes.
- Where: map:788-813 (`showMyLocation`, `startPreview`), 771-776 (`finishSetup`), 1286-1290 (`onMyPosition`)
- Problem: `previewWanted` is cleared only by a refusal or by the position itself. Four cases, all with a position (or the covered area) that takes a few seconds:
  - Tap Show where I am, then close the setup. The position arrives and only `centeredOnMe.current = true` runs: the map stays on the whole country and will not fly to the city any more, which 1297 promises.
  - Tap it, then Next (the button stays usable while it waits, `setup-screen.tsx:613, 646`). The setup disappears in the middle of the next step to show the map.
  - Tap it, go on to Places and choose Home on the map. `setupShowing && !modal` (1290) is still true, so the map jumps to the person's position while they are choosing.
  - Close the setup while `startPreview` waits for `await loadServiceArea()`: nothing looks again after the wait, so the "Back to setup" banner shows with no setup to go back to.
- Fix: before the preview starts, and after the wait for the covered area, check that the setup's location step is on screen (`.modal-layer[data-kind="setup"]:not([hidden]) [data-setup-location]`; the code finds dialogs this way at 647 and 1049). If it isn't, drop the preview and go on to the city flight at 1296.
- Checks: `scripts/setup-flows.mjs:578-637` covers the preview when nothing interrupts it. Add the first case.
- Done in stage 2: when the position (or the outline of the covered places) comes after the person has left the setup's Location step, the setup no longer makes way for the map: the map flies to the person's city as on any first visit, or stays where it is while a place is being chosen. What is on screen is looked at after the waiting, not before it, and a place being named counts as busy too. Checks: `setup-flows.mjs`, part `position`: the four cases of the item. All four failed on the code before.

### 2.13 The first flight to the person's city can take a just-opened card's pin away
- Group: C. Stage: 2. Risk: low. Effort: small. Recommend: yes, low priority.
- Where: map:1278-1303 (`onMyPosition`)
- Problem: `const busy = selectedId || groupIds || searchResult || picking || mapApi.current.moved()` is read after `await loadServiceArea()`, but all except `moved()` still hold the values from before that wait. Steps: on a slow connection, tap a pin while the covered area (about 96 KB) is still loading. The card opens, then the map flies to the person's city, away from the pin. It happens only if the pin needed no move to stay clear of the card; otherwise `moved()` is already true.
- Fix: read these from `latestScreen` (add `selectedId` and `groupIds` to it). Also return before the wait when none of the three branches applies, so that later position fixes do nothing here.
- Checks: none.
- Done in stage 2, with 10.1 and 2.12: what is on screen is looked at after the waiting, not before it. New check: `setup-flows.mjs` (`position`), with a group's card opened while the outline of the covered places was held back; it failed on the code before.

### 2.14 After dismissing the location question, the locate button never asks again
- Group: C. Stage: 2. Risk: low. Effort: small. Recommend: yes.
- Where: map:1370 (`if (me.status === "denied") return showNotice(msg("error.locationDenied"))`); `lib/use-my-position.ts:43-48, 73-74`
- Problem: Chrome reports closing the question without an answer as PERMISSION_DENIED, while the permission itself stays "ask". `useMyPosition` then sets "denied", and the button only shows "allow location for this site in your browser's settings", where nothing is blocked. The setup's button (788-793) does ask again, and the hook's comments (123-124, 132) say this button may. It works again after a reload. Steps: Chrome, tap the locate button, close the question with its X, tap the button again.
- In the same hook: where the browser has no `navigator.geolocation`, the second tap says nothing, because the status is already "unavailable" and the effect at 1357 does not run again. Rare.
- Fix: before giving that notice, ask `locationPermission()` in the hook; if it says "prompt", call `me.locate()`. Simply deleting line 1370 also works, but shows the "why we ask" line for a moment to people who did block it.
- Checks: `setup-flows.mjs` covers location in the setup only.
- Done in stage 2, as written. The second point (no `navigator.geolocation`) went with 10.1. New check: `setup-flows.mjs` (`position`).

### 2.15 A message can close while someone is reading or using it
- Group: C. Stage: 2. Risk: low. Effort: small. Recommend: yes.
- Where: map:470-492 (`startNoticeTimer`, `showNotice`), 575-576, 2004-2005, 2021-2025
- Problem: `docs/accessibility-checklist.md:264` says that "Pointing at it, or focus in it, stops the time while it lasts". Three gaps: a different message that replaces one under the pointer keeps the same element, so no new `pointerenter` comes and its 20 seconds start at once; the pointer leaving starts the time although focus is still on its close button; and when the time is up with focus inside, focus falls to the page (`dismissNotice` puts it back, the timer does not).
- Fix: keep one ref for "pointer over" and one for "focus in", and let `startNoticeTimer` do nothing while either is set. That also removes the third gap.
- Checks: none for the timing.
- Done in stage 2, as written. New checks: `setup-flows.mjs` (`messages`), with the 20 seconds shortened in the check; two of them failed on the code before.

### 2.16 "Connection lost" stays on screen after the connection is back
- Group: B (a message closes earlier than today). Stage: 2. Risk: low. Effort: small. Recommend: yes, because it is a wrong statement in a safety app.
- Where: map:502-509
- Problem: when `live` turns true again only `lostSaid.current = false` runs. The message "Connection lost. New sightings won't show until you're back online." stays for the rest of its 20 seconds, and with "Keep messages until I close them" until it is closed, while the list beside it is live again.
- Fix: when `live` turns true and this is still the message showing, close it. `noticeKind` already exists for "which message is it"; add a second value.
- Checks: none; no script takes the map offline.
- Done in stage 2, as written; only this message closes, not another one that came meanwhile. New checks: `setup-flows.mjs` (`messages`).

### 2.17 Late search results replace the Reports list on phones
- Group: C. Stage: 2. Risk: low. Effort: small. Recommend: yes.
- Where: map:1390 (`openReports` calls `closeResults()`, not `stopSearch()`); `app/globals.css:3801-3805`
- Problem: comment 1384-1386 says the Reports tab "always opens the list". Steps on a phone: search something on a slow connection, press Enter, tap Reports. The list shows, then the results arrive and `.app[data-panel="open"] .panel:has(.search-results) .panel-cards { display: none }` takes the list away (seen in a browser). `startReport` has the same gap on tablets and desktop, where the search box stays on the map: results that arrive while a spot is being chosen open over it. "Search: late results" is listed as not rechecked in the checklist (715); this part of it is still true.
- Fix: call `stopSearch()` as well, in both places.
- Checks: none for a search that is still waiting.
- Done in stage 2, as written. New checks: `setup-flows.mjs` (`map`) on a phone, a tablet and a computer; all three failed on the code before.

### 2.18 One failed request hides photos for the whole visit, and it is sent when nobody needs it
- Group: B (changes when a request is sent, and removes a server action). Stage: 2. Risk: low. Effort: small. Recommend: yes.
- Where: map:303-315; `app/_components/photo-picker.tsx:32, 113` (`if (access.kind === "unknown") return null`); `app/actions/photos.ts:49` (`photosAvailable`)
- Problem: `photosAvailable(demo)` is a server action called each time the map opens, and its failure is dropped: `.catch(() => {})`. `photoServer` then stays null, and the report form shows neither the photo button nor a reason. Steps: open ICEPik on a poor connection so that this one request fails, report ten minutes later on a good one. The answer depends only on whether the server has its key, so it is the same for everyone. Next.js also sends server actions one after the other, so a vote or a post pressed at the start waits behind it.
- Fix: the page is rendered per request anyway: let `app/page.tsx` and `app/demo/page.tsx` work it out and pass it down as a boolean, and delete the action, the state and the effect. The alternative that touches less is to ask when the report form opens, and again after a failure.
- Gain: one request less at the start of every visit.
- Checks: `scripts/photo-flows.mjs` covers the form with and without photos.
- Done in stage 2, the first way: `lib/photo-server.ts` works it out when the page is made, and the server action is gone. A visit starts with one request less. New check: `photo-flows.mjs` (`anonymous`), which failed on the code before.

### 2.19 Every failed action is explained as "Too many tries"
- Group: B (another message for some cases). Stage: 3. Risk: low. Effort: small. Recommend: yes.
- Where: `lib/run-action.ts:9-11`
- Problem: `catch { return { ok: false, code: navigator.onLine ? "rateLimited" : "offline" } }`. The comment says this is a guess ("most often Vercel's firewall rate limit"). It also catches an error thrown inside the action, a failed request while `navigator.onLine` still says true, and a tab that was open during a new deployment, whose actions no longer exist on the server: there, "Too many tries. Wait a minute." is wrong however long the person waits.
- Fix: two cases can be told apart. An action the server doesn't know: Next.js 16.2.4 exports `unstable_isUnrecognizedActionError` from `next/navigation`. It needs a new text ("Reload the page and try again"; `error.sessionExpired` has that advice but the wrong reason), in `messages/` and its notes: that is why it is stage 3. An error thrown inside the action arrives with a `digest`: return `generic`, whose text exists. Everything else keeps today's message.
- Checks: none.

### 2.20 Map buttons can stay reachable under a card that has grown
- Group: C. Stage: 2. Risk: low. Effort: small. Recommend: yes, but it is minor.
- Where: map:1322-1346 (`controlsCovered`) against 1313-1320
- Problem: whether the card covers the map buttons is measured when a card opens and when the window changes size. The card grows after that ("the vote buttons arrive once the person's position is known", 1310-1312), and only the pin is moved then. On a phone held sideways or a very short one, the buttons can then lie under the card and still take keyboard focus.
- Fix: measure from the `ResizeObserver` that already watches the card at 1317. It runs only for a single card on phones and tablets, which is where this matters.
- Checks: `scripts/a11y-audit.mjs` checks covered buttons only in the states it opens, not a card that grows afterwards.
- Not done in stage 2, because it can't happen. Tried in a browser at 21 window sizes from 320x200 to 1024x768, also with the card made much taller after it had opened: on phones held upright the card lies over the buttons from the start, and held sideways and on tablets it stands beside them.

### 2.45 The app announces your own report as a new sighting near you
- Group: C. Stage: 2. Risk: low. Effort: small. Recommend: yes.
- Where: map:557-570 (`newSightingRef`, `posts.has(sighting.id)`), 1771-1777 (`posted`); `app/_components/report-form.tsx:331-364` (`submit`)
- Problem: comment 560 says the notice waits 1.5 seconds "so a pin this person just posted counts as theirs". But the pin counts as theirs only in `posted` (`activity.addPost`), and the form calls that after the last photo has been sent. Steps, on the real map with location on: post a report with a photo within a mile of where you are, on an ordinary phone connection. The live event of your own pin arrives while the photo is still being sent, and 1.5 seconds later the message "New sighting near you: Vehicle, 0.1 mi away." shows over the form. In the same moments the form's list "Already reported nearby? Confirm an existing sighting instead of posting it again." shows your own report without "Your post" (`report-form.tsx:230-235, 431`). Someone can take this for a second person seeing the same thing. `nearMeInApp` is on by default. Without a photo it needs a server answer that comes more than 1.5 seconds after the live event.
- Fix: tell MapApp the new id as soon as `postSighting` has answered, before the photos (one more callback of `ReportForm`, to `activity.addPost`). `posted` can then stay as it is, because adding an id twice does nothing.
- Checks: none. `alerts-flows.mjs`, part "realtime", plays live events and covers only other people's pins; `photo-flows.mjs` posts with photos but plays no live event.
- Done in stage 2: the form tells the map screen the new report's id before the first photo is sent, and while it is sending, its own list shows the sightings from the moment "Post sighting" was pressed. Checks: `photo-flows.mjs` (`live`), which failed on the code before: the notice said "New sighting near you" about the person's own report.

### 2.46 The answer to a vote can put back older counts
- Group: C. Stage: 2. Risk: low. Effort: small. Recommend: no, unless 2.5 to 2.7 make it easy: it is rare and the next event or reload corrects it.
- Where: map:1779-1783 (`voted`) and 1771-1772 (`posted`), both `upsert(sighting)`; `lib/use-live-sightings.ts:53-56`
- Problem: `upsert` takes whatever arrives last. Steps: you vote; a second person votes right after; their live event reaches your phone before the server's answer to your vote. That answer holds the row as it was before the second vote, so the card and the pin go back to the older counts, and to the older status if the second vote changed it, until the next event or reload. The row has no "changed at" column to compare.
- Fix: in `voted`, keep the row that is there if a live event for this id arrived after the vote was sent.
- Checks: none.

### 2.47 All sightings are read in one request without an order or a limit
- Group: B (changes what is requested). Stage: 3. Risk: low. Effort: small. Recommend: the owner looks at one setting first.
- Where: `lib/use-live-sightings.ts:84` (`supabase.from("sightings").select("*")`)
- Problem: a hosted Supabase project answers with at most 1,000 rows by default (Settings, API, "Max rows"). Nothing in the repository says what this project uses. With more active sightings than that, the rest is missing from the map without any message, and which ones are missing is left to the database. Unproven: it needs over 1,000 sightings that are active at once.
- Fix: check the setting. If it is 1,000, ask for the newest first (`.order("created_at", { ascending: false })`), so that at least the oldest are the ones left out, or read further pages.
- Checks: none; `MOCK_COUNT` of `scripts/mock-supabase.mjs` can make many pins, but the stand-in has no such limit.

### 2.48 A dialog whose file is gone after a new version went live can't open until the page is loaded again
- Group: C. Stage: 1. Risk: low. Effort: small. Recommend: no. A side effect of 2.27: before it, the dialogs came with the first download. Found on 24 December 2026.
- How often: really rare. All three files are asked for right after the first pins, so a page that has been open for a few seconds has them, and later new versions don't matter to it (tried). It takes a new version in exactly those seconds, or a download that failed and then a new version while the page stays open. Whether the host still answers for the files of the version before can't be seen from the repository; if it does, it can't happen at all.
- Where: `whenHere` in `app/_components/map-app.tsx`, and `lib/later.ts`.
- Problem: the next press asks for the same file again, which the new version no longer has. Tried in a browser with Know Your Rights, with the file answering 404: four presses, four times the message, and after loading the page again it opens. The three dialogs share this code.
- Fix, if wanted: when the second try fails too, offer to load the page again, as the screen without the map's code does ("Try again", 1.1). It needs a text, or the page loads again by itself, which would lose what is open.
- Checks: none.
- The Supabase client's code can be gone in the same way. Then there is no account and nothing live for that visit, and since 2.54 the list says so.

### 2.49 "Submit a report" pressed before the account could be read gives no sign, then starts by itself
- Group: C. Stage: 1. Risk: low. Effort: small. Recommend: yes. Caused by 2.26, found by the review of stage 1, 24 December 2026.
- How often: on a slow phone it needs a press in the moment between the first pins and the Supabase client's arrival. During an outage of the sign-in service everyone whose session has to be renewed meets it, for as long as the outage lasts.
- Where: `app/_components/map-app.tsx` (`startReport`).
- Problem: the press was only remembered. Nothing said "wait" (25 seconds of silence during an outage), and the report started whenever the account had been read, also when the person had gone on to something else: typing in the search box, focus jumped to the map.
- Fix: the press waits for a second at most, and only while the person does nothing else. After that second the existing message says so ("Your account is still being set up. Try again in a moment."), as it did before 2.26.
- Checks: `setup-flows.mjs` (`waiting`): starts once the account could be read, says so after a second, doesn't start by itself later, starts at the next press, and doesn't start for a person who types a search instead.
- Done in stage 1: as described. On the build before the fix the message didn't come and the report started by itself; with it all five pass.

### 2.50 A dialog pressed in the first moments opens over what the person went on to do
- Group: C. Stage: 1. Risk: low. Effort: small. Recommend: yes. Caused by 2.27, found by the review of stage 1, 24 December 2026.
- How often: rare. It needs a slow connection with an empty cache, a press on Settings, Know Your Rights or "Submit a report" within a second or two after the first pins, and then another press or typing before that dialog's code is here.
- Where: `app/_components/map-app.tsx` (`whenHere`, `openModal`).
- Problem: only another dialog ended the wait. Settings opened also after Escape, or while the person typed in the search. A report started late put focus on the map and forgot what was typed. While Settings waited, focus was on nothing, because the profile menu it was chosen in had closed.
- Fix: one wait for all of them, for the account in 2.49 too. It ends with any click, any typing, Escape, Enter or Space. Until the dialog opens, focus stays on the button of the profile menu.
- Checks: `setup-flows.mjs` (`waiting`), with the code held back. Four of them fail on the build before the fix.
- Done in stage 1: as described. A second review found three ways of going on that the fix had missed: Back, Ctrl+K, and the second click of a double click, which ended the wait it belonged to. Fixed too, each with a check that failed before.
  A third review found the double press only half fixed: the menu closes at the first press, so the second one opened the sighting under it, or started a report on a tablet, and on iPhones, where every tap counts as the first, it still ended the wait. Now a press in the half second after the first does nothing while the dialog is on its way. The checks for it, at 1280x800 and 820x1180, fail on the build before.
- Left as it is: Back with nothing open leaves ICEPik, also while a dialog is on its way. Before 2.27 the dialog was already open then, and Back closed it.

### 2.51 On a very slow first visit the setup opens over what the person started
- Group: C. Stage: 1. Risk: low. Effort: small. Recommend: no. Found by the review of stage 1, 24 December 2026. A side effect of 2.27.
- How often: rare. At 1.6 Mbps the setup is there at once for anyone who takes 5 seconds for the terms. At 400 kbps the map can be used for some seconds before the setup comes.
- Where: `app/_components/map-app.tsx` (`setupShowing`).
- Problem: the setup covers an open card or closes the profile menu, and letters typed in that moment are lost.
- Fix, if wanted: don't open it over something the person started. It would then come at the next visit.

### 2.52 The tab's title says "ICEPik" while the setup is open
- Group: C. Stage: 2. Risk: low. Effort: small. Recommend: yes. Found by the review of stage 1, 24 December 2026. It was there before this work.
- How often: at every visit on 0b2af95 where the setup opens by itself, about one in six today.
- Where: `app/_components/map-app.tsx` (the title's effect), the page's own title.
- Problem: the title says "Set up · ICEPik" at first. When the first answer from a server action arrives, Next.js puts the page's own title back.
- Fix: set it again when that happens.
- Checks: `setup-flows.mjs`: the title a few seconds after the setup opened.
- Done in stage 2. The title is now a `<title>` in the two pages instead of a line in their metadata: React wrote the metadata's title once more after everything else, on a slow phone after the setup had opened. So nothing writes over the open dialog's title any more, and nothing has to watch for it and put it back, as the item had suggested. Checks: `setup-flows.mjs`, part `first` (3 new checks). "On a slow phone the tab's title still names the setup a while after it opened" failed on the code before in all three of its page loads.

### 2.53 Two ways to lose a press in the first moments
- Group: C. Stage: 1. Risk: low. Effort: small. Recommend: no. Found by the second review of stage 1, 24 December 2026. A side effect of 2.50.
- How often: really rare. Both need a slow connection with an empty cache and the first second or two after the pins.
- Where: `app/_components/map-app.tsx` (`startWaiting`, `openModal`).
- Problem: (1) Enter held down for half a second on an entry of the profile menu opens and closes the menu, and the dialog doesn't open. (2) "Submit a report", then the X of a notice before the account could be read: the report doesn't start. The next press works in both. Pressing Enter or the space bar twice quickly on an entry of the profile menu does the same as (1).
- Fix, if wanted: ignore repeated keys while waiting, and clicks inside a notice.

### 2.54 After a short loss of connection at the start, live updates come back late while the list looks live
- Group: C. Stage: 1. Risk: low. Effort: small. Recommend: yes. Caused by 2.26, found by the review of stage 1, 24 December 2026.
- How often: rare. The connection has to go in the seconds between the map's code and the Supabase client's, and the client's must not be in the browser's cache.
- Where: `lib/supabase/client-code.ts` (`useClient`), `lib/use-live-sightings.ts`.
- Problem: a client whose code failed was asked for again after 2 seconds, then 4, 8 and so on up to a minute, also when the connection was back long before. The sightings came back at once, so the list looked live, but no new sighting arrived by itself, and there was no account. If the file was gone for good (2.48), that lasted for the whole visit.
- Fix: ask again as soon as the browser says that the connection is back. Once the download has failed, and until the code is here, the list says "Not live", as with any other lost connection. (When the code is only late, nothing is said, as on a network that blocks live updates.)
- Checks: `setup-flows.mjs` (`waiting`), three new ones. Two fail on the build before the fix, and two on a build with only the second half of it.
- Done in stage 1: as described.

### 2.55 The profile menu calls a saved account "Anonymous account" until the client's code is here
- Group: C. Stage: 3 (it may need a text). Risk: low. Effort: small. Recommend: yes. Found by the review of stage 1, 24 December 2026. The code is older, but since 2.26 the moment lasts longer.
- How often: rare. It needs an empty cache or a new version, a slow connection, and the menu opened in the first second or two.
- Where: `app/_components/profile-menu.tsx`.
- Problem: "not read yet" shows as "Anonymous account, Still being set up". It corrects itself, but for a moment it looks as if the account were gone.
- Fix: say nothing, or something neutral, until the account has been read.
- The owner, 24 December 2026: first try it without new words, by showing nothing until the account is known. Ask only if that doesn't work.

### 2.56 If the first sightings fail while the client's code stalls, the list goes on saying "Loading"
- Group: C. Stage: 1. Risk: low. Effort: small. Recommend: no. Found by the review of stage 1, 24 December 2026. A side effect of 2.26.
- How often: really rare: two things have to go wrong at once, and the second has to stall, not fail.
- Where: `lib/use-live-sightings.ts` (`first`).
- Problem: the second try waits for the client's code without a limit. "Try again" shows only once that has come.
- Fix, if wanted: wait a few seconds at most.

### 2.57 A double press on a button that opens something undoes itself
- Group: B (a press is ignored for a moment, as in 4.26, 4.37 and 4.38). Stage: 2, if approved. Risk: low. Effort: small. Recommend: yes; the owner's choice. Found by the third review of stage 1, 24 December 2026. It was there before this work.
- How often: at every double press on these buttons, also on a fast connection. Nobody needs to double-press them, but some people do it everywhere.
- Where: `app/_components/map-app.tsx` (`beginReport`, the banner's "Cancel", the space around a dialog).
- Problem: the second press lands on what has just opened. Tried in a browser with 120 ms between the presses, the same on 0b2af95 and today:
  - "Submit a report" on a phone or tablet: the second tap lands on "Cancel", and the report is gone. On a computer it counts as the place of the sighting, or says that pins can't go there.
  - "General" or Know Your Rights on a tablet or computer: the second press lands beside the dialog and closes it.
  - "General" on a phone: the second tap lands on "Same as this device", so someone who chose Dark has the light theme again.
- Fix: ignore a press on these for half a second after they opened (`pressedSoonAfter` in `lib/double-press.ts`), as the photo does since 4.37 and 4.44. Nothing on screen changes. A wanted press that quick would be ignored too.
- Checks: none yet.
- The owner, 24 December 2026: yes, in stage 2, with the helper of 4.37 (`pressedSoonAfter`). Only presses right after something opened are ignored; Escape, Back and typing work at once. A check for each of the three cases, and one that a normal press after the half second still works.
- Done in stage 2 as you said, for everything that opens a dialog or starts a report from the map screen (`useSecondPress` in `lib/double-press.ts`). Enter and Space count as typing and are never held back. New checks: `setup-flows.mjs` (`twice`), 20 of them: the three cases, on a phone, a tablet and a computer; Escape, Back and Enter right after; and a normal press after the half second. The checks that press something just after opening it now wait for it (`scripts/lib/opened.mjs`). Buttons that switch something on and off (the profile menu's, and Reports on a computer) still count every press, as before.
- More cases, found by the stage's review and fixed too: what a press brings back wasn't covered. After "Move pin", a double press on "Use this spot" posted the report on a computer, and one on "Back to the form" threw it away without asking. "Set on map" pressed twice saved Home where the second press landed. After a double tap on the map for Home, the setup came back and the second tap pressed one of its buttons. All were there before stage 2. Now the half second holds for every dialog, naming form and banner for choosing a spot that comes on screen, also when it comes back. What is still open is 2.61. New checks: `setup-flows.mjs` (`twice`), 6 more; 5 of them failed before.

### 2.58 Presses and moves on the map while a dialog is on its way
- Group: C. Stage: 2, with 2.57. Risk: low. Effort: small. Recommend: yes, then. Found by the fourth review of stage 1, 25 December 2026. Side effects of 2.27 and 2.50. Tried by me too.
- How often: really rare. All three need the moment of 2.50: a slow connection with an empty cache, in the first second or two after the first pins.
- Where: `app/_components/map-app.tsx` (`startWaiting`, `roam`).
- Problem: (1) a double tap on an entry of the profile menu, on a phone or tablet: the second tap does nothing now, but the browser also reports a double click, and the map zooms in one level. That counts as "the person moved the map", so it doesn't fly to their city when their position comes. (2) Moving the map with a finger doesn't end the wait, so the dialog opens while the finger is still down. (3) On a phone that is busy for more than a second, a press on something else that was made in that time counts as the rest of a double press and is lost. It was only made to happen by blocking the page.
- Fix: stop the double click in the same place; end the wait when the map is moved; count from when the first press was made, not from when it was handled. The first and the third were tried by the reviewer, in a copy: the checks of `waiting` still pass.
- Checks: add one at 390x844 that the zoom stays the same.
- Done in stage 2, all three points. New checks: `setup-flows.mjs` (`waiting`, 390x844, and one with a page kept busy); all three failed on the code before.

### 2.59 After a message was closed while the browser asks for the location, the next one stays
- Group: C. Stage: 2. Risk: low. Effort: small. Recommend: yes, it is one line. Found by the stage's review, 25 December 2026, and tried by me too. Caused by 2.15.
- How often: really rare. A message is on screen, the person presses "Show where I am", closes the message while the browser's question is open, and then refuses.
- Problem: the message about the refusal doesn't go after its 20 seconds. It goes when it is closed.
- Done in stage 2. New check: `setup-flows.mjs` (`messages`), which failed on the code before.

### 2.60 The search's star, pressed while a report's spot is being chosen, drops the report
- Group: C. Stage: 2. Risk: low. Effort: small. Recommend: no. Found by the stage's review, 25 December 2026. It was there before this work.
- How often: really rare. It takes a search and the star in the middle of placing a report.
- Problem: the report ends without a word, and its "New sighting" pin stays on the map until the next report is begun. Nothing is posted. With a filled-in form behind, the form comes back on top of the naming form, with everything in it.
- If it should be fixed: `nameSearched` in `app/_components/place-choice.tsx` does first what `pickPlace` does, as 6.19 did for "Set on map".

### 2.61 On a phone or tablet, a double press on "Cancel" above the map starts a new report
- Group: B (a press is ignored for a moment, as in 2.57). Stage: 3. Risk: low. Effort: small. Recommend: yes. Found by the stage's review, 26 December 2026. It was there before this work.
- How often: at every double press on these buttons, on a phone or tablet. Nothing is posted, and "Cancel" pressed once works.
- Where: `app/_components/map-app.tsx` (`onTop`).
- Problem: 2.57 covers what comes on screen over the map, not the map that is there again when something closes. Tried in a browser with 130 ms between the presses, the same before stage 2:
  - "Cancel" of the banner for choosing a spot, at 390x844 and 820x1180: the second press lands on "Submit a report", which is back in that place, and the banner is there again.
  - "Cancel" or "Save" of the form for naming a place, at 820x1180: the form of a report for that place opens.
  - Really rare: "Show me on the map again" in the setup, on a phone: the second press lands on Know Your Rights at the bottom.
  - At 1280x800 none of this happens.
- Fix: when something closes, ignore a second press in the same place as the first for half a second. Only in the same place, because people know the map already and may press something else on it at once. The setup's look at the map counts as something that opens.
- Checks: add the cases to `setup-flows.mjs` (`twice`), and one that a quick press somewhere else still works.
- The owner, 26 December 2026: yes, in stage 3.

## Speed (area 2)

### 2.21 New Intl formatters are made for every row and pin, at every render
- Group: A. Stage: 2. Risk: low. Effort: small. Recommend: yes, first of the speed items here. The same finding as 1.21: one fix.
- Where: `lib/i18n/format.ts:21` (`new Intl.NumberFormat`), `:92` (`new Intl.ListFormat`); `lib/i18n/core.ts:78` (`new Intl.PluralRules`), `:85` (`new Intl.NumberFormat`). Used for each row by `sightingSummary` and `timeAgo` (`lib/sightings.ts:45-74`), and for each cluster by `clusterTitle` (`map-pins.ts:145`)
- Problem: a row with an agent and a vehicle count makes seven formatters: one list, three plural rules, three numbers. All rows render at every change of state (2.24).
- Fix: keep each formatter in a `Map`, by locale and options. Neither file belongs to the translators. Leave `formatTime` (`format.ts:13`) as it is: no row uses it, and a kept time formatter would go on using the time zone from when it was made.
- Gain: in Node on this machine, 200 rows took 41 to 95 ms with new formatters (several runs by two agents) and 0.8 to 3.7 ms with kept ones. On the slowed phone this may be the largest part of a key press in search, and of starting and ending a map drag with 200 pins. Measure `key` and `move` before and after.
- Checks: `measure-speed.mjs` (`taps`); `capture-layout.mjs --compare` for the texts.
- Done in stage 2, together with 1.21.

### 2.22 The 15-second clock redraws every pin, and takes keyboard focus off them
- Group: C (known and open: P3 in `docs/accessibility-checklist.md:699`) and speed. Stage: 2. Risk: low. Effort: small. Recommend: yes. The same subject as 3.2, which fixes the map's half.
- Where: `lib/use-live-sightings.ts:169`, `184-190`; effect at `sightings-map.tsx:747-818`
- Problem: `useMemo(..., [byId, now])` makes a new array at each tick although the pins are the same. The map's effect depends on `sightings` and starts with `layer.clearLayers()`. Steps: Tab to a pin and wait up to 15 seconds: focus is gone. The checklist says this needs `sightings-map.tsx`; the clock's part can be fixed in the hook alone.
- Fix: let the tick remove expired pins from `byId` (returning the same `Map` when none expired), leave out expired ones in `upsert` and in the answer of `reload` too, and sort with `[byId]` only. `now` keeps ticking for "5 min ago"; no pin's text depends on it.
- Gain: no more redraw of up to 200 pins four times a minute. Focus still goes when a pin really changes, is selected, or the zoom changes: that part is 3.2.
- Checks: none. Add one to `a11y-audit.mjs` or `setup-flows.mjs`: focus a pin, move the clock on, focus is still there.
- Done in stage 2, as written: the clock's tick only draws something again when a sighting has expired. New check: `setup-flows.mjs` (`pins`), a focused pin keeps the focus through the tick; it failed on the code before.

### 2.23 A reload redraws every pin and row even when nothing changed
- Group: A. Stage: 2. Risk: low. Effort: small. Recommend: yes, with 2.22. If 3.2 keeps the markers of unchanged pins, this one only still helps the rows.
- Where: `lib/use-live-sightings.ts:96-98`
- Problem: `new Map(data.map(...))` always holds new objects. The start loads twice on purpose (151, 142), so all pins are drawn twice in the first seconds, and again at each return to the tab.
- Fix: for each row, keep the object from before when its fields are equal, and keep the old `Map` when nothing differs.
- Gain: one full pin redraw less at the start, in the busiest moment of the returning visit. Not measured.
- Checks: `measure-speed.mjs` (returning visit).
- Done in stage 2, as written: a row that came back the same keeps its object, and the list stays the same when nothing differs. New check: `setup-flows.mjs` (`pins`), a focused pin keeps the focus through a reload; it failed on the code before.

### 2.24 Every key press, map drag and position fix renders the whole screen with all rows
- Group: A. Stage: 2. Risk: medium. Effort: medium. Recommend: yes, after 2.21 and 2.22, and only as far as the numbers still need it.
- Where: map:280-2806; rows at 2304-2313 and 2436-2445; triggers at 2197 (`setQuery`), 868-874 (`setRoaming`), 858-864 (`setZoomShown`), 2135 (`setBounds`), `lib/use-my-position.ts:64` (`setPosition`), `lib/use-back-layers.ts:38, 46` (`setTick`)
- Problem: see the table "What re-renders" above. On phones the rows are rendered while the list is hidden by `.app[data-panel="closed"] .panel-cards { display: none }` (`globals.css:3663`).
- Fix, two steps that can be undone alone: (a) `nearby` in a `useMemo` on `[sightings, bounds]` and the list as a `memo` component with one stable callback that takes the id; (b) `roaming` and `zoomShown` inside small components for the report button and the zoom buttons, so that a drag doesn't touch the rest. The search text can stay where it is: Cancel, Back and the place buttons read it, and with (a) a key press no longer reaches the rows.
- Gain: key press, drag and opening Settings no longer cost time per sighting.
- Checks: `measure-speed.mjs` (`key`, `move`, `settings`); `setup-flows.mjs:943-978` for the zoom buttons and the shrinking report button.
- Done in stage 2. (a) The rows are a part of their own (`app/_components/sighting-rows.tsx`), drawn again only when what they show changes. Measured on a phone's screen with 200 sightings, slowed down 5.6 times, five runs each: the slowest answer to a key in the search was 80 ms (72 to 88) and is now 40 ms (40 to 56). (b) A drag and a tap on the map only draw the report button and the zoom buttons again (`app/_components/map-buttons.tsx`, `lib/flag.ts`). No proven difference in the slowest frame of a drag: 206 ms (189 to 320) before, 197 ms (129 to 265) after. It stays, because 2.38 moves the same lines out of the screen's file.

### 2.25 Typing a place's name redraws all saved places on the map at each letter
- Group: A. Stage: 2. Risk: low. Effort: small. Recommend: yes. The gain is small: there are only a few saved places.
- Where: map:1750-1769 (`mapPlaces`, dependency `naming`), 2469; effect at `sightings-map.tsx:648-665`
- Problem: `naming` holds the point and the name typed so far. The list for the map uses only the point (its label is `t("place.new")`), but a new `naming` object at each letter makes a new list, and the effect clears and draws every saved place again.
- Fix: depend on `naming?.lat` and `naming?.lng`.
- Checks: none for typing; `capture-layout.mjs` has the look of the naming form.
- Done in stage 2, as written. New check: `setup-flows.mjs` (`drawing`), which failed on the code before.

### 2.26 The first pins wait for the Supabase client, which they don't need
- Group: B as a request without the person's session, A if it must send exactly today's headers. Stage: 1. Risk: medium. Effort: medium. Recommend: yes, as B; decide together with area 1.
- Where: map:48, 287-289; `lib/use-live-sightings.ts:78-103, 151`; `lib/supabase/client.ts`
- Problem: the chain is: whole app chunk, mount, `createClient`, effect, `reload()`, inside supabase-js the saved session is read (and refreshed first if it is about to run out), then the request. For the first pins only the last step is needed: one GET of the sightings table. The database lets anyone read active sightings (policy "Anyone can read active sightings", `database/icepik_schema.sql:1407`). The client is about 60 KB compressed of the 165 KB app chunk.
- What can wait until the first pins show: the Realtime channel, the auth listener, the three queries for your own posts and votes, `photosAvailable` (2.18), alert upkeep, the covered area.
- Fix: send that first GET as a plain `fetch` with the public key as soon as consent is known, hand its answer to `useLiveSightings`, and load the client meanwhile. The reload after SUBSCRIBED closes the gap. Sent this way the request carries no account token, which is better for privacy, but it changes what is sent: hence B.
- Watch out: today `supabase === null` means "not connected to a database" (map:1091, 1489, 1931-1934, 1948, 2765, 2790). "Not loaded yet" must become something else, or people read "not connected" at the start. Needs 2.4 first.
- Gain: about 60 KB less to download and run before the first pin on a returning visit. The brief says that visit has about 460 KB before the first pin and needs about 300.
- Checks: `measure-speed.mjs` (returning visit); all four flow scripts for the session.
- Done in stage 1: `lib/first-sightings.ts` asks for the sightings with the project's public key alone, as soon as the shell runs for someone who agreed before, else at "I agree". `useLiveSightings` puts that answer on the map; if it failed, the client asks. The client's code (`lib/supabase/client-code.ts`, 68 KB compressed) comes after the map screen's, and is asked for again if its download fails. `connected` (the project is set up) replaces `supabase === null` where the app says "not connected"; "Submit a report" pressed before the account could be read goes on by itself once it has been (within a second: 2.49). Settings and the setup wait for the client as part of their own code. Measured with 1.1 to 3.4 and 2.27 against 0b2af95 (three runs each, the final numbers are under "The end of stage 1"): first pin 4.0 s instead of 4.6 with an empty cache and 3.0 instead of 4.4 with a full one; 1.2 s instead of 1.9 after "I agree" for someone who read the terms. New checks in `setup-flows.mjs` (`loading`).

### 2.27 All dialogs are part of the first download
- Group: A. Stage: 1. Risk: medium. Effort: medium. Recommend: yes, as the three separate steps below.
- Where: map:73-76, 80 (static imports); `app/_components/setup-screen.tsx:23` imports `settings-dialog.tsx` statically too
- Problem: none of these is needed for the map and the first pins. Compressed, cut from the built chunk: Settings with Save account, Log in, recovery and alerts about 12 KB; the report form with photos 9.5; the setup 4.5; Know Your Rights 4; together a little under 30 KB. The sighting card (3.5) and the profile menu (1.2) are small and wanted at the first tap: leave them.
- Fix: `import()` them once the first pins show, in three steps: (a) Settings and the setup together, (b) the report form with the photo code, (c) Know Your Rights. On a first visit the setup opens right after "I agree", so there (a) must already be loaded with the map's code while the terms are read. For (b), `photoAccessFor` (map:73, 2672) has to move out of `photo-picker.tsx`, or be called inside the form, or the photo code stays in the first download.
- Watch out: `onDialogChange` (1041-1084) moves focus into the dialog in the same commit, to things like `#settings-tab-…` or `[data-setup-pick=…]`. Open the dialog only when its code is there, never empty. If a dialog's code fails to load, say so and offer to reload the page: a second `import()` of a file that failed never asks for it again (see 2.3), so "try again at the next tap" can't work.
- Gain: a little under 30 KB less code to download and run before the first pin.
- Checks: `setup-flows.mjs`, `photo-flows.mjs`, `recovery-flows.mjs`, `alerts-flows.mjs`; `measure-speed.mjs` (`form`, `settings`) so that opening shows nothing new.
- Done in stage 1: the three downloads are `settingsCode` (Settings and the setup), `reportCode` (the report form with the photo code) and `rightsCode` in `app/_components/dialogs.tsx`; they are asked for right after the first pins, or while the terms are read. `whenHere` in `map-app.tsx` opens a dialog only once its code is there (at once in practice). `photoAccessFor` moved to `lib/photo-access.ts`. The map screen's code went from 175 to 126 KB compressed. If a dialog's code can't be downloaded, the existing message "Something went wrong" or "You're offline" says so and the next press asks again (possible since 10.1, so no reload is offered); if it is the setup's, the map goes on without it and it opens at the next visit. New checks in `setup-flows.mjs` (`loading`).

### 2.28 The layout is read from computed style at every render
- Group: A. Stage: 2. Risk: low. Effort: small. Recommend: only if a measurement shows a gain.
- Where: `lib/layout.ts:8-21`; `useLayout` in map-app (368), report-form (117), settings-dialog (129), setup-screen (125), rights-resources (282)
- Problem: `useSyncExternalStore` calls `readLayout` once at each render of each component that uses it, and `getComputedStyle(...).getPropertyValue(...)` makes the browser bring styles up to date at that moment.
- Fix: remember the value in the module and read it again only on `resize`. All media queries that set `--layout` (`globals.css:3246, 3564, 4539`) depend on the window's size only.
- Checks: `capture-layout.mjs --compare` at all sizes.
- Not done: no proven difference. Tried as described, on two builds of stage 2 (5 runs each, then 8 runs each, at a slowdown of 5.6). In milliseconds, before and with it, the second time: a key in the search 72 (48 to 88) and 56 (48 to 72), moving the map 230 (159 to 467) and 277 (154 to 416), the report form 152 (136 to 192) and 140 (120 to 176), a card 396 (360 to 448) and 376 (304 to 472), the profile menu 160 (128 to 168) and 140 (112 to 176), Settings 296 (272 to 328) and 292 (256 to 336). All ranges overlap.

## Simpler code (area 2)

### 2.29 Three effects that measure the same way
- Group: A. Stage: 2. Risk: low. Effort: small. Recommend: yes, after 2.20.
- Where: map:1093-1118 (`starterCovers`), 1243-1265 (`sheetCovers`), 1324-1346 (`controlsCovered`)
- Problem: each measures two boxes in the next frame, again on `resize`, and stores a yes or no. Only the comparison differs.
- Fix: one small hook in the same file that takes the measuring function, the elements to watch and the dependencies.
- Checks: `a11y-audit.mjs`, `setup-flows.mjs`.
- Done in stage 2, as written: `useMeasured`, now in `lib/use-measured.ts`.

### 2.30 State that repeats other state
- Group: A. Stage: 2. Risk: medium for (a), low for the rest. Effort: small each. Recommend: yes.
- Where and fix:
  - (a) map:338, 342: `selectedId` and `groupIds` are never both set. Two places set one and clear the other (1448-1449, 2123-2124), five clear both (1393-1394, 1406-1407, 1511-1512, 1588-1589, 1901-1902), and Cancel puts both back (657-658). One `card` value: `{ id }`, `{ ids }` or null. Do it with 2.41.
  - (b) map:431-435: `results`, `searchError` and `noResults` are the outcome of one search. Do it with 2.37. Keep one detail: when a new search starts (1808-1809), only the error and "no results" are cleared, and the old results stay on screen until the new ones arrive.
  - (c) map:376: `noticeKind` belongs inside the notice; every `showNotice` sets both.
  - (d) map:1377: `togglePanel` works out `panelOpen ?? !isPhone()` again; it is `panelShown` (1185).
- Checks: none beyond those named for the groups.
- Done in stage 2. (a) `useCard` keeps one value for the open card, (b) `useSearch` one for what a search came to, (c) `useNotices` keeps a notice and its kind together, (d) `togglePanel` uses `panelShown`.

### 2.31 Effects that aren't needed
- Group: A. Stage: 2. Risk: low. Effort: small. Recommend: yes.
- Where and fix:
  - map:1121-1123 (`inert`) and 1127-1132 (`aria-describedby`): both change attributes on the map's own element from outside. `.map` and `.leaflet-container` are the same `<div>` (`sightings-map.tsx:880`), so as props of `SightingsMap` React writes them. This also removes the gap in 2.4 for the second one.
  - map:293, 540-574: a new pin travels through `newSightingRef`, `alertsLatest` and two effects. `useLiveSightings` already keeps the latest callback itself, so a plain function passed to it is enough. A ref is still needed for the position, the settings and the person's own posts, because they are read 1.5 seconds later, and because they come from hooks that stand further down in the component.
- Checks: `alerts-flows.mjs`, part "realtime", for the second.
- Done in stage 2: the map gets both attributes as props, and a new pin goes to a plain function. New checks, which pass on the code before too: `setup-flows.mjs` (`map`), for the attributes; `alerts-flows.mjs` (`realtime`) covers the new pin.

### 2.32 Small leftovers and repeated lines
- Group: A. Stage: 2. Risk: low. Effort: small. Recommend: yes.
- Where:
  - map:1308-1309: this comment ("The re-center button was used before…") belongs to `onLocationStatus` at 1348, not to the effect it stands above.
  - map:798-800, 1282-1284, 1364-1366: the same "is this point covered, yes if unknown" three times. One function.
  - map:2713-2720 and 2769-2776: the moving background and its button twice.
  - map:457: `NOTICE_MS` is made inside the component; the other times are constants at the top (210-215).
  - map:2271: `clockTime(new Date(lastSync).toISOString())`, and the same in `photo-picker.tsx:126`: `formatTime` takes a number. With that, `clockTime` (`lib/sightings.ts:76-79`) is only another name for `formatTime`.
  - map:1266-1267: two blank lines.
- Checks: `tsc`, eslint.
- Done in stage 2. "Is this point covered" became one function already with 10.1. `clockTime` is gone: the cards, the photo picker and the list call `formatTime`.

### 2.33 Report rows are announced as toggle buttons that never switch off
- Group: B (changes what screen readers say). Stage: 3 (the look hangs on the same attribute in `globals.css`). Risk: low. Effort: small. Recommend: yes, low priority. Known and open: P4 in `docs/accessibility-checklist.md:700`; rechecked, still true.
- Where: map:2824 (`aria-pressed={pressed}`), 2442 (`pressed={false}`, always, in a group's card); `app/globals.css:798, 3443, 4972, 6033, 6167, 6171, 8054, 8058`; `app/morph.css:39`, whose `[aria-pressed="true"]` covers other buttons too
- Problem: "pressed" promises that a second press switches it off; pressing a selected row opens the same card again. In a group's card each row says "not pressed" and opens another card. The pins on the map do the same on purpose (`sightings-map.tsx:805-808`: "Like the report list, it tells screen readers which pin is selected").
- Fix: `aria-current="true"` on the selected row, nothing on the others, and the same change in the CSS selectors for rows. Decide the pins at the same time, so that list and map keep saying the same.
- Checks: `a11y-audit.mjs`, `glass-contrast.mjs`, `capture-layout.mjs --compare`. `scripts/lib/app-states.mjs:775` waits for `.report-row[aria-pressed="true"]` and must change with it.

## Splitting map-app.tsx (area 2)
Each is one item, in this order. All are Group A, Stage 2, and change nothing people see.

- Add no wrapper elements: the stylesheet and the scripts find these boxes by their place (`.map-shell > .detail-card`, `.map-shell:has(> .pick-banner)`, `.detail-card ~ .report-button`, `.pick-banner ~ .notice`, `.app > p.visually-hidden[role=status]`), so the new components have to return the same elements in the same order.
- Docs name `map-app.tsx` in 30 lines (28 in `docs/accessibility-checklist.md`, 2 in `PLAN.md`). These describe past work, so only correct those that say where something is today.
- Don't move `lib/errors.ts`: `scripts/i18n/check.mjs:269` reads it by path.

### 2.34 Move the functions that use no state
- Risk: low. Effort: small. Recommend: yes.
- Where: map:92-153 (search types, `isLargeArea`), 222-278 (`compactPadding`, `inBounds`), 1413-1433 (`mapPadding`)
- Problem and fix: about 140 lines that only read their arguments or the page. Two files: one for a searched place, one for the free part of the map.
- Checks: `capture-layout.mjs --compare`; `setup-flows.mjs`, part "preview".
- Done in stage 2: `app/_components/free-map.ts` (the part of the map that nothing floats over), `app/_components/searched-place.ts`, `lib/use-measured.ts` and `isPhone` in `lib/layout.ts`.

### 2.35 The message at the top: `useNotices` and `<NoticeBox>`
- Risk: low. Effort: medium. Recommend: yes, after 2.15 and 2.16.
- Where: map:374-377, 452-509, 575-627, 1970-1978, 2000-2040
- Problem and fix: about 200 lines that touch the rest only through `showNotice` and the location line. The box keeps timer, swipe and focus to itself. `keepNoticesRef` stays a ref (2.31). The copy for screen readers (2800-2802) stays where it is, outside the map and the dialogs.
- Checks: `alerts-flows.mjs` and `photo-flows.mjs` read the notices; `setup-flows.mjs`.
- Done in stage 2: `lib/use-notices.ts` and `app/_components/notice-box.tsx`; `focusFirst` is in `lib/focus.ts`.

### 2.36 The panel: `<NearbyList>`, "Your places", the rights card and the area card
- Risk: low. Effort: medium. Recommend: yes, as step (a) of 2.24.
- Where: map:1913-1944, 2263-2404, 2808-2839
- Checks: `measure-speed.mjs`; `capture-layout.mjs --compare`.
- Done in stage 2: `app/_components/panel-cards.tsx` and `app/_components/sighting-rows.tsx`.

### 2.37 Search: `useSearch` and `<SearchBox>`
- Risk: medium (Cancel saves and restores its state, 1497-1507 and 660-664; Back closes its results). Effort: medium. Recommend: yes, after 2.17.
- Where: map:430-440, 1029-1033, 1136-1144, 1798-1911, 2158-2261
- Checks: `capture-layout.mjs` ("reports-search"); no script covers Escape, late results or Cancel, so test those by hand or add them first.
- Done in stage 2, with 2.30 (b): `useSearch` and `SearchBox` in `app/_components/search-box.tsx`. New checks, written first and passed on the code before too: `setup-flows.mjs` (`search`), with Escape step by step, answers that come late, what closes the results, and what a cancelled report puts back.

### 2.38 The map's buttons and the report button
- Risk: low. Effort: small. Recommend: yes, as step (b) of 2.24.
- Where: map:857-875, 2559-2624
- Checks: `setup-flows.mjs:943-978`, part "phone" (zoom buttons and the shrinking report button).
- Done in stage 2, with 2.24: `app/_components/map-buttons.tsx`.

### 2.39 The notice for new sightings nearby
- Risk: low. Effort: small. Recommend: yes, with the second point of 2.31 and with 2.45.
- Where: map:538-574. It fits in `lib/alerts/`, next to `upkeep.ts`.
- Checks: `alerts-flows.mjs`, part "realtime".
- Done in stage 2: `lib/alerts/nearby.ts`.

### 2.40 Naming a place and choosing Home or Work
- Risk: medium (`picking` is shared with reports). Effort: medium. Recommend: yes.
- Where: map:319-320, 351, 1645-1769, 2450-2483
- Checks: `setup-flows.mjs`, part "places"; `capture-layout.mjs`.
- Done in stage 2: `usePlaceChoice` and `NamingForm` in `app/_components/place-choice.tsx`.

### 2.41 The cards: `useCard` and `<GroupCard>`
- Risk: medium (focus, list position and the grow animation have an order between them). Effort: medium. Recommend: yes, after 2.8 to 2.10 and with 2.30 (a).
- Where: map:338-342, 892-917, 1146-1181, 1268-1346, 1435-1457, 1771-1796, 2407-2448
- Checks: `alerts-flows.mjs`, part "tap"; nothing covers the group card, voting or deleting.
- Done in stage 2, with 2.30 (a): `useCard` and `GroupCard` in `app/_components/open-card.tsx`. `setup-flows.mjs` (`cards`) covers the card of a group since 2.8 to 2.10.

### 2.42 Reporting: `useReport`
- Risk: high (Cancel, moving the pin, searched places, and checks that overtake each other). Effort: large. Recommend: yes, but second to last, and only after 2.11 has a check of its own.
- Where: map:352-364, 629-682, 741-747, 877-890, 1488-1643, 2484-2535, 2637-2680
- Checks: `photo-flows.mjs`, `capture-layout.mjs` and `a11y-audit.mjs` open the form at a searched place (Rittenhouse Square). Nothing covers Cancel, moving the pin, or checks that overtake each other.
- Done in stage 2: `useReport`, `PickBanner` and `ReportDialog` in `app/_components/reporting.tsx`. New checks, written first and passed on the code before too: `setup-flows.mjs` (`spot`), 38 at 1280x800 and 390x844: a second tap that overtakes the first, a spot that can't be checked, moving the pin, going back to the form or to the searched place, another search meanwhile, and Cancel. The case of 2.11 is left as it was.

### 2.43 The setup's preview and centering on the person
- Risk: medium. Effort: medium. Recommend: yes, last, after 2.12 to 2.14.
- Where: map:323-336, 385-410, 762-855, 1278-1306, 1348-1374, 2536-2558
- Checks: `setup-flows.mjs:578-669`, parts "preview", "motion" and "outside".
- Done in stage 2: `useMyLocation` and `LocationBanner` in `app/_components/my-location.tsx`.

### 2.44 Dialogs, focus, Back and Escape
- Risk: high. Effort: medium. Recommend: no. After the moves above about 300 lines of this are left, they are what ties the groups together, and moving them would only pass every group's state to another file.
- Where: map:684-760, 939-1087

## Checked and fine, so nobody looks twice (area 2)

- Privacy and security of this area's files: nothing found. The history entries hold only a depth number, the page's title never names a place, the search text travels in the body of a POST and not in a URL, and the files log nothing.
- An account can't be replaced by a new one because of a bad connection: `account-starter.tsx` asks for the session first and creates an account only when there is none and no error.
- `lib/use-back-layers.ts`: the order of layers, a dialog that asks first and stays, reload on an own entry. Back while a report is being posted: the post goes on and its answer still arrives.
- StrictMode's second run, the first-visit location question and its cleanup in `lib/use-my-position.ts`.
- `lib/focus.ts` and `lib/errors.ts`: every export is used. `lib/supabase/client.ts`: nothing to change apart from 2.26.
- Changing language, theme or units while something is open: rows, pins, places and messages given as keys follow. Messages given as finished text keep their language until they close, which comment 188-190 says.
- Two tabs: saved places, the setup and settings follow through `storage`; signing in or out follows through supabase-js.
- MapApp goes away when the terms show again (after Clear this device). Its two notice timers and a waiting search are not stopped then, which is harmless: React ignores their late updates. The position watch, the Realtime channel and the listeners are stopped.

## For other areas (area 2)

- Area 3: `sightings-map.tsx:747-818` rebuilds every marker for a selection, a zoom and any single change; focus on a pin is lost each time (the rest of P3; 3.2). `:318` and `:527` have no `catch` (3.10). `:204-213` and `:230-238` wait for a move with the same lines. `:214-219` sets `centering` back to false before Leaflet's animated zoom has started: check whether `moved()` then counts the app's own move as the person's (not checked here).
- Area 4 (cards and report form): `sighting-card.tsx:306-327, 457-464` go on after the card is closed (2.8). The card asks for the position itself instead of using the one MapApp has. In the report form, the rows of "Already reported nearby?" (`report-form.tsx:421`) stay usable while the report is being sent, unlike Cancel and Close; they can then show the person's own new report, and pressing one closes the form in the middle of sending (2.45).
- Areas 5 and 6 (Settings, setup): `setup-screen.tsx:23` imports all of `settings-dialog.tsx` (2.27). "Sightings within a mile of a place" is worked out in map:1478-1480 and in `settings-dialog.tsx:496-502`.
- Area 7 (alerts): its client code loads for everyone, also with alerts off. `lib/alerts/upkeep.ts` compares places with `JSON.stringify` at each render.
- Whoever has `lib/geo.ts` and `lib/pinnable.ts`: `roundCoord` exists in both; `pinnable.ts:55` says why (no imports, "must equal").
- Rounding places to 4 decimals (about 10 m) is written twice: map:1674-1677 and `lib/device-storage.ts:279-280`.
- `METERS_PER_MILE` is defined in `lib/i18n/format.ts:9` and handed on by `lib/alerts/strings.ts:12-15`; map:26 takes it from the second. `public/sw.js:19` has its own copy, because a service worker file can't import from the app.
- Area 1: there is no `error.tsx`, so a crash in any card or dialog takes the map with it (1.14).
- Checks that don't exist: voting, deleting, Cancel putting the screen back, a group's card, the map going offline and coming back, the person's own report arriving through Realtime (2.45).

## Read (area 2)
The first auditor read every file of the area in full, and so did the check.

- app/_components/map-app.tsx, 2,839 lines
- lib/use-live-sightings.ts, 193
- lib/use-my-position.ts, 175
- lib/use-my-activity.ts, 97
- lib/use-back-layers.ts, 95
- lib/layout.ts, 21
- lib/focus.ts, 62
- lib/run-action.ts, 12
- lib/errors.ts, 62
- lib/sightings.ts, 79
- lib/supabase/client.ts, 35

Also read in full: HANDOFF.md and sightings-map.tsx (both agents), sighting-card.tsx (first auditor only; the check read lines 1-480), lib/alerts/upkeep.ts and account-starter.tsx (the check). In parts, by searching: globals.css, setup-screen.tsx, settings-dialog.tsx, profile-menu.tsx, report-form.tsx, photo-picker.tsx, map-pins.ts, lib/i18n, lib/alerts, lib/device-storage.ts, app/actions, public/sw.js, database/icepik_schema.sql, the scripts, the checklist, and the code of Next, React and supabase-js in node_modules. The notes of areas 1 and 3 were compared for overlaps.

# Area 3: The map itself

### 3.1 The opening view never groups pins: clusters are worked out for zoom 13
- Group: B (the opening view looks different, and scripts change). Stage: 2. Risk: low. Effort: small. Recommend: yes.
- Where: `app/_components/sightings-map.tsx:161` (`useState(13)`), `:333` (`fitBounds`), `:513` (`instance.on("zoomend", () => setZoom(instance.getZoom()))`), `:626-627` (`reportView(); setReady(true)`), `:754` (`instance.project([lat, lng], zoom)`)
- Problem: the map is created and fitted to the country at lines 323-333. The `zoomend` this fires comes before line 513 starts listening, and nothing reads the zoom afterwards, so the state `zoom` keeps its starting value 13 while the map is at zoom 3 or 4. Line 754 then measures the distances between pins as they would be at zoom 13. How to see it: open the app after the terms without sharing a location. Pins of one city lie on top of each other as separate `.pin-icon` markers, although the comment at `map-pins.ts:157` says pins that overlap are grouped, "without this they'd hide each other". The person's first zoom corrects it, so zooming in one step turns separate pins into a cluster. After the flight to the person's city it is right, because `CITY_ZOOM` is also 13. The demo opens at zoom 14 and is grouped as for 13 until the first zoom.
- Measured with the app's own `clusterSightings`: the 8 stand-in pins give 8 markers at zoom 13 and 1 at zoom 3 or 4. 200 pins spread as in `measure-speed.mjs` give 63 markers at zoom 13 and 1 at zoom 3 or 4.
- Fix: `setZoom(instance.getZoom())` next to `setReady(true)`. What changes for people: the opening view shows one numbered circle per city instead of pins on top of each other. Someone who shares a location sees that circle during the 1.5 second flight, and it splits into pins on landing. Scripts must change with it, because with the 8 stand-in pins the opening view then has one `.cluster-icon` and no `.pin-icon`, so a wait for `.pin-icon` times out in every run that shares no location: `a11y-audit.mjs:618`, `alerts-flows.mjs:327`, `capture-layout.mjs:243, 340, 508`, `photo-flows.mjs:301`, `recovery-flows.mjs:143`, `setup-flows.mjs:221, 946, 949`, `lib/app-states.mjs:259, 476, 592`. They should wait for `.pin-icon, .cluster-icon`. (`capture-layout.mjs:340` is the demo, which keeps its pins at zoom 14; the wider wait does no harm there.) `measure-speed.mjs:89` already accepts both, and its card tap (`:427`) comes after a search has zoomed in to 16. The layout baseline measures no markers, so it should not change.
- Gain: fewer markers to build for the first pin (1 instead of 63 with 200 pins in one city). Small with 8 pins.
- Checks: none looks at the grouping. Add to `setup-flows.mjs`: without a location, the stand-in pins in the opening view are one `.cluster-icon` that says 8.
- Done in stage 2, as written. The view of the whole country now opens with one circle per city instead of a heap of pins. New check: `setup-flows.mjs` (`pins`), which failed on the code before.
- Corrected after the stage's review: a drag that ended the flight to the person's city left all pins in one circle until the next zoom, and a sighting that came while two fingers were on the map could group the others for the wrong zoom. Pins are now grouped for the zoom the map last came to rest at, also when only a drag says so. New checks, which failed before: `setup-flows.mjs`, parts `moves` (1280x800 and 390x844) and `gestures`.
- Corrected again after the review: a circle pressed while the map was still flying to the person's city took it to a place between the cities, often with no sighting at all. The zoom for its pins was worked out from where the flight was at that moment; now it is worked out from the zoom the circle was made for. New checks, which failed before: `setup-flows.mjs` (`moves`), at 1280x800 and 390x844, 0.5 and 1 second into the flight.
- A new agent reviewed that last fix on 26 December 2026. Every press that landed on a circle showed all its sightings. Two things are left, both really rare: (1) with a mouse on a computer, late in such a flight, the circle can move away between pressing and letting go, and then the press does nothing. The map goes on to where it was going. It was the same before with the location button. (2) A circle pressed in the quarter second in which the map zooms to its deepest level does nothing; the next press works. Before the fix it opened the list.
- Three tools for the translators (`fit.mjs`, `leftovers.mjs`, `review-export.mjs` in `scripts/i18n/`) waited for a pin at the opening view and stopped, because it shows a circle now. Found by the stage's review. The owner allowed the change there on 25 December 2026: they wait for a pin or a circle.
- The accessibility check saw almost no pins any more for the same reason. It has a state of its own for them now, `pins`: 16 more screens, no failure.

### 3.2 Every change throws away and rebuilds every pin, and takes keyboard focus with it
- Group: C (focus), and a speed gain. Stage: 2. Risk: medium. Effort: medium. Recommend: yes, after 2.22 and 2.23.
- Where: `app/_components/sightings-map.tsx:747-818` (`layer.clearLayers()` at 753, dependencies `[ready, sightings, selectedId, zoom, language]` at 818). What sets it off without need: `lib/use-live-sightings.ts:169` (`setInterval(() => setNow(Date.now()), 15_000)`) and `:184-190` (a new array whenever `now` changes, even with the same pins in it).
- Problem: `clearLayers()` removes the element that has focus, so focus falls back to the page.
  1. Tab to a pin or cluster and wait up to 15 seconds: the focus ring is gone and a screen reader loses its place. The same happens when any pin changes or arrives live, or the app comes back to the foreground. `docs/accessibility-checklist.md:699` lists this as P3, "Not rechecked".
  2. Tab to a pin and press Enter. The selection redraws every pin, so the focused element is gone at once. Opening a card doesn't move focus into it, so focus is on the page. Escape then restores nothing, because `closeCard` (`map-app.tsx:894-907`) only restores focus that was inside the card. If the person first tabs into the card, closing it looks for the pin that opened it, finds that element removed (`focusFirst`, `map-app.tsx:685-690`, checks `isConnected`) and focuses the map instead. The comment at `map-app.tsx:892` says it goes back "to the row or pin that opened it, or else to the map", and `docs/accessibility-checklist.md:229` promises the pin or row when a card's sighting disappears. From a list row it works.
  3. A press that starts just before a redraw and ends after it is not a click on the pin.
  Seen in a browser: focus was on the page after 12.5 seconds; after Enter on a pin the card was open and focus on the page, and it was still there after Escape.
- Fix: keep the markers in a `Map` keyed by sighting id (for a cluster: its members' ids), with a short signature of what is drawn (status, title, position, selected). Leave a marker alone when its signature is the same, change it in place when it differs, and add or remove only the rest. Leaflet's `setIcon` with a `divIcon` reuses the element, so focus survives the selection. Three things must then be set by hand, because today they are only set when the element is new: the `title` attribute, `aria-pressed` (set in the marker's "add" handler, `:807`) and the selected pin's place on top (`setZIndexOffset`). No look changes. Pins that arrive later come last in the Tab order.
- Gain: opening a card touches two or three markers instead of about 200. In the saved run `try2.json` a tap on a pin with 200 pins took 416 ms (goal 200 ms). That includes rendering `map-app.tsx`, so how much of it is the pins needs a trial.
- Checks: none. Add to `setup-flows.mjs`: focus a pin, wait 16 seconds, it still has focus; Enter opens the card and focus is still on the pin; Tab into the card, then Escape puts focus back on the pin.
- Done in stage 2: `app/_components/pin-layer.ts` (new) keeps each pin and circle on the map as long as its sightings are there, and only changes what is different. New checks: `setup-flows.mjs` (`pins`), focus through the clock, a new sighting, a reload, opening and closing a card; all failed on the code before. Pins that arrive later come last in the order of the Tab key.

### 3.3 Opening a cluster with the keyboard loses focus
- Group: C. Stage: 2. Risk: low. Effort: small. Recommend: yes, with 3.2.
- Where: `app/_components/sightings-map.tsx:776-787` (the cluster's click: `instance.fitBounds(...)`)
- Problem: Tab to a cluster and press Enter. The map zooms in, the pins are grouped again for the new zoom and the cluster is gone, and nothing takes focus, so it falls back to the page (seen in a browser). 3.2 doesn't solve this, because this marker really disappears.
- Fix: in the redraw, when the marker being removed holds `document.activeElement`, focus the map itself (`instance.getContainer().focus({ preventScroll: true })`), as the app does elsewhere.
- Checks: none. Add with the check for 3.2, with `MOCK_COUNT=10` (two of those pins are about 40 m apart and form a cluster at zoom 13) or after 3.1.
- Done in stage 2: when the pin or circle that has the focus goes, the map gets it. New check: `setup-flows.mjs` (`pins`); it failed on the code before.

### 3.4 MapLibre and the covered-area outline start before the first pin, and the first pin needs neither
- Group: B (the map picture, and with it CARTO's first requests, can come up to about 3 seconds later than today). Stage: 1. Risk: low. Effort: small. Recommend: yes.
- Where: `app/_components/sightings-map.tsx:318-627` (the start), above all `:322` (`hasWebGL2()`), `:491` (`showVectorMap()`), `:527` (`import("@/lib/service-area")`); `app/_components/leaflet.ts:13-21, 26-40`
- Problem: as soon as Leaflet has loaded, and before `setReady(true)` lets pins be drawn, the map tests WebGL2 by creating a real context, then requests MapLibre and the outline. In the saved returning visit (`try1.json`) these were requested before the first pin was visible: MapLibre 297 KB, its bridge 2 KB, its stylesheet 10.5 KB and the outline 97 KB, together 407 of the 987 KB requested by then. They share the connection with the sightings request, and with a full cache MapLibre's code can run before the pins (blocked time was 1,192 ms with a full cache and 994 ms with an empty one, one run each).
  What MapLibre is needed for: drawing CARTO's vector map sharply, switching light and dark without a flash, readable names, zoom 19 and 20, and letting the pin check read tiles already in the browser's cache (a privacy point, `docs/database-handoff.md:721`). So it stays. Only `focusSpot` (`:246-262`) waits for it, for 4 seconds at most.
  What waits for the outline: the first flight to the person's city (`map-app.tsx:1282`), the find-me button (`:1364`), the setup's "Show where I am" (`:798`), every pin check (`:1535`), a report at a searched place that is too large (`:1564`), and the gliding back at sea.
- Fix: start both once the first pins are drawn, or once loading the sightings has finished or failed, or after about 3 seconds. A boolean prop from `map-app.tsx` (`loadState !== "loading"`) is enough. Start the outline before MapLibre. (`map-app.tsx` asks for the outline itself as soon as a position arrives, so the flight to the person's city is not held up.) Move the WebGL2 test there too: create the map with the higher zoom limit, which `showRasterMap` already lowers (`:342`). CARTO gets the same requests, later than today and never earlier. On a slow database the person looks at an empty background for longer, up to the time limit, so choose the limit in the trial.
- Gain: expected 0.1 to 0.3 seconds on the first pin and less blocking before it. Needs a trial, because it depends on whether the sightings are still on their way when Leaflet is ready.
- Checks: `measure-speed.mjs` (`pin`, `pin-cached`, `blocked`), `setup-flows.mjs`, `capture-layout.mjs --compare`.
- Done in stage 1: the map screen tells the map when the sightings are here or couldn't be loaded (`settled`). One frame later the map asks for the outline, tests WebGL2 and starts MapLibre (or the map images); after 3 seconds it does so without the pins. The new check in `setup-flows.mjs` (`loading`) holds the sightings back for 1.5 seconds and for good: before, both files were asked for 1.4 seconds ahead of the pins.

### 3.5 Leaflet is only requested after the whole app has been downloaded and has run
- Group: A. Stage: 1. Risk: medium. Effort: small once the map screen's code is split off (1.1). Recommend: yes, together with that split and with 2.4.
- Where: `app/_components/sightings-map.tsx:318` (`import("./leaflet")` inside an effect)
- Problem: a returning person's browser gets the page, then the scripts, runs them, renders the map screen, and only then asks for Leaflet (43 KB) and its helper chunk (9 KB). No pin can be drawn before both have arrived.
- Fix: when `map-app.tsx` becomes a separate download that never runs on the server, import `leaflet.ts` normally in `sightings-map.tsx`. The browser then requests Leaflet together with the map's code. This works only if that code isn't rendered on the server, because Leaflet needs `window` when it is imported. Until the split exists, call `import("./leaflet")` as early as the app knows that the terms were accepted.
- Gain: at least one round trip (150 ms in the test setup), probably 0.2 to 0.4 seconds, because the connection is partly idle while the app's code runs. Needs a trial.
- Checks: `measure-speed.mjs` (`pin`), `setup-flows.mjs`.
- Done in stage 1: Leaflet is an ordinary import of `sightings-map.tsx`, so it arrives with the map screen's code and the map starts in the same step. `leaflet.ts` is gone; its WebGL2 test is `lib/webgl.ts`.

### 3.6 A 26 KB list of map providers is loaded before the first pin, for three addresses and one credit line
- Group: A. Stage: 1. Risk: low. Effort: small. Recommend: yes.
- Where: `app/_components/leaflet.ts:5` (`import "leaflet-providers"`); used at `app/_components/sightings-map.tsx:353-360` and `:421`
- Problem: `leaflet-providers` holds dozens of map services. The app uses `CartoDB.Positron`, `CartoDB.DarkMatterNoLabels` and `CartoDB.DarkMatterOnlyLabels`, only on the fallback map without WebGL. Everyone else loads it for `getAttribution()`. Minified it is 25.8 KB, 6.8 KB compressed, which is most of the helper chunk (28.7 KB, 8.7 KB transferred), and it has to arrive and run before the first pin. `readableLabels` (`leaflet.ts:42-172`), which only MapLibre uses, is in the same chunk.
- Fix: write the address `https://{s}.basemaps.cartocdn.com/{variant}/{z}/{x}/{y}{r}.png?key={apikey}` with its options (`subdomains: "abcd"`, `maxZoom: 20`; variants `light_all`, `dark_nolabels`, `dark_only_labels`) and the credit text in `sightings-map.tsx`, and use `L.tileLayer`. The credit is `&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>`. Copy both exactly, so CARTO gets the same requests and the credit reads the same. Remove the dependencies `leaflet-providers` and `@types/leaflet-providers` (`package.json`, `package-lock.json`). Move `loadVectorMap` and `readableLabels` into a file of their own that is imported when MapLibre starts. Update the comment at the top of `leaflet.ts` and `docs/database-handoff.md:715`, which name the package.
- Gain: about 7 KB less before the first pin (about 35 ms on the test connection) and 26 KB less code to run. Small but certain, and one dependency less.
- Checks: `setup-flows.mjs:452-454` (light and dark images of the fallback map), `capture-layout.mjs --compare` (credit line).
- Done in stage 1: the address, its options and the credit are written out in `sightings-map.tsx`, both packages are gone, and MapLibre, its bridge, its stylesheet and `readableLabels` are in `app/_components/vector-map.ts`, imported when MapLibre starts. Compared old and new in a browser, in light and dark, with and without WebGL2, tiles stubbed: the same set of requests (24 to 49 addresses each, the key included), the same layers and the same credit line.

### 3.7 For the approved background loading: `import()` alone misses MapLibre's worker
- Group: A. Stage: 1. Risk: low. Effort: small. Recommend: yes, as part of 1.2, the background loading the owner already approved.
- Where: `app/_components/leaflet.ts:26-40` (`loadVectorMap`, `setWorkerUrl(new URL("../../node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs", ...))`)
- Problem: the worker is a separate static file of 519 KB (147 KB compressed), requested only when the first MapLibre map is created. Loading the map's code in the background with `import()` fetches MapLibre (294 KB), the bridge, the stylesheet, Leaflet and the outline, but not this file, so the map picture would still wait for it after "I agree".
- Fix: the background list needs, in this order: the map screen's code, Leaflet, the outline, then only where `hasWebGL2()` is true MapLibre with its bridge and stylesheet, and a plain low-priority `fetch` of the worker's address. All are files of ICEPik's own site, and the Content-Security-Policy already allows them (`connect-src 'self'`). Importing them contacts nobody and starts no map. `hasWebGL2()` creates a real WebGL context, so run it after the terms are painted. Correct the sentences that say the outline loads once the map has started: `lib/service-area.ts:17`, `map-app.tsx:161`, `sightings-map.tsx:524` and `README.md` section 6 (line 151).
- Gain: after "I agree" on a first visit, up to 147 KB (about 0.7 seconds on the test connection) sooner for the map picture. No effect on the first pin.
- Checks: the new check in `setup-flows.mjs` that no other service is contacted before "I agree".
- Done in stage 1: with 1.2, in `app/_components/map-files.ts`: outline, MapLibre with its bridge and stylesheet, then a low-priority `fetch` of the worker. The check `terms` fails without it.

### 3.8 Making the map's names readable takes about ten times longer than it needs, on the main thread
- Group: A. Stage: 2. Risk: low. Effort: small. Recommend: yes.
- Where: `app/_components/leaflet.ts:51-127` (`readableLabels`, `readableOn`, `contrast`); called when the style loads (`sightings-map.tsx:418`) and at every switch between light and dark (`:484`)
- Problem: for each colour of each name, 20 rounds of a search compare it with every colour that can lie under it, and each comparison works out the brightness of both colours again (`[luminance(a), luminance(b)].sort(...)`, three powers each). The same few background colours are recalculated many thousands of times. `measure-speed.mjs` can't see this, because it blocks CARTO and so the style never arrives.
- Fix: work out the brightness of the background colours once, keep each different value once, and compare numbers. Four lines change.
- Gain: measured on a made-up style with 35 name layers and 30 street layers, first run: dark 106 to 137 ms before and 5 to 11 ms after, light 35 to 59 ms before and 3 to 6 ms after, with exactly the same resulting style. A phone at a quarter of this speed would save roughly 0.4 seconds in dark mode. CARTO's real style isn't in the repository, so the real number will differ.
- Checks: none, because the scripts block CARTO. Compare old and new output in Node on a copy of a style, as above.
- Since stage 1 this code is in `app/_components/vector-map.ts`.
- Done in stage 2, as written, now in `app/_components/vector-map.ts`. 200 made-up styles gave exactly the same result before and after. For one style the middle went from 3.1 to 0.4 ms, and the first run (the one that counts at a start) from 10.6 to 2.0 ms in dark mode.

### 3.9 The covered area is prepared during the first drag of the map
- Group: A. Stage: 2. Risk: low. Effort: small. Recommend: yes.
- Where: `lib/service-area.ts:25-31` (`area ??= makeArea(outline)`), first reached from `sightings-map.tsx:578` (`move`) through `enoughOfArea` (`:532`)
- Problem: the outline (30,885 points) is unpacked and sorted into bands at its first use. For a person who hasn't shared a location, that is the first frame of their first drag. Measured cold: 27 to 77 ms, so about 110 to 300 ms at a quarter of the speed. Every later test takes 0.2 to 3 microseconds.
- Fix: in the `.then` at `sightings-map.tsx:527`, run one test in a `setTimeout`, after the outline has loaded and the first pins are drawn. It is one long task, so while the map is still loading it would only move the wait into the loading phase, where it counts towards `blocked` (goal 300 ms). Don't move it to the top of the module: `app/actions/sightings.ts` imports the module too, and every action there would then pay for it.
- Gain: a person without a location no longer waits for it in the first drag. Expected from the measurement above, not measured in a browser.
- Checks: none sees it today. `measure-speed.mjs` (`move`) picks a search result before it drags, so the outline is already unpacked at the end of that move. Compare `blocked` before and after, to be sure the work has not moved into the loading phase.
- Done in stage 2: the outline is made ready in the browser's first quiet moment after it has loaded. Measured on a phone's screen, slowed down 5.55 times, without a location, five runs each: the longest pause in the first drag was 83 ms (79 to 93) and is now below 50 ms, which is where the browser starts counting. The work before that moment didn't grow: 878 ms (717 to 1141) before, 802 ms (685 to 823) after.

### 3.10 If Leaflet or the outline fails to download, nothing says so and "Try again" can't work
- Group: C. Stage: 1. Risk: medium. Effort: medium. Recommend: yes, as one item with 2.3. More of the app will load later after stage 1, so this gets likelier.
- Where: `app/_components/sightings-map.tsx:318` (`import("./leaflet").then(...)`, no `catch`) and `:527` (`import("@/lib/service-area").then(...)`, no `catch`); `app/_components/map-app.tsx:163-165` (`loadServiceArea`), `:1535`, `:1546`, `:1935`
- Problem:
  1. Open the app as a returning person and let the Leaflet file fail (a weak connection, or a new deployment that removed it). `ready` stays false and `onViewChange` is never called, so the map stays empty and the list says "Loading sightings…" for good (`loadState === "loading" || !bounds`). No message, no way to try again.
  2. Let the outline fail once. Every later pin check answers "Couldn't check this spot. Try again.", and trying again never helps. The build's own loader keeps the failed promise of a file (`if(r.loadingStarted)return r.promise`, `onerror=()=>{r.reject()}`, and nothing deletes it), so `import()` fails at once until the page is reloaded.
  The first point was seen in a browser: with Leaflet's file blocked once, the panel still said "Loading sightings…" after 12 seconds, without a button. The second comes from reading the code and the built loader (`turbopack-*.js` of a build of this commit). MapLibre itself is fine: its failure is caught and the map images take over (`:486`).
- Fix: 1. catch the failure of `import("./leaflet")` and tell `map-app.tsx`, which shows the list's existing error ("Couldn't load sightings", "Check your connection, then try again.") with its button. The button must reload the page, because the loader never asks for a failed file again. The test for `!bounds` at `:1935` stands before the error branch, so its order has to change too. On phones the list is in the closed Reports sheet, so show the same text as a notice as well. 2. Load the outline as a static file with `fetch(new URL("./service-area.json", import.meta.url))` in the browser, in a small file of its own, and forget the promise when it fails, so the next check asks again. The server keeps importing the JSON through `lib/service-area.ts`. Try in a scratch copy first that the build puts out a `.json` file that way and that it is sent compressed (293 KB against 95 KB). No new text is needed.
- Checks: none. Add to `setup-flows.mjs`: abort the Leaflet file once and expect the error and its button; abort the outline once and expect the second pin check to work.
- Done in stage 1: Leaflet: see 1.1 and 2.3. The outline: Next.js 16.5.3 (10.1) no longer keeps a failed `import()`, so the next pin check asks again by itself (checked in the browser: it failed on 16.2.4), and the map asks again at its next move. The new check aborts the outline once and expects the second pin check to work. The review found that nothing checked the ask at the next move: a second new check does, and it fails on the code before the fix.

### 3.11 Address search and street lookup have no time limit, and share copied code
- Group: B (an answer slower than the limit becomes the 502 error instead of a late result). Stage: 3. Risk: low. Effort: small. Recommend: yes.
- Where: `app/api/search/route.ts:43-57` and `app/api/reverse/route.ts:56-68` (`fetch` without `signal`); copied: `search/route.ts:6-11` and `reverse/route.ts:5-10` (address and headers), and the try, `ok` check and 502 around both
- Problem: if OpenStreetMap's server accepts the connection and doesn't answer, the route waits until the host stops it. The person sees the search spinning with neither results nor "Search is unavailable right now", and the report form neither fills in a street nor shows its example (`report-form.tsx:199-228` has no limit of its own either). `lib/turnstile.ts:43` already uses `AbortSignal.timeout` with 5 seconds for the same reason. How to make it happen: a stand-in that never answers.
- Fix: one small server file (`lib/nominatim.ts`) with the address, the headers and a `fetch` with `AbortSignal.timeout`, used by both routes. After the limit they answer with the 502 they already have, so no code and no format is new. Choose a generous limit, such as 10 seconds, so that a slow but good answer still arrives. The shared file without the limit would be group A.
- Checks: none covers the routes themselves (the scripts answer `/api/search` and `/api/reverse` in the browser).

### 3.12 "1200 block of ..." is probably never suggested
- Group: B (it changes a parameter sent to OpenStreetMap). Stage: 3. Risk: low. Effort: small. Recommend: yes, after the owner has tried one address by hand.
- Where: `app/api/reverse/route.ts:61` (`zoom: "17"`) and `:96-100` (`house_number`)
- Problem: the route builds the block from `address.house_number`, and `docs/database-handoff.md:703` and the comment at `:84` promise "1200 block of North Broad Street". As far as both agents know Nominatim's documentation, `zoom=17` means "major and minor streets" and only `zoom=18` ("building") finds house numbers. Then `block` is always `null`, and people always get the street name alone. This is from memory: there was no network, and the checks use a stand-in that always sends `block: null`.
- Fix: send `zoom=18`, or remove `block` and the message `place.blockOf` (which touches `messages/`). With 18, the number is rounded down to the hundred on the server and the point is still rounded to about 100 m before it leaves, so nothing more precise reaches the phone. Two effects to know: a full house number then reaches ICEPik's server (it is neither logged nor passed on), and the street is that of the nearest building, which on a corner can differ from the street suggested today.
- Checks: none.

### 3.13 With reduced motion the map still flies
- Group: B (animations are under Must stay; only people who ask for reduced motion would see a difference). Stage: 2. Risk: low. Effort: small. Recommend: yes.
- Where: `app/_components/sightings-map.tsx:194-221` (`centerOn`, `animate = true`), `:244` (`focusSpot`), `:595` (gliding back), `:783` (cluster), `:876` (searched place); callers without the choice: `app/_components/map-app.tsx:1294, 1301, 1368`
- Problem: the comment in `MapApi` (`sightings-map.tsx:74-77`) says `animate: false` "jumps there (reduced motion)", but only the setup's preview passes it (`map-app.tsx:831-832`). `docs/accessibility-checklist.md:55` says "The map jumps instead of flying with reduced motion"; it stands in the part about the setup, so it is true there and nowhere else. Turn on Reduce Motion, allow location and open the app: the map flies from the whole country to the city (seen in a browser: 1.7 seconds, as without the setting).
- Fix: read `matchMedia("(prefers-reduced-motion: reduce)")` once inside `SightingsMap` and use it for every move the app makes itself. Drop the `animate` parameter, which has one caller. People without the setting see no change.
- Checks: none. The `motion` part of `setup-flows.mjs` (`:636-660`) only checks that the blue dot and its label don't move, not that the map jumps. Add that for the preview, the first flight and the find-me button.
- Done in stage 2, as written, for every move of the map. New checks: `setup-flows.mjs` (`moves`), three moves with reduced motion (all failed on the code before) and the same three without it, which still glide.

### 3.14 Dragging west to Guam shows Guam without pins, and a home saved there breaks alerts
- Group: C. Stage: 2. Risk: medium. Effort: small. Recommend: yes.
- Where: `app/_components/sightings-map.tsx:323-329` (the map's options), `:503-511` (`reportView`), `:609` (`onPlace`), `center()` in the same file; it meets `map-app.tsx:271-278` (`inBounds`), `:1672` (`saveHomeOrWork`), `:1708` (`addCustomPlace`), `lib/pinnable.ts:156-164` (`isValid`, longitude up to 180) and `app/actions/push.ts:146-154` (`checkCells`)
- Problem: the map shows the world more than once, and `service-area-shape.ts:48` and `:95` allow for that, but nothing else does. Zoom out fully, drag west past Hawaii and the Aleutians to Guam, and zoom in: the map is at longitude -215 while Guam's pins are drawn at 145.
  1. No pins show, and the list says "No sightings in this area", which reads as an all-clear.
  2. Choosing a report's spot answers "Pins can't go here".
  3. Choosing home, work or another place there is accepted and stored with a longitude near -215, because nothing checks the range. Used for alerts, its squares lie outside the server's grid (checked with `lib/push-cells.ts`: at a distance of 1 mile, all 9 squares for Guam and all 9 for Saipan are refused). `checkCells` refuses the whole list when one square is wrong, so turning on alerts fails with the general error. If alerts are already on and that place is one of the watched ones, no later change of any place reaches the server: the old squares stay, and nothing says so, because every caller of `syncServer` ignores its "failed" (`lib/alerts/upkeep.ts:71-103`).
  Seen in a browser with a pin placed on Guam: after dragging there the list said "No sightings in this area", and the pin was drawn one world further east. The drag is possible at zoom 3, at 390x844 and at 1040x800. The rule that keeps the map on the covered area acts only when a move ends, so one long swipe does it too. Searching for Guam, which `README.md:149` recommends, works.
- Fix: at `moveend`, when the center's longitude is outside -180 to 180, set the same view at `instance.wrapLatLng(center)` without animation. Also wrap every chosen point (`event.latlng.wrap()` at `:609`, and `center()`), because near longitude 180 a view can still show the other side. Leaflet's option `worldCopyJump: true` does the first part for drags and arrow keys, but not for every move. Test either with the vector map. Places already stored with such a longitude should be wrapped when they are read (`parsePlaces`, `parseCustomPlaces` in `lib/device-storage.ts`); their format stays the same.
- Checks: none. Add to `setup-flows.mjs`: drag west to Guam and expect the center's longitude to be between -180 and 180.
- Done in stage 2, as written: the view goes back to -180 to 180 when a move ends, chosen points are wrapped, and places already stored beyond it are wrapped when they are read. Their format is the same. New checks: `setup-flows.mjs` (`moves`), dragged west to Guam; both failed on the code before.
- Left, really rare, found by the stage's review: with the whole country and more in view, dragged so far west that the middle passes the date line, Hawaii, American Samoa and the Aleutians can still be in view without their pins, and the list leaves them out. Before this item it was the other way round, for Guam. To fix it, each sighting would have to be drawn in the copy of the world that is nearest to the middle of the map.

### 3.15 Tapping a cluster can put its pins under the panel
- Group: B. Stage: 2. Risk: low. Effort: small. Recommend: yes.
- Where: `app/_components/sightings-map.tsx:783-786` (`{ padding: [80, 80], maxZoom: ... }`)
- Problem: the zoom fits the group's pins into the whole map minus 80 px on each side, not into the part the panels leave free. On a computer the list lies over the left side of the map, so pins on that side of the group end up under it. The app's other moves to pins and to the person use the free part (`showPoints`, `centerOn` and `focusSpot` with `mapPadding()`). A chosen search result (`:876`) centers on the whole map too.
- Fix: use `latest.current.visibleArea?.() ?? NO_PADDING` instead of the fixed 80, and make sure a tap always zooms in at least one step, because the free part can be as small as 64 px (`compactPadding`, `map-app.tsx:232-268`) and the fitted zoom could then be the one the map already has. The zoom after a tap can differ from today's, hence group B.
- Checks: none.
- Done in stage 2: the pins of a tapped circle come into the part of the map that is free, and the map always comes closer than it was. New check: `setup-flows.mjs` (`pins`), two sightings at the two ends of a city at 1280x800; on the code before, one of them was under the list.

### 3.16 A focused pin can be completely hidden under the panel, or above the map's edge
- Group: C. Stage: 2. Risk: low. Effort: small. Recommend: yes.
- Where: `app/_components/sightings-map.tsx:768-775, 795-804` (markers with `iconSize: [0, 0]` and Leaflet's default `autoPanOnFocus`)
- Problem: when a pin takes focus, Leaflet moves its point just inside the edge of the map, with no regard to what lies over the map. Two cases:
  1. On a computer, Tab to a pin that is under the list: focus is on something nobody can see.
  2. At every size, Tab to a pin whose point is above the visible map: Leaflet brings the point to the top edge, but the pin is drawn 69 px upwards from its point, so all of it stays outside the map. Leaflet can't know, because the icon's size is given as 0.
  That is WCAG 2.4.11 (AA). `docs/accessibility-checklist.md:527` says nothing is fully hidden apart from pins under the docked alert card and under the place-name form. The first case was seen in a browser: at 1280x800 with the map moved so that the 8 pins lay under the list, all 8 took focus there, hidden. `a11y-audit.mjs` leaves the map's markers out.
- Fix: `autoPanOnFocus: false`, and on focus `instance.panInside(position, padding)` with the padding of `visibleArea()` plus the pin's height at the top, only when the element matches `:focus-visible`. Otherwise a mouse press would move the map under the pointer.
- Checks: none.
- Done in stage 2, as written. New checks: `setup-flows.mjs` (`pins`), all pins with the Tab key at 1280x800 and 390x844; both failed on the code before.
- Corrected after the stage's review: it worked only for pins to the left of the map and above it. For one to the right or below, the browser had already scrolled what the map lies in, so the pin counted as visible, and then Leaflet scrolled back. The part `pins` now tries all four sides; the two new ones failed before.

### 3.17 The map takes keyboard focus but has no name and no role
- Group: C. Stage: 2. Risk: low. Effort: small. Recommend: yes.
- Where: `app/_components/sightings-map.tsx:880` (`<div ref={node} className="map" />`)
- Problem: Leaflet makes this element a Tab stop: arrow keys move the map, + and − zoom, and Enter places a pin while a spot is being chosen. It has no role and no accessible name (only a description, `aria-describedby="pick-help"`, while a spot is being chosen, `map-app.tsx:1128-1131`), so a screen reader announces nothing useful there (WCAG 4.1.2). `a11y-audit.mjs` skips `.leaflet-container` by name (`:364`, `:422`, `:449`), so it doesn't report it.
- Fix: `role="region"` and `aria-label` with the existing text `map.heading` ("ICEPik map"; `map.headingDemo` on `/demo`). No new text. Try it with VoiceOver and TalkBack, because the arrow keys may need `role="application"`.
- Checks: `a11y-audit.mjs` skips the element today; it could check the name.
- Done in stage 2: the map has a role and a name (one of the texts that were there). New check: `setup-flows.mjs` (`pins`), which failed on the code before.

### 3.18 Enter on the pin being placed can throw it to the corner of the window
- Group: C. Stage: 2. Risk: low. Effort: small. Recommend: yes.
- Where: `app/_components/sightings-map.tsx:835-845` (`draftMarker`, no `keyboard: false`), `:607-611` (the map's click); `app/_components/map-app.tsx:921-931` (`onMapKeyDown`)
- Problem: Leaflet gives every marker `tabindex="0"` and `role="button"` unless told otherwise, so the draft pin is announced as the button "New sighting", although it can only be dragged. How to make it go wrong: choose a report's spot with the keyboard (Enter on the map), or "Move pin" in an open form, then Tab to the pin and press Enter or Space, for example to confirm it. `onMapKeyDown` calls `click()` on it. The pin itself doesn't listen for clicks, so Leaflet passes the click to the map, and a click made by a script has the coordinates 0, 0. The map takes that as a tap in the top left corner of the window, and `onPlace` checks that spot, moves the map to it and puts the pin on the nearest allowed point there. Seen in a browser at 1280x800: the pin went about 1.6 km away and still stood in the middle of the screen, so even someone who sees the map can miss it. If no pin is allowed there, a notice says so and the pin stays. (After the map or the pin was dragged with a pointer nothing happens, see 3.21.) Someone who can't see the map hears only "Checking the spot…" and then the same hint as before, not that the pin went somewhere else. "Use this spot" then takes the wrong place, and only the street suggested in the form gives it away. The other markers that do nothing (`:657`, `:702`, `:866`) set `keyboard: false`.
- Fix: `keyboard: false`, and give its element `role="img"` with the same title as `aria-label`. It then has no `role="button"`, so `onMapKeyDown` leaves it alone. Placing by keyboard goes through the map's center and stays.
- Checks: none. Add to `setup-flows.mjs`: while a report's spot is being chosen, the placed pin is not a Tab stop.
- Done in stage 2, as written. New check: `setup-flows.mjs` (`pins`), which failed on the code before.

### 3.19 One 330-line effect holds the whole start of the map
- Group: A. Stage: 2. Risk: medium. Effort: medium. Recommend: yes, after 3.4, 3.6 and 3.10, which change the same lines.
- Where: `app/_components/sightings-map.tsx:313-644`, and the small ones below
- Problem: one effect creates the map, runs the image map (341-391), the vector map with its time limits and fallback (400-489), the size watcher, the rule that keeps the map on the covered area (520-596), the finger count and the panes. They share only `instance`, `L` and two clean-up functions, so none can be changed or read alone. Small leftovers in the same file:
  - `centerOn` (199-213) and `focusSpot` (231-243) repeat the same sum for the middle of the free area and the same wait for `moveend`.
  - `centering` (159, 214, 219, 274, 276) changes nothing any more. It does its job for flights and jumps, where Leaflet fires `movestart` at once, but not for an animated zoom of a few levels, which starts one frame later, when it is already false again. Neither matters, because `moved()` is only read before the first centering (`map-app.tsx:1300`), and `restoreView` sets `moved` itself.
  - `latestOnVectorTiles` (308-311) repeats what `latest` (167-170) does for the other callbacks.
  - The two comments at 163-164 describe different things and are stuck together.
- Fix: move the image and vector map into one file (`base-map.ts`) and the covered-area rule into another (`stay-in-area.ts`), each a function that takes the map and returns its clean-up. Two commits, no change in behavior. Keep the order in which the three `moveend` listeners are added (518, 581, 606). Then remove the leftovers. This should leave about 600 lines in `sightings-map.tsx`.
- Checks: `setup-flows.mjs` (theme switch, preview, drag), `capture-layout.mjs --compare`. Nothing covers the rule that keeps the map on the covered area: add a drag out to sea first.
- Done in stage 2: `app/_components/base-map.ts` (the map behind the pins, vector and images) and `app/_components/stay-in-area.ts` (the covered places), and the leftovers are gone. `sightings-map.tsx` went from 940 lines to 610. New check, written first: `setup-flows.mjs` (`sea`): out at sea the map glides back, over land it stays.

### 3.20 Two exported functions of the pin check are never used
- Group: A. Stage: 3. Risk: low. Effort: small. Recommend: yes.
- Where: `lib/pinnable.ts:107-123` (`isPinnable`) and `:143-151` (`tilesAround`); also the `export` of `SNAP_RANGE_M` (`:34`) and `LatLng` (`:37`)
- Problem: no file in the repository, scripts and documents included, uses them outside this one. Only `map-app.tsx:36` imports from this file: `anySpotIn`, `ROAD_RANGE_M`, `setTileTemplate`, `snapToPinnable` and the type `SnapResult`. The comment at `:27` says the file has no imports "so Node can run it directly in tests", but there are no such tests.
- Fix: delete the two functions, take `export` off the other two, and correct the comments at `:27` and `:91`, which names `tilesAround`. `tilesInBox` stays, because `loadArea` uses it. The `CheckArea.isPinnable` method has the same name but is used.
- Checks: `npx tsc --noEmit`, `npm run lint`, and `setup-flows.mjs` or `capture-layout.mjs` for placing a pin.

### 3.21 After the map has been dragged, Enter on a pin or cluster does nothing
- Group: C. Stage: 2. Risk: low. Effort: small. Recommend: yes, with 3.2.
- Where: `app/_components/map-app.tsx:921-931` (`onMapKeyDown`, `target.click()`); `app/_components/sightings-map.tsx:776` and `:810` (the click handlers of clusters and pins)
- Problem: drag the map with a mouse or a finger, then Tab to a pin or cluster and press Enter or Space. Nothing opens, and it stays that way until the next press on the map with a pointer. Leaflet ignores a click that comes right after a drag, so that letting go doesn't open a pin. It remembers the drag (`_moved` in its `Draggable`) until the next `mousedown` or `touchstart`, and a click made by `click()` has neither, so `_findEventTargets` drops it. `docs/accessibility-checklist.md:454` says Enter or Space on a focused pin or cluster opens it, and `:697` lists that as fixed. It is true only when the last pointer action on the map was not a drag. Seen in a browser: the same Enter opened the card before a drag and did nothing after it.
- Fix: listen for the keys on the markers themselves. Leaflet passes `keydown` to a marker without the test for a drag. In `sightings-map.tsx` give the pins' and clusters' click function to `.on("keydown", ...)` as well, for Enter and Space with `preventDefault()`, and remove the branch with `target.click()` from `onMapKeyDown`. That also closes the way 3.18 goes wrong.
- Checks: none. Add to `setup-flows.mjs`: drag the map with the mouse, focus a pin, press Enter, and its card opens.
- Done in stage 2, as written. New check: `setup-flows.mjs` (`pins`), Space on a pin after a drag, which failed on the code before.

### 3.22 Opened in a background tab and looked at later, the map keeps the simpler picture
- Group: C. Stage: 2. Risk: low. Effort: small. Recommend: yes, low priority. Found by the review of stage 1, 24 December 2026. It was there before this work.
- How often: whenever ICEPik is opened in a background tab and first looked at after more than about 15 seconds. Tried with a page that only acted as hidden, on 0b2af95 and today.
- Where: `app/_components/sightings-map.tsx` (the limits of 12 and 15 seconds in `showVectorMap`).
- Problem: a hidden page draws nothing, so MapLibre asks for nothing, and the limit falls back to CARTO's map images for the whole visit. The pins and the list are right.
- Fix: count these limits only while the page is visible.
- Checks: none.
- Done in stage 2: the time limit for the vector map only runs while the page is in view. New checks: `setup-flows.mjs` (`drawing`): a page in a background tab goes on waiting, and once it is in view the simpler picture still comes if the vector map doesn't. Both failed on the code before.

### 3.23 Two fingers put on the map and lifted without moving, during the first flight, leave the pins in one circle
- Group: C. Stage: 2. Risk: low. Effort: small. Recommend: no. Found by the stage's review, 26 December 2026. It came with 3.1.
- How often: really rare. It takes two fingers within the second and a half of the flight to the person's city that don't move at all.
- Problem: the flight stops there, and Leaflet reports neither the end of the zoom nor of the move. The pins stay in the circle of the opening view until the map moves a little.
- If it should be fixed: set the zoom once more when a touch ends (`app/_components/sightings-map.tsx`, next to `zoomend moveend`).

## Checked, nothing to do (area 3)

- Cost of grouping: `clusterSightings` takes 0.1 to 3.8 ms for 200 pins at any zoom. The cost is in building the markers (3.2), not in the grouping.
- Point-in-area tests: 0.2 to 3 microseconds each, and at most 36 plus one look at the corners (0.12 ms) per frame of a drag. Only the first use is slow (3.9).
- `lib/pinnable.ts`: 9.6 KB minified, 4.1 KB compressed, now part of the terms screen's code through `map-app.tsx:36`. Splitting the map screen off (1.1) takes it along; loading it separately would gain about 20 ms and make `setTileTemplate` harder. The check itself reads 1 to 9 tiles, only when a pin is placed.
- Both route handlers log nothing, throw only status numbers that nobody logs, and send OpenStreetMap neither the visitor's address nor an exact point. `fetch` uses `cache: "no-store"`. The answers are to POST requests, which neither browsers nor a CDN keep, so no caching header is missing. Input is checked: text cut to 200 characters, coordinates in range. A broken answer from OpenStreetMap ends in the 502.
- `fromThisSite` lets a request without `Sec-Fetch-Site` pass, as its comment says, so a script outside a browser can use both routes. The rate limit in Vercel's firewall that would stop heavy use is on the README's list before launch.
- The search prefers Philadelphia (`PHILADELPHIA_VIEWBOX`), although the map opens on the whole country. The README describes the app as one for Philadelphia, so I take this as intended.
- Text from people and from OpenStreetMap reaches markers only as text or attributes, never as markup.
- Clean-up after leaving the map: the two time limits of the vector map keep running for up to 15 seconds, but `fallBack` checks `cancelled` first.
- Order of answers: a pin check, a search result and a flight that finish late don't overwrite a newer one in this area (`placeSeq` and `isCurrent` in `map-app.tsx`, `cancelled` in `sightings-map.tsx`). The late answers that do cause trouble are in area 2 (2.6, 2.7, 2.8 and 2.17).

## For other areas (area 3)

- Area 1: `app/layout.tsx:8` loads `leaflet.css` (3.5 KB compressed) for the terms screen. It belongs with the map's code.
- Area 1: 3.10 applies to every file that will load later. The build's loader never asks twice for a file that failed, so a plain "try again" around `import()` can't work; only a reload can.
- Area 2: 2.4 (moves asked for before Leaflet has loaded are dropped without a word: `showPoint`, `showPoints`, `centerOn`, `focusSpot` in `sightings-map.tsx:176, 188, 197, 225`) belongs to both areas. I traced it separately and it is right. It is rare today, but 3.4, 3.5 and 3.7 change the order in which files arrive, so do 2.4 before or with them. A second way to see it: open the app by tapping an alert for a sighting that is gone, and the notice shows but the map stays on the whole country, against the comment at `map-app.tsx:1459`.
- Area 2: `lib/use-live-sightings.ts:184-190` makes a new array every 15 seconds even when no pin expired. It sets off 3.2 and every list (2.22). `map-app.tsx` also renders whole after each move of the map (`onViewChange={setBounds}`, `:2135`).
- Area 2: `map-app.tsx:2122-2125` opens a group's card without setting `cardOpener`, unlike `selectSighting` (`:1442`), so closing that card never puts focus back on the cluster, against the comment at `:892` (2.10).
- Area 2: the same `loadServiceArea().then(inArea => inArea(position)).catch(() => true)` stands at `map-app.tsx:798, 1282, 1364`.
- Area 2 and 3: what a search result looks like is written twice, as `SearchResult` (`map-app.tsx:93`) and in `api/search/route.ts:70-82`; the street lookup's answer as well (`report-form.tsx:205`, `api/reverse/route.ts:89`). One exported type each would keep them the same.
- Area 4: `report-form.tsx:39` and `map-app.tsx:72` import `shortPlaceName` from `map-pins.ts`, which is otherwise only about drawing markers.
- Area 7: one square outside the grid makes `checkCells` (`app/actions/push.ts:146-154`) refuse the whole list, and `syncServer` (`lib/alerts/client.ts:486-507`) then answers "failed" each time without telling the person. 3.14 is the one way I found to get such a square.
- Area 8: `.pin` (`globals.css:1129`) has a `drop-shadow` filter on every pin, up to 200 at once. Worth measuring while the map is dragged; the look must stay.
- Measuring: `measure-speed.mjs` blocks CARTO, so it never sees MapLibre reading a style, `readableLabels` (3.8) or tiles being drawn. The blocked time on a real phone is higher than its number.

## Read (area 3)
In full, by both agents:
- `app/_components/sightings-map.tsx`, 881 lines
- `app/_components/map-pins.ts`, 180 lines
- `app/_components/leaflet.ts`, 172 lines
- `lib/pinnable.ts`, 768 lines
- `lib/service-area.ts`, 37 lines
- `lib/service-area-shape.ts`, 152 lines
- `lib/geo.ts`, 26 lines
- `app/api/search/route.ts`, 91 lines
- `app/api/reverse/route.ts`, 101 lines
- `lib/same-origin.ts`, 10 lines

Not opened, as the brief asks: `lib/service-area.json` (one line, 293 KB, 95 KB compressed). By script: TopoJSON with 50 arcs and 30,885 points; `area` has 46 polygons, `american_samoa` 4.

Also read, not part of this area: `lib/use-live-sightings.ts`, `lib/use-my-position.ts` and `lib/push-cells.ts` in full, and parts of `map-app.tsx`, `report-form.tsx`, `lib/device-storage.ts`, `lib/alerts/client.ts`, `app/actions/push.ts`, `lib/turnstile.ts`, `proxy.ts`, `globals.css`, the scripts, `README.md`, the documents and Leaflet's source, by searching.

# Area 4: Reports and photos

### 4.1 Covers drawn on one photo are lost when another photo finishes loading, and the face is posted
- Group: C (privacy, please first). Stage: 1 or 2 (no style, no text). Risk: low. Effort: small. Recommend: yes.
- How often: in normal use, when a second photo is added while the first is being covered. Fixed: `aa70ce4`.
- Where: `app/_components/photo-picker.tsx:153-180` (`choose`), `:134-147` (`show`), `:288-290` (the tile's `onClick`), `:359-360` (`<PhotoCover key={viewer.seq}`)
- Problem: when a chosen file is ready, `choose` always calls `show(added…)`, and `show` ends in `setViewer({ original, … seq: ++seq.current })`, also when a photo is already open large. The new `seq` is a new `key`, so React throws the open `PhotoCover` away. Its covers live only in its own state and are handed over only by the dialog's `close` event (`onDone`), which never comes when the dialog is removed. The tiles can be opened while a photo is being prepared, because they are only stopped by `if (!busy)`, and `busy` means posting or waiting, not `preparing`. Steps: add photo A, Done. Tap "+" and choose a large photo B. While it says "Preparing photo…", tap A's tile and cover a face. B becomes ready and the screen jumps to B. Done, Post. A is sent uncovered. The only sign is A's small tile, which still shows the face. A's blob: address (`viewer.shown`) is not released either.
  It needs no lucky moment: everything drawn on A before B is ready is lost, and nothing says so. Pressing Done on A just as B arrives has two more results. The press can land on the "Done" of B, which has just opened, so B closes unseen and A loses its cover too. Or, on a slow phone, `closed` (`:226-235`) still has the old `viewer` and sets it to null after `show` has opened B. A is covered then, but B is in the report without ever having been shown large, against the rule at `:223` ("so none is sent without being seen").
  Seen in a browser, at 390x844 and 1280x800, by two of us: the face was visible in the photo the stand-in had stored, and the notice said "Sighting posted. Everyone can see it now." Also with nothing held back: 3 of 3 runs with two 12-megapixel photos and the processor slowed 6 times.
- Fix: when a photo is open, put the new ones behind it (`queue: [...open.queue, ...added.map((photo) => photo.original)]`) instead of replacing it. "Done" then reads "Next photo", as it already does for a queue. Whether one is open must be read at that moment: `viewer` inside `choose` is the one from when the files were chosen. `closed` and `remove` have the same weakness, so keep the open photo and its queue in a ref that is written in the same step as the state, and let all three read that. Make the blob: address outside a state updater. Tried in a scratch copy, without the ref: A kept its cover, the button read "Next photo", and B was shown after it, in 6 timings.
- Checks: `photo-flows.mjs` drives this code, but chooses files only while no photo is open. Add: open photo 1, set a second file, cover photo 1 before the second is ready (hold `toBlob` in the page), then close, and look at photo 1's covers and at the stored photo's pixels. Also press Done in the same moment as the second becomes ready: it must still be shown large.

### 4.2 A cover that has just been painted can be replaced by the uncovered photo again
- Group: C (privacy). Stage: 1 or 2, with 4.1. Risk: low. Effort: small. Recommend: yes.
- How often: really rare. Never in 14 tries with nothing forced. Fixed (approved, before the owner's rule for rare problems): `24d0d22`.
- Where: `app/_components/photo-picker.tsx:174-175` (`choose`: `const list = [...latest.current, ...added]; onChange(list)`) and `:242, 247` (`remove`: `const list = photos.filter(…); onChange(list)`), against `:216-218` (`cover`: `pending.current.delete(original)`, then `onChange((list) => list.map(…))`)
- Problem: `cover` swaps the covered copy in with an update that builds on the newest list. `choose` and `remove` send a whole list made from an older one: `latest.current` is only brought up to date in an effect after the next draw (`:78-80`), and `photos` is the list of the last draw. When a cover is finished and, before React has drawn that, another photo becomes ready (or is removed), the old list wins. The photo is back to its uncovered copy, its entry in `pending` is already gone, so nothing repairs it, and it is sent uncovered. Steps: cover photo A and press Done while photo B is still being prepared; or choose A and B together, cover A, "Next photo", and press "Remove this photo" on B just as A is finished. "Previous" at that same moment opens A large without its covers (`show` looks in the old list, `:137, 144`), and closing it then takes the covers off. All of these need two things to finish within the same few milliseconds, more on a slow phone. Rare, but before posting only the small tile shows it: it shows the face again, or a broken picture, because the old list points to an address that is already released.
  Seen in a browser, with the two moments forced together: the stored photo showed the face when they were 0 ms apart at full speed, and up to 10 ms apart with the processor slowed 4 or 6 times. With 20 ms between them it was covered. It never happened in 14 tries with nothing forced.
- Fix: `onChange((list) => [...list, ...added])` and `onChange((list) => list.filter((other) => other.original !== viewer.original))`; give `show` the photos it needs directly. For "Previous": drop line 216, so `pending` keeps the newest covers of each photo. The other uses of `pending` work the same with the entry still there; correct its comment at line 74. Tried in a scratch copy: covered in all the cases above.
- Checks: none for this moment. `photo-flows.mjs` covers the ordinary way.

### 4.3 "Post sighting" pressed at the moment a photo closes sends it without its new covers
- Group: C (privacy). Stage: 1 or 2, with 4.1. Risk: low. Effort: small (one line). Recommend: yes.
- How often: with a double press on "Done": likely on a slow phone, rare on a fast one. Fixed: `40cad7f`.
- Where: `app/_components/photo-picker.tsx:107-110` (`working = preparing || covering > 0`, reported in an effect), `app/_components/photo-viewer.tsx:34, 47` (`close()`, then `onClose`), `app/_components/report-form.tsx:322` (`if (photoWork)`), `:352` (`photos.entries()`)
- Problem: Done calls `dialog.close()`. The form is usable at once, but the covers are only handed over in the `close` event, which the browser sends as a separate task a moment later, and `photoWork` becomes true one more step later (React draws a state change made in an effect in a task of its own). A press on "Post sighting" that is handled in between finds `photoWork` false and posts `photos` as they were, uncovered. Done lies over "Post sighting": on upright phones by 94% (both the right half of the bottom row, `globals.css:7876-7879` and `4106-4112`), and with an upright photo also on tablets and desktops, by 44 to 48%. So a double tap or double click on Done does it when the device is busy and handles both in a row. On phones the safety tip catches it as long as it hasn't been answered for this report. It has been when an earlier post failed, or when "Post" was pressed while a photo was still being prepared and the photo then opened large (`checked.current` stays true). Larger screens have no such tip, so there it needs nothing but a double click.
  Seen in a browser, by two of us: Done and Post in one script step, at 1280x800 and 820x1180, and at 390x844 with the tip already answered: the stored photo showed the face each time. With real presses it depended on the time between them:
    - No wait: every time, at any speed (50 of 50 on the phone, 20 of 20 on the desktop).
    - 100 ms apart, processor slowed 4 or 6 times: 5 to 9 of 10 on the phone, 7 on the desktop, 2 on the tablet.
    - 100 ms apart at full speed: never (0 of 12).
  So it is likely on a slow device and rare on a fast one. The check at `photo-flows.mjs:540-577` is about the end of the work, not its start, and the one at `:776-800` (Done, then Post) leaves the browser time between the two.
- Fix: count the open photo as work, so there is no gap: `onWorking?.(working || (viewer !== null && access.kind === "allowed"))` in the picker, with those values among the effect's dependencies. `closed` sets the viewer to null and `covering` to 1 in the same update, so the form never hears "ready" in between. Without the `access` part, a session lost while a photo is open would leave the form on "Preparing photo…" for good, because the picker then shows nothing. Tried in a scratch copy: the report waited for the cover every time, and a session that changed meanwhile left nothing stuck. The second press still posts the report, now with the covered photo: 4.26.
- Checks: add to `photo-flows.mjs`: in one script step click Done and then "Post sighting", at 1280x800 with an upright photo, and look at the stored photo's pixels (as `cardPixel` does).

### 4.4 "Move pin" and the nearby reports still work while a report is being posted or a photo is being prepared
- Group: C. Stage: 2. Risk: low. Effort: small. Recommend: yes.
- Where: `app/_components/report-form.tsx:400` (`onClick={onMoveSpot}`), `:421` (`onShowSighting`), `:392` (`returnToSearch`), `:137-147` (the wait); `map-app.tsx:2638` (`hidden={picking === "report"}`), `:1771-1777` (`posted`), `:631-639` (`endReport`), `:2673-2676` (`onShowSighting` calls `endReport`)
- Problem: Cancel, Close, Escape and Back are held while posting ("the form stays open until it's done", `report-form.tsx:61`), but these are not. Four results:
  1. Post, then "Move pin" while it says "Posting…": the form hides and the map asks for a new spot. The report goes to the old spot all the same, and everything closes by itself. The search icon moves the pin in the same way: the form says "Pin moved back to the searched place.", and the old spot is stored.
  2. Post, then a row under "Already reported nearby?": the form closes and that card opens, while the post and its photos go on out of sight. When they are done, `posted` runs: the screen jumps to the new report's card. If the person has begun another report meanwhile, `endReport` closes that form too, and everything entered in it is lost.
  3. Post while a photo is still being covered ("Preparing photo…"), then "Move pin": the hidden form sends itself (`requestSubmit()` in the timer) while the person is choosing another spot.
  4. Choose a photo, then "Move pin" before it is ready: `show` opens the photo's dialog inside the hidden form (`.modal-layer[hidden]` is `display: none`). By the HTML standard a modal dialog makes everything outside it unusable even when it isn't drawn, so nothing on the page reacts any more: not the map, "Use this spot" or "Back to the form", and Tab reaches nothing. Nothing says why. Back brings the form back with the photo open. Escape closes only the invisible photo, which then stays in the report uncovered and was never shown large, against the same rule as in 4.1. A phone has no Escape key.
  Seen in a browser, all four, at 390x844 and 1280x800. The second report's form, with what had been typed in it, was gone 70 to 100 ms after the first report's photo was let go. The dead screen of result 4 also came with nothing held back (processor slowed 6 times).
- Fix: "Move pin" does nothing and is `aria-disabled` while `busy || waiting || photoWork`; the search icon and the nearby rows while `busy`. (During the wait for a photo a nearby row closes the form cleanly, as Cancel does.) With 4.3 done, `photoWork` also covers an open photo.
- Checks: none. Add to `photo-flows.mjs`: hold the upload, press "Move pin", then a nearby row.
- Done in stage 2. While a report is being posted, "Move pin", the search icon and the sightings under "Already reported nearby?" do nothing, as Cancel and Close; "Move pin" also while the report waits for a photo, because it would be sent from behind the map. They are `aria-disabled` and look as before. Unlike the item says, "Move pin" still works while a photo is only being prepared: since stage 1 such a photo waits until the form is back, so result 4 can't happen any more (the part `covers` checks it). Checks: `photo-flows.mjs`, new part `posting` (5 checks); 4 of them failed on the code before.

### 4.5 While its photos are being sent, your own report is shown to you as somebody else's
- Group: C. Stage: 2. Risk: low. Effort: small. Recommend: yes, as part of 2.45.
- Where: `app/_components/report-form.tsx:350-364` (`submit`), `:230-236` (`nearby`); `map-app.tsx:1771-1777` (`posted` calls `activity.addPost`), `:557-569` (the in-app notice)
- Problem: the same as 2.45. The report is on the map as soon as `postSighting` answers, but the form tells the map screen only after the last photo, and photos of up to 900 KB each take many seconds on a phone connection. Meanwhile Realtime brings the new pin. The form, still open, then shows "Already reported nearby? Confirm an existing sighting instead of posting it again." with your own report in it, without "Your post", and with location on, a notice announces a new sighting near you. Seen in a browser at both sizes, with a stand-in for the live event: the row had no "Your post", and "New sighting near you: Vehicle, 0.1 mi away." came 1.5 seconds later, while the photo was still being sent. The list is at the top of the form, so someone who has scrolled down to Post sees the notice only.
- Fix: as in 2.45 (tell the map screen the new id before the first photo). One thing 2.45 doesn't have: leave that id out of `nearby` in the form as well, because otherwise the form still asks you to confirm your own report, now marked "Your post".
- Checks: none. `alerts-flows.mjs`, part "realtime", has a stand-in for live events: use it while the first photo is held. An `online` event won't do, because it also loads the person's own posts again, so the row then says "Your post" and the check would pass without the fix.
- Done in stage 2, with 2.45.

### 4.6 A card's photos hold up votes, deleting and posting, and go on loading after the card is closed
- Group: B (when and how photos are asked for; step 2 also replaces a server action by a new address, `/api/photo`). Stage: 2. Risk: low for step 1, medium for step 2. Effort: small for step 1, medium for step 2. Recommend: step 1 yes. Step 2 only if votes still wait on the live site after that.
- Corrected after the trials: the first version said that everything waits until all photos have been downloaded (up to 13 seconds) and that closing the card changes nothing. Both were wrong.
- Where: `app/_components/sighting-photos.tsx:39-60` (up to three `loadSightingPhoto` calls at once), `app/actions/photos.ts:105-135`
- Problem: Next.js sends server actions one at a time, in one queue for the whole page (`node_modules/next/dist/client/components/app-router-instance.js:155-163`; its guide says so in `node_modules/next/dist/docs/01-app/01-getting-started/07-mutating-data.md:206`). It starts the next one when the answer to the last has begun, not when it has arrived in full (`server-action-reducer.js`: `await createFromFetch`, then `resolve(actionResult)`). So a photo holds up what comes behind it for as long as the server needs to check it and fetch it from storage, not for its download. In detail:
  - Card open: "Confirming…" stays until each photo's answer has begun, one after the other, and Delete on your own new report waits the same way. On a line of 1.6 Mbps a vote was answered 0.25 to 0.3 seconds after the press, while the three photos took 9 to 11 seconds. The stand-in answers at once; the real server and storage take longer, and that wasn't measured.
  - A photo request that gets no answer (a bad connection, slow storage) holds up everything: a vote, a post, the next card's photos.
  - Closing the card (Close, Escape or Back) frees the queue from that one request, because `useBackLayers` goes a step back in the history and Next.js then skips it (`ACTION_RESTORE`, `app-router-instance.js:143-155`). The next photo left 14 to 150 ms later. But the closed card's other photos are still asked for first, one after another, and go on downloading and sharing the connection. Choosing another card without closing the first frees nothing.
  - After such a skip two server actions can run at the same time. No harm seen, but no code should rely on their order.
  Seen in a browser, by two of us, with photo requests held back or slowed down.
- Fix, step 1: ask for the next photo only when the one before has arrived, and stop when the card is gone. A vote then waits for one photo's answer at most, and a closed card asks for nothing more. On a slow line the first photo shows sooner than today, when all three share the line and appear together, and the last one a little later.
- Fix, step 2: a route handler, `POST /api/photo`, with the pin's id and the position in the body (never in the address), the same checks as `loadSightingPhoto`, `fromThisSite` as in `app/api/reverse/route.ts:34`, and the bytes as `image/jpeg` with `Cache-Control: no-store`. Requests then never block a vote, and closing the card stops them (`AbortController`). The photo still goes through the server, and the viewer's own session still decides. `loadSightingPhoto` goes. Watch out for two things:
  - `proxy.ts` leaves `/api/` alone (its matcher, `:77`), so nothing refreshes an expired session before these requests, and three at once would each try; test that case.
  - The one rate limit planned in Vercel's firewall counts POST requests with a `Next-Action` header, about 30 a minute for one address (`docs/database-handoff.md:735`). `/api/photo` doesn't carry that header, so it would have no limit unless the rule can name the path as well.
- Also for the launch, if photos stay server actions: each photo counts towards that same limit, together with votes and reports, and again each time a card is opened. Ten openings of a card with three photos within a minute reach 30, and several people can share one address. After that a vote or report fails with "Too many tries. Wait a minute." The rule isn't set yet (`README.md:110`): choose the number with photos in mind.
- Gain: step 1: a vote or post right after opening a card waits for one photo's answer instead of three, and a closed card's photos no longer use the connection (up to 1.8 MB).
- Checks: `photo-flows.mjs` catches and replays the card's request by its `next-action` header and `"position"` (`:787-797`, `848-850`, `900-901`, `918-946`). Step 2 must change those parts, and they must still prove the same: a photo only while the pin is on the map, refused for the demo. Step 1 changes no script. Add for both: vote while a photo's answer is held back, and close the card while one is held.
- Done in stage 2. Step 1 only. A card asks for its next photo when the one before has arrived, and for nothing more once it is closed. So a vote waits for one photo's answer at most. Checks: `photo-flows.mjs`, new part `card`: a vote while the first photo's answer is held back, and a card closed while it is held back. Both failed on the code before. Step 2 (a route of its own for photos) is not done: it is only wanted if votes still wait on the live site.

### 4.7 When the answer gets lost, the report can be posted twice
- Group: B (one more question to the server after a failed request). Stage: 3. Risk: medium. Effort: medium. Recommend: yes.
- Where: `app/_components/report-form.tsx:331-346`, `lib/run-action.ts:6-12`
- Problem: `runAction` cannot tell a request that never arrived from one whose answer was lost, and answers `offline` or `rateLimited` for both. Steps: press Post, and lose the connection just after the request has left (a tunnel, a lift). The report is on the map. The form says "You're offline. Check your connection and try again." (or "Too many tries. Wait a minute.") with everything still filled in. Trying again makes a second pin on the same spot, counts twice towards the 5 an hour (`database/icepik_schema.sql:339-348`), and the photos end up on the second only. Nothing in the server action or the database notices the repeat. Seen in a browser, with the first answer dropped: the form said "Too many tries. Wait a minute.", and after the second press two reports with the same text lay on the same spot. The one hint is the form's nearby list: once the browser reports `online` again, the first report appears there as "Your post".
- Fix: without the database: after such a failure, before posting again, load the person's own posts and the sightings (requests the app already makes when it comes back online). If there is an own post that wasn't among them before the first try, on this spot and of this kind, treat it as posted and go on with the photos. Compare ids, not times, because the phone's clock can be wrong. A key per report in the database would be cleaner, but is a migration.
- Checks: none. Add to `photo-flows.mjs`: let the request reach the stand-in and drop its answer.

### 4.8 On a stalled connection the report form can't be left
- Group: B (when something counts as failed). Stage: 3. Risk: low. Effort: small. Recommend: yes, with 4.7.
- Where: `app/_components/report-form.tsx:328-363`, `:610` (`disabled={busy}`); `map-app.tsx:950` (`if (reportBusy) return`), `:2648` (Close is `disabled={reportBusy}`)
- Problem: neither the post nor a photo has a time limit, and while they run Cancel, Close, Escape and Back do nothing. That is deliberate for a normal post ("it closes by itself when it's done", `map-app.tsx:949`), but a connection that hangs without breaking (one bar of signal) leaves "Posting…" on screen for as long as the browser or the server waits. For a photo it is worse: the report is already on the map, and the person is still held. Someone standing next to what they report can only close the app. Seen in a browser: with the post held back, Close and Cancel were off, Escape and Back did nothing, and the form was still there after 35 seconds.
- Fix: after a limit (say 30 seconds for the report, 60 for a photo), stop waiting: the report as in 4.7, a photo as failed, with the existing texts. Watch out: a server action can't be cancelled, and a second try waits in the queue behind the first (4.6). Closing the form then frees the queue, so the press on Cancel would send that waiting second report. (Worked out from the code and the trials of 4.6, not played through.) So don't offer "Post sighting" again until the first try has ended, or send the report through a route handler that can be stopped.
- Checks: none.
- Since 4.4 (stage 2) "Move pin" and the sightings nearby no longer lead out of the form while a report or photo is being sent. So on a stalled connection only closing or reloading the page is left, and this item matters a little more.

### 4.9 Back closes a card together with the photo on it
- Group: C. Stage: 2. Risk: low. Effort: small. Recommend: yes.
- Where: `app/_components/sighting-photos.tsx:108-127` (no `useBackStep`, unlike `photo-cover.tsx:121` and `post-check.tsx:17`); `lib/use-back-layers.ts:80` (`BackLayer` has no card); `map-app.tsx:984` (`step.layer === dialog`), `:985-992` (`backPressed`), `:957` (`closeTop`)
- Problem: Back closes "what's on top … one layer at a time" (`lib/use-back-layers.ts:5-7`, `docs/accessibility-checklist.md:292`). A photo opened large from a card is on top, but no step is registered, so Back runs `closeTop`, which closes the card, and the photo with it. The person is back at the map. The copy of the card that shrinks into the pin (`lib/card-motion.ts:66`, `cloneNode(true)`) then also holds the open photo. From the code: this applies to Safari, Firefox and the Back button on a computer. Chrome on Android closes an open dialog itself on Back, so there it may already work.
  Seen in a browser (Chromium on a computer) at 1280x800, 390x844 and 800x1100: one Back closed both. The photo lay over the shrinking copy of the card for about a quarter of a second. And someone who presses Back twice, once for the photo and once for the card, leaves ICEPik with the second press.
- Fix: add the layer "card", live when no dialog is open and a card is, and `useBackStep("card", open !== null, close)` in `sighting-photos.tsx`, closing through the dialog (`PhotoViewer` already takes a `ref`) so that focus returns to the thumbnail.
- Checks: none; `photo-flows.mjs:832-838` checks Escape on the card's photo only. Add Back next to it, as `:763` does for the form.
- Done in stage 2. Back closes a card's large photo, focus goes back to its button, and only the next Back closes the card. The photo's dialog itself (`photo-viewer.tsx`) now says that Back closes it, for the card and the report form alike, instead of a line in each of the two: so Back is never caught by a photo that has gone in another way. Checks: `photo-flows.mjs`, part `card`, at 1280x800 and 390x844 (6 checks); all failed on the code before, where the second Back left ICEPik.

### 4.10 A photo that fails half-way hides the next one, and its answer is not checked
- Group: C for the server action, B for the database part. Stage: 3. Risk: low. Effort: small. Recommend: yes for the server action; the SQL line with the next migration.
- How often: really rare in normal use. Approved before the owner's rule for rare problems, and asked again: leave it (24 December 2026).
- Where: `app/actions/photos.ts:92-97`; `database/icepik_schema.sql:1248` (`count(*) + 1`), `:1266-1281` (`photo_uploaded`), `:1307` (`p.position = photo_position`); `app/_components/sighting-photos.tsx:42`
- Problem: a place (1 to 3) is reserved, the file is stored, then the photo is marked ready. If the last call fails, line 97 returns `generic` but leaves the reserved place; if the upload fails, the result of `photo_upload_failed` is not looked at. The next photo then gets place 2 and is ready, so `photo_count` is 1, and the card asks for places 1 to `count`, that is place 1, which is never ready: "This photo couldn't be loaded." The photo at place 2 is never shown to anyone. It takes a failed call between ICEPik's server and Supabase, so it is rare. Second, line 97 tests `!data`: when the report was deleted meanwhile (from another tab), the function returns an empty row, which PostgREST sends as an object with null fields as far as I know (the stand-in sends `null`, `scripts/mock-supabase.mjs:724`). The form then takes that for the report: no card opens, and the notice says "Sighting posted. Everyone can see it now." No false pin appears, because `isActive` (`lib/sightings.ts:52-54`) leaves out a row without an expiry time.
  Seen in a browser with a scratch copy of the stand-in that can fail: two photos, the first one's last call failed: the card showed one square, "This photo couldn't be loaded.", and the good photo never. With the empty row: no card, and "Sighting posted. Everyone can see it now." That the function does return a row of empty fields was seen in Postgres 16 with the project's schema; PostgREST itself wasn't tried.
- Fix: in the action, on `readyError` also call `photo_upload_failed`, and test `!data?.id`. That function leaves a photo that is already marked ready alone, so calling it is safe when only the answer was lost, and the hourly cleanup removes the file. In the database, let `sighting_photo` take the n-th ready photo (`where p.sighting_id = target_sighting_id and p.ready order by p.position offset photo_position - 1 limit 1`), which makes gaps harmless.
- Checks: none; `mock-supabase.mjs` needs a switch that makes `photo_uploaded` fail once (about ten lines, tried in the scratch copy).

### 4.11 The server's clean-up of a JPEG stops at the image data
- Group: B (hand-made files are stored differently, and a broken one may be refused that is taken today). Stage: 3. Risk: low. Effort: small. Recommend: yes, low priority.
- Where: `lib/jpeg.ts:56-69` (`cleanJpeg`: "The rest is the image data", `kept.push(rest)`)
- Problem: everything after the first start-of-scan marker is kept as it is. `cleanJpeg` was run on small made-up files by both agents and by me: EXIF before the image data is removed, but EXIF between two scans of a progressive JPEG, and a whole second JPEG with its own EXIF after the end of the first, both stay, and the browser still shows such a file. Some phones do append a second picture to theirs. `app/actions/photos.ts:8-10` and `PLAN.md:249-251` say a hand-made request stores no EXIF or GPS. Photos sent by the app are not affected: the browser draws them anew, and that file has neither. So only somebody who sends their own file past the app is concerned, and only with their own data.
- Fix: walk the image data too: skip `FF 00` and `FF D0` to `FF D7`, handle further segments as before the scan, stop at the first end-of-image marker and drop what follows. Keep refusing a file whose last two bytes are not the end marker, as today.
- Checks: `photo-flows.mjs:870-875` sends a hand-made JPEG with EXIF; add these two, and let `jpegSummary` in `scripts/mock-supabase.mjs:631-653` look past the image data.

### 4.12 While a report is posted, focus and the progress words are lost
- Group: C. Stage: 3 (or 2 with 4.4). Risk: low. Effort: small. Recommend: yes.
- Where: `app/_components/report-form.tsx:613` (`disabled={busy || waiting}`), `:610`, `:614-620`; `app/_components/post-check.tsx:42` (`onClick={onPost}`)
- Problem: a button that becomes `disabled` loses focus. The rule for the card is written down in `docs/accessibility-checklist.md:226`: "While busy, buttons are `aria-disabled` instead of `disabled`, so a focused button keeps focus". The report form doesn't follow it. The words "Posting…" and "Adding photo 2 of 3…" are only the label of that disabled button, so a screen reader says nothing for as long as posting takes, and after a failure focus is on the page and not in the form. On phones the safety tip adds to it: "Post" there removes the dialog without closing it (`close()` is what puts focus back), so focus is gone already.
  Seen in a browser: focus was on the page 50 to 80 ms after Post on the desktop, and at once after "Post" in the tip on the phone. It stayed there while posting and after a failure, and no live region held the progress words. The error itself is announced (`role="alert"`).
- Fix: `aria-disabled={busy || waiting || undefined}` on the submit button, and `if (busy) return` in `submit`, after `event.preventDefault()` (`:305`): a return before that line lets the browser send the form itself, and the page reloads with the chosen kind in its address (tried). Not `if (busy || waiting)`: the wait for a photo ends with `requestSubmit()` in the same step as `setWaiting(false)` (`:142-145`), so `submit` still sees `waiting` true there and the report would never be sent. A second press while waiting only sets `waiting` again. `.primary-button[aria-disabled="true"]` looks like the disabled button (`globals.css:1570` and `2616`; compare the pictures). In `PostCheck`, close the dialog and call `onPost` from its `close` event, as `photo-cover.tsx` does with `ending`. Focus then stays on the button, whose changing label is read.
- Checks: `a11y-audit.mjs` can't see it. `photo-flows.mjs` presses `.report-submit` (part "ready" covers the wait); add one line about focus after a failed post.

### 4.13 "Preparing photo…" sits inside an area marked as busy, so screen readers may never say it
- Group: C. Stage: 3. Risk: low. Effort: small. Recommend: yes.
- Where: `app/_components/photo-picker.tsx:267` (`aria-busy={working || undefined}` on the section) and `:350-352` (`role="status"` inside it)
- Problem: `aria-busy` tells a screen reader that it may hold back changes in that part until it is over. The status text appears in the same moment as `aria-busy`, and is emptied in the moment it ends, so a screen reader that follows this has nothing left to say. (From the ARIA standard; not tried with a screen reader.)
- Fix: take `aria-busy` off the section and use a `data-busy` attribute instead. No style depends on it. `scripts/photo-flows.mjs` waits for `.photo-section[aria-busy]` in three places (`:394`, `:401`, `:556-566`) and must change with it; it still checks the same thing.
- Checks: `photo-flows.mjs`, after that change.

### 4.14 Messages stay after the mistake is corrected
- Group: C. Stage: 3. Risk: low. Effort: small. Recommend: yes.
- Where: `app/_components/report-form.tsx:456` (`onChange={() => setCategory(option)}`), `:455` (`aria-invalid`), `:495`, `:517`; `app/_components/sighting-card.tsx:485` (Cancel) with `:495-499`
- Problem: post without choosing a kind: "Choose what you saw." Choose one: the message stays, and all five choices are still announced as invalid, until the next press on Post. The same for the counts message (there the box itself stops being marked). On the card: Delete fails, Cancel: the error stays under "Delete this sighting". Seen in a browser at both sizes.
- Fix: clear `message` and `problem` when the field they are about changes; clear the card's message on Cancel.
- Checks: none (the state `report-error` in `scripts/lib/app-states.mjs` shows the message only as it appears).

### 4.15 A count the browser can't read is posted as "Not sure"
- Group: C. Stage: 3. Risk: low. Effort: small. Recommend: yes.
- Where: `app/_components/report-form.tsx:78-82` (`parseCount`), `:478-496`, `:500-518`
- Problem: a number box gives `""` for text that isn't a number, while the text stays visible in it. `parseCount("")` means "not sure". So "5-10", a lone "-" or "1e" is posted without a count and without a word, although the box still shows it. Browsers that filter letters out of number boxes still let digits, "-", "+", "." and "e" through. Seen in a browser: "5-10", "-", "1e" and "10+" were each posted without a message and stored as "not sure". Phones show a number pad, so this is mostly a matter of computers.
- Fix: in `submit`, treat a count box with `validity.badInput` as out of range: the existing message "Counts must be whole numbers from 0 to 99." The `aria-invalid` lines (`:485`, `:507`) must use the same test, because `parseCount` alone doesn't see it. Where Chrome drops characters while typing ("1,5" becomes 15), the box shows the changed number, so nothing is hidden there.
- Checks: none.

### 4.16 After a refused photo the next ones are still uploaded, and the reason is dropped
- Group: B (which photos are sent, and perhaps another notice). Stage: 3. Risk: low. Effort: small. Recommend: yes for not sending them; for the reason, correct PLAN.md.
- Where: `app/_components/report-form.tsx:351-364` (`else failed = true`), `:60` (`photosFailed: boolean`), `:352`; `map-app.tsx:1776`
- Problem: when the answer to one photo already says that all will be refused (`photoAccountTooNew`, `photoNeedsAccount`, `photosUnavailable`, `photoNotYours`, `photoLimit`), the form still sends the rest, up to 1.8 MB for nothing. It happens with a phone whose clock runs ahead (`photo-flows.mjs:520-536` plays this with one photo). It also sends them when the form no longer shows any: if another tab logs out and a new anonymous account begins, `photoAccess` changes, the picker shows only "To add photos, save your account", but `photos` still holds the pictures. They then travel to the server, a half-covered one uncovered, and are refused there. Nothing of them is stored or shown. Seen in a browser, with a photo open and half covered in one tab, and in the other either "Delete my account" or a log-in to an account saved minutes ago: the first tab showed no photos any more, and Post still sent both, the open one with the face visible. Both were refused, the second after the first had been. Second, `PLAN.md:277` says "If the database refuses a photo (the hour rule, say), the notice gives that reason", but the code keeps only a yes or no and always says "Sighting posted, but not all its photos could be added." The newer `docs/database-handoff.md:1024` describes what the code does.
- Fix: stop at those codes, and send no photos when `photoAccess.kind` isn't `allowed`; count them as not added all the same, so the notice still says so. For the reason, strike the sentence from PLAN.md, or show the existing text of `error.<code>` with the notice; the owner's choice.
- Checks: `photo-flows.mjs:520-536` (part "refused") reads the notice. Add a second photo there and count the uploads.

### 4.17 A photo that failed to load stays failed while the card is open
- Group: B (a request is sent again). Stage: 3. Risk: low. Effort: small. Recommend: yes, with 4.6.
- Where: `app/_components/sighting-photos.tsx:38-59` (`asked`, `{ state: "failed" }`)
- Problem: each place is asked for once. After one lost request the card says "This photo couldn't be loaded." for as long as it is open, also when the connection is back. Closing and opening the card helps, but nothing says so. The sightings themselves are loaded again on `online` (`lib/use-live-sightings.ts:163-168`). Seen in a browser: back online for 5 seconds, the sightings were loaded again, and no photo was asked for.
- Fix: ask again for failed places on the browser's `online` event. No new text.
- Checks: none.

### 4.18 Closing a card doesn't stop a vote that is still waiting for the location
- Group: B (what is sent, and when). Stage: 3. Risk: low. Effort: small. Recommend: yes.
- Where: `app/_components/sighting-card.tsx:306-327` (`vote`), `:33-46` (up to 15 seconds)
- Problem: "Confirm" first asks the phone where it is, which is quick only when the last position is less than 30 seconds old. Close the card while it says "Confirming…": when the position comes, it is still sent with the vote, and "Thanks…" appears. The comment at `:30-32` says the position is "kept in memory while this card is open". Seen in a browser: the vote left after the card was closed, and also after another card had been opened; the thanks then came over that other card.
- Fix: after `locate()`, return when the card is gone (a `mounted` ref, as `sighting-photos.tsx` has). A vote already on its way is not touched. Goes together with 2.8.
- Checks: none; no script votes.

### 4.19 The card downloads full-size photos for small squares
- Group: B (database, storage and what is sent). Stage: 3. Risk: high. Effort: large. Recommend: no, not before the pitch: the gain is real on slow connections, but it changes storage, the clean-up and the covers' code. 4.6 no longer counts as a replacement for it: it doesn't make the photos smaller.
- Where: `app/_components/sighting-photos.tsx:42-51`; `app/actions/photos.ts:132`; `app/globals.css:7313-7335` (three equal columns)
- Problem: each square on the card is about 110 px wide on a phone, but is the full photo of up to 1600 px and 900 KB, so a card costs up to 2.7 MB, each time it is opened. Right after posting, the reporter's phone downloads the photos it has just sent.
- Fix, if wanted later: the browser makes a small covered copy next to the large one, stored beside it, and the large one is loaded when the photo is opened. It needs a second file per photo in the bucket, the reservation, the clean-up and the covers' code.
- Gain: from up to 2.7 MB to roughly 60 KB for a card with three photos (an estimate).
- Checks: `photo-flows.mjs` would have to look at both files (covers, metadata, deletion).

### 4.20 Photos are drawn and packed on the main thread
- Group: A. Stage: 2. Risk: medium. Effort: small to medium. Recommend: yes, low priority. It is measured now, and a slow phone does stand still for more than 200 ms.
- Where: `lib/photos.ts:55-104` (`decode`, `encode`), used by `preparePhoto` and `coverPhoto`
- Problem: decoding is asked for in the background (`image.decode()`), but `drawImage` of a 12-megapixel photo with `imageSmoothingQuality = "high"` runs on the main thread, and browsers may decode the photo again for it. With three photos chosen at once the form can hesitate three times while the person types. Measured here, without a graphics chip, with photos of 4032x3024 and 4.8 MB: the page stands still once for each photo, for 70 to 95 ms at full speed, 300 to 430 ms with the processor slowed 4 times, and 530 to 590 ms at 6 times. Painting covers takes 50 to 130 ms.
- Fix: `createImageBitmap(file, { resizeWidth, resizeHeight, resizeQuality: "high" })`, then draw the bitmap and `close()` it. Give it the file, not the `<img>`: from an `<img>` the browser may do the same work on the main thread. (From general knowledge; the trial must show it.) The size and the way up have to be known before the call, and Safari must still open HEIC, so keep today's way as the fallback. `PLAN.md:236-239` describes today's way; correct it with the change. Compare the result's pixels, also of a rotated photo.
- Gain: about half. In a trial of only this step the longest pause went from 356-377 ms to 146-231 ms (4 times slowed) and from 545-590 to 271-291 ms (6 times). The JPEG was 265 KB instead of 251, because the browser shrinks it in another way. Not tried: Safari, rotated photos, a real phone.
- Checks: `photo-flows.mjs` (size, metadata, covers).
- Not done in stage 2. On 26 December 2026 it was tried in Safari's engine (WebKit 26.6 for Linux) with a photo of 12 megapixels, turned in each of the eight ways a phone can write down. Every photo comes out the right way up, today's way and the new one. But there the new way is no faster: today the page stands still for 178 to 257 ms (448 for the first photo), the new way for 240 to 329 ms. So iPhones would gain nothing, and the older way would have to stay as well, for HEIC. What this trial can't show: on Apple's devices the system itself opens photos, HEIC too.

### 4.21 The same code in several places
- Group: A. Stage: 3. Risk: low. Effort: small. Recommend: yes.
- Where and fix:
  - `UUID` in `app/actions/photos.ts:41`, `sightings.ts:57` and `push.ts:39`; `failure()` in `photos.ts:137-141` and `sightings.ts:180-187`, the same but for the comments. A file such as `lib/action-result.ts` with `ActionResult`, `UUID` and `failure` (a "use server" file can't export the last two).
  - `type Sighting` in `photos.ts:38` and `sightings.ts:39`, `Category` and `Vote` in `sightings.ts:40-41`, `CATEGORIES` in `sightings.ts:55`: all in `lib/sightings.ts:5-12` already (`Vote` is called `VoteType` there). 120, 280 and 99 in `sightings.ts:159, 160, 177` are `LIMITS` in `lib/sightings.ts:15`.
  - `clamp` in `lib/photos.ts:118` and `photo-cover.tsx:69`: export one.
  - The two count boxes, `report-form.tsx:476-497` and `498-519`, 22 lines each that differ in the label and the state: one small component in the same file. Do 4.15 with it.
  - 3 as the most photos: `sighting-photos.tsx:31` has it as a number, `PHOTO_LIMITS.count` exists.
  - `onKeyDown` for Escape in `photo-viewer.tsx:49-51` and `post-check.tsx:32-34` is not needed any more: `map-app.tsx:1021` leaves Escape alone while any dialog is open, and no other parent listens for it. The rest of what the two share (opening the browser's dialog, closing it) is about eight lines and not worth a helper.
  - Not worth sharing: the photo `<img>` in picker, cover and card; they differ in all but the tag. Previous and Next are shared already (`PhotoNav`).
- Checks: tsc, lint, `photo-flows.mjs` (Escape at `:621, 652, 736, 832`), `setup-flows.mjs`.

### 4.22 Small leftovers
- Group: A. Stage: 3. Risk: low. Effort: small. Recommend: yes.
- Where:
  - `lib/jpeg.ts:74-93` (`jpegMarkers`, "for checks"): nothing uses it; `mock-supabase.mjs:631-653` has its own (`jpegSummary`). Delete it and correct the comment at `:2-3` ("server actions and the checks in scripts/ use it").
  - `photo-picker.tsx:346`: the class `photo-warning` has no style and no script looks for it.
  - `lib/photos.ts:29` (`PhotoKind`) and `:32` (`sniffPhoto`), `lib/jpeg.ts:13` (`JpegInfo`), `app/actions/photos.ts:101` (`SightingPhoto`), `app/actions/sightings.ts:45` (`NewSighting`): exported, used only in their own file.
  - `report-form.tsx:238-242`: two comments for one function, and the first (Enter "does nothing here") contradicts the second (it moves to the next field).
  - `report-form.tsx:51, 58, 62` and `photo-picker.tsx:50, 53`: optional props that their only caller always gives; the `?.` on their calls can go with it.
  - `report-form.tsx:284-285` (`foldIfEmpty`): two one-time listeners are added, one fires, the other stays on the document until its own event comes (a later scroll with a finger, for example) and then runs too. Harmless today, because it only folds an empty box that has no focus; remove both when one fires.
  - `photo-picker.tsx:159`: when the form closes while several files are being prepared, the rest are still prepared and then thrown away. Stop the loop when `mounted.current` is false.
  - `lib/photos.ts:94`: a way out of `encode` that doesn't empty its canvas, unlike the others after drawing.
  - `lib/card-motion.ts:33-36, 54-57`: `transformOrigin` is cleared when the card has grown, but the last `step` runs just after that and writes it again. No effect on screen.
- Checks: tsc, lint, `photo-flows.mjs`.

### 4.23 Tapping a nearby sighting throws away the filled-in report without asking
- Group: B (a question is added). Stage: 3. Risk: low. Effort: small. Recommend: yes; the owner's choice.
- Where: `map-app.tsx:2673-2676` (`onShowSighting`: `endReport(); showSighting(id)`); `app/_components/report-form.tsx:419-436` (the rows)
- Problem: a tap on a row under "Already reported nearby?" closes the form for good. Everything typed, the photos and their covers are gone, and no way leads back. The row says nothing about that: it looks like a way to have a look ("Confirm an existing sighting instead of posting it again."). Escape, Back and reloading all ask first when something has been entered. `docs/accessibility-checklist.md:269` explains why Cancel and Close don't ask ("clear choices") and doesn't mention the rows; the comment at `map-app.tsx:629-630` only says the report is over then. Seen in a browser at both sizes, with 2 photos in the form: nothing was asked, and the next "Submit a report" opened an empty form.
- Fix: when `reportTyped.current` is true, ask the same question as Escape first, with the existing text `report.discard` ("Discard this report? What you entered won't be sent.").
- Checks: none; `report-nearby` in `scripts/lib/app-states.mjs:804` only shows the rows. Add to `photo-flows.mjs` or `setup-flows.mjs`.

### 4.24 Details are open to the browser's online spellcheck, Location is not
- Group: B (red underlines disappear from the box). Stage: 3. Risk: low. Effort: small (one attribute). Recommend: yes; the owner's choice.
- Where: `app/_components/report-form.tsx:548-558` (the details `<textarea>`), against `:528-539` (Location, `spellCheck={false}`)
- Problem: Location has spellcheck off because "some browsers' enhanced spellcheck sends the text to their servers" (comment at `:524-527`, `docs/accessibility-checklist.md:204`). The same goes for the details, where people write the most, but that box has no `spellCheck={false}`, and no document says why. Someone who has turned on the enhanced spellcheck of Chrome or Edge sends what they type there to Google or Microsoft, also when the report is never posted. Other people without that setting are not affected. (What browsers do is from the project's own comment and general knowledge, not tried.)
- Fix: `spellCheck={false}` on the textarea. The price is that nobody sees misspelled words underlined there any more.
- Checks: none.

### 4.25 A photo open from a card vanishes when the report becomes Disputed, and can open again by itself
- Group: C. Stage: 3. Risk: low. Effort: small. Recommend: yes, with 4.9; it is rare.
- How often: really rare in normal use. Approved before the owner's rule for rare problems, and asked again: leave it (24 December 2026).
- Where: `app/_components/sighting-photos.tsx:29-31` (`count` is 0 for "disputed"), `:71` (`if (!count) return null`), `:33` (`open`)
- Problem: photos of a Disputed report are hidden, which is right. But `open` keeps its value. Steps: open a photo large; votes of others make the report Disputed: the photo and the thumbnails vanish, and focus falls to the page. If a later vote changes the status back while the card is still open, the photo opens large again by itself. Seen in a browser at both sizes, with the status changed in the stand-in's answer.
- Fix: set `open` to null when `count` becomes 0. It can't be closed through the dialog as in 4.9, because `:71` takes the dialog away in the same moment. If focus was in the photo, move it to the card's close button.
- Checks: none; `mock-supabase.mjs` would have to change a pin's status while the card is open.

### 4.26 A double press on "Done" posts the report
- Group: B (a press is ignored for a moment). Stage: 1 or 2, with 4.3. Risk: low. Effort: small. Recommend: yes; the owner's choice.
- How often: every time with a double press on "Done", when a kind is chosen. Fixed: `a52eb7b`.
- Where: `app/_components/photo-viewer.tsx:34, 47`, `app/_components/report-form.tsx:304-364` (`submit`); the overlap is in 4.3
- Problem: "Done" of the large photo lies over "Post sighting". When the form is complete (a kind is chosen), the second press of a double click or double tap lands on "Post sighting" and the report goes out before the person meant it to. On phones the safety tip still stands in between, unless it was answered already. On tablets and desktops there is no tip. With 4.3 done the photo is covered, but the report is public all the same.
  Seen in a browser with an upright photo, presses on the left part of Done, 120 and 250 ms apart: the post was sent every time, at 1280x800, 820x1180 and 1440x900. With a landscape photo there is only an overlap at 1024x768 and 1180x820.
- Fix: ignore a press on "Post sighting" that comes within half a second after a photo has closed. Moving either button would be a layout change.
- Checks: `photo-flows.mjs:776-800` presses Post straight after Done and expects the report to be posted, so it has to wait half a second first. Add: a double press on Done posts nothing.

### 4.27 The message about a refused photo is out of sight, and "Remove this photo" deletes it unread
- Group: C. Stage: 3. Risk: low. Effort: small. Recommend: yes.
- Where: `app/_components/photo-picker.tsx:150-180` (`choose`), `:240-252` (`remove`, `setMessage(null)`), `:354` (the message)
- Problem: when some of the chosen files are refused ("This file can't be added. Choose a photo.", "You can add up to 3 photos. The others weren't added."), the message appears behind the first accepted photo, which opens large at once. If the person removes that photo, `remove` clears the message, so nobody was told. After Done it is there, but below the bar with Cancel and "Post sighting": nothing scrolls to it. The same when only refused files were chosen.
  Seen in a browser, by two of us: a text file alone: 4 to 13 of the message's 45 px were visible at 390x844 and 0 to 8 at 768x1024 and 1280x800, depending on how far the form was scrolled. Four photos, after closing the three that open: 0 px.
- Fix: keep the message until the last newly chosen photo has closed, show it then, and don't clear it in `remove`. When it appears, `scrollIntoView({ block: "nearest" })` (tried by hand: the whole message shows). No new text, no change of layout.
- Checks: `photo-flows.mjs` reads the message's text only. Add: it is visible, and it is still there after "Remove this photo".

### 4.28 A card that says you are too far away never looks again
- Group: C. Stage: 3. Risk: low. Effort: small. Recommend: yes.
- Where: `app/_components/sighting-card.tsx:379-384` (the sentence, without a button), `:271-304` (the check, when the card opens or the permission changes)
- Problem: with location allowed, the card measures the distance once. Steps: open the card of a sighting 1.5 km away, walk there with the card open. It still says "You need to be within 0.6 miles … You're about 1.0 mi away.", with no buttons. Closing and opening the card helps, but nothing says so. The state just above it in the code ("couldn't find your location") does have "Try again".
  Seen in a browser, by two of us, at both sizes: no change 15 to 20 seconds after the position had moved onto the pin, nor after the page came back to the front.
- Fix: measure again when the page comes back to the front, if location is allowed and the last answer was too far. The position stays in the browser, as today. Clearer, but a small change of layout that needs the owner's OK: show the existing "Try again" button under the sentence too.
- Checks: none; no script votes. Add to `photo-flows.mjs` or `setup-flows.mjs` with Playwright's own position.

### 4.29 With a clock that runs ahead, the map says there are no sightings
- Group: C (the fix may add one small request to ICEPik's own server, only when the clock is clearly wrong). Stage: 2. Risk: medium. Effort: medium. Recommend: yes, low priority: phones set their clock by themselves, so this needs a time that was set by hand and is hours ahead. But a false "No sightings in this area" is the worst wrong answer this app can give.
- How often: really rare in normal use. Approved before the owner's rule for rare problems, and asked again: leave it (24 December 2026).
- Where: `lib/sightings.ts:52-54` (`isActive`), `lib/use-live-sightings.ts:98-103, 184-190`; `map-app.tsx:1152-1160` (`onSelectedGone`)
- Problem: the database already leaves out expired sightings, and the browser filters them a second time with the device's clock. A report lasts 4 hours, so a clock 4 hours ahead hides every new one. `PLAN.md:106` accepts a wrong clock for the offer of photos only.
  Seen in a browser with the page's clock moved: 5 hours ahead all 8 pins showed (they had 6 hours left); 6.5 to 7 hours ahead there were 0 pins, "0 sightings" and "No sightings in this area". Posting with a clock 5 hours ahead: the form closed, no card opened, and the notice said "That sighting is no longer on the map.", while the report was on the map for everyone else.
- Fix: correct the clock with a time from the server and use that wherever `now` is used. That a loaded sighting looks expired already proves that the clock is wrong, but not by how much: taking off only that difference would leave it hidden still (worked out with the stand-in's sightings). The real time can come from the `created_at` of the person's own new report, or from the `Date` header of a small request to ICEPik's own server, asked only when a loaded sighting looks expired. (The header is an idea, not tried.)
- Checks: none. Add to `setup-flows.mjs`: a clock 7 hours ahead still shows the pins, and a right clock changes nothing.

### 4.30 A notice that comes while a photo is open is hidden, and its 20 seconds run out unseen
- Group: C. Stage: 2. Risk: low. Effort: small. Recommend: yes.
- Where: `map-app.tsx:470-477` (`startNoticeTimer`), `:1997-2000` (the comment: "on top of everything … so their close button works while a dialog is open"); `app/_components/photo-viewer.tsx:39`, `post-check.tsx:21` (`showModal`)
- Problem: the photo and the safety tip are the browser's own modal dialogs. Those lie above the whole page and make the rest unusable, also for screen readers. On a phone the photo covers the notice completely. On a desktop it is dimmed, and a press on its close button closes the photo instead. `docs/accessibility-checklist.md:469` says that notices show on top of everything, dialogs included. It concerns "Connection lost…" and a new sighting nearby alike.
  Seen in a browser, by two of us: photo open, connection lost, photo closed 25 seconds later: the notice was gone and had never been visible at 390x844, and at both sizes it was not in the accessibility tree while the photo was open.
- Fix: don't start the time limit while such a dialog is open (`document.querySelector("dialog[open]")`); start it when the dialog has closed, and show the message again then, as `showNotice` already does for a repeated one (`:483-488`), so that it is also announced. Making the notice a popover would not help, because a modal dialog makes those unusable too.
- Checks: none. Add to `photo-flows.mjs`: offline while a card's photo is open, close it after 25 seconds, the notice shows.
- Done in stage 2. While a photo is shown large, or the question before posting, a notice's 20 seconds don't run. One that came meanwhile is shown again when that closes, so screen readers hear it too, and then has all of its time. Checks: `photo-flows.mjs`, part `card`: without a connection while a card's photo is open (3 checks, with the 20 seconds shortened to 1.5); 2 of them failed on the code before: the notice was gone, and not read out.

### 4.31 A new cover isn't centred on the tap when the photo is small on screen
- Group: C (privacy: part of a face can stay uncovered until the person moves the square). Stage: 1 or 2, with 4.1. Risk: low. Effort: small. Recommend: yes.
- How often: every time on a phone with a wide photo. Fixed: `371a992`.
- Where: `app/_components/photo-cover.tsx:161-172` (`add`), `:138-143` (`fit`), 29 (`START`), 32 (`SMALLEST_PX`)
- Problem: the comment says "A new square centred at (x, y)". `add` works the corner out for a square of 18% of the shorter side, and `fit` then makes it at least 44 px, but keeps the corner. So everything that is added goes to the right and down. On a phone that is the usual case for a wide photo.
  Seen in a browser, by two of us, at 390x844 with a photo of 1600x900 (334x188 px on screen): 17 px to the left and above the tap, 27 px to the right and below. At 1280x800, where the square is larger than 44 px, it was centred. "+" and "−" keep the middle.
- Fix: in `add`, bring the width and height up to the smallest size first, then work out the corner.
- Checks: `photo-flows.mjs` counts and reads covers. Add: after a tap on a wide photo at 390x844 the square's middle is where the tap was.

### 4.32 The same message twice is announced only once
- Group: C. Stage: 3. Risk: low. Effort: small. Recommend: yes, low priority.
- Where: `app/_components/photo-cover.tsx:151-157` (`change`, `setSaid`), `:203` (`nudge` says nothing); `report-form.tsx:304-316, 605`
- Problem: a screen reader announces a change, not the same text again. "+" pressed three times on a cover sets "Cover 1 is bigger." three times, the arrow keys empty the line, although `docs/accessibility-checklist.md:393` says "A status line says what changed". "Post sighting" pressed again with the same mistake leaves the message as it is and focus on the button, so nothing tells that the press did anything. The app has solved this for its notices (`map-app.tsx:483-488`) and for Copy.
  Seen in a browser by watching the page change; no screen reader was used.
- Fix: empty the line and fill it again a moment later, as `showNotice` does, in both places. A text for moving a cover would be new, so it waits for the translators.
- Checks: none.

### 4.33 Photos and votes send updates that change nothing to every open map
- Group: B (database). Stage: 3, with the next migration. Risk: low. Effort: small. Recommend: yes, together with 4.10's line.
- Where: `database/icepik_schema.sql:1168-1193` (`refresh_photo_count` and its trigger), `:388-430` (`refresh_sighting_votes`)
- Problem: every insert, change or removal of a photo's row updates its sighting, also when the number of ready photos stays the same. Every update of a sighting is a live event, and today each one redraws every pin in every open app (2.22, 3.2). A report with three photos makes 6 updates, 3 of them for nothing. A first confirmation makes two updates one after the other, the counts and then the expiry time, and with more than 2 hours left the second changes nothing.
  Seen in Postgres 16 with the project's schema, by two of us. That Supabase passes unchanged updates on to the apps is assumed, not tried.
- Fix: count first and update only when the number differs. For votes, set the counts and the expiry time in one update, and skip it when nothing differs. The stored results are the same.
- Checks: none; the stand-in doesn't run the SQL.

### 4.34 On a busy phone, the end of a drag is lost when "Done" follows at once
- Group: C (privacy: the cover stays smaller, or where it was). Stage: first, with 4.1. Risk: low. Effort: small. Recommend: yes. Found on 24 December 2026 in the review of the cover fixes, so after checkpoint 1: fixed under the brief's rule for bugs found later.
- How often: really rare. Never seen without forcing it. Fixed before the owner's rule for rare problems: `d6712ac`.
- Where: `app/_components/photo-cover.tsx:113-116` (`coversRef`), `:283-303` (`onPointerMove`), `:323` (`onClose`)
- Problem: "Done" hands over `coversRef.current`, which is only filled after React has drawn. React draws a movement with less hurry than a press. While the page is busy, the browser can deliver the last movement, the release, "Done" and the photo's closing one after the other, before anything is drawn. The photo is then covered as it was before that movement.
  Seen in a browser, with that order forced: a corner dragged from 60% to 90% of the photo stayed at 60%. Never seen with nothing forced. In three other orders the movement was kept, so a first try to show it failed.
- Fix: write the covers into the ref in the same step as the state, and let every handler read the ref.
- Checks: `photo-flows.mjs`, "...and the end of the drag is kept".

### 4.35 When the account changes in another tab, covers being drawn are lost and the photo can go out without them
- Group: C (privacy). Stage: first, with 4.1. Risk: low. Effort: small. Recommend: yes. Found on 24 December 2026 in the review of the cover fixes: fixed under the brief's rule for bugs found later.
- How often: really rare. It needs a second tab that logs in to another account while a photo is open. Fixed before the owner's rule for rare problems: `3316fbf`.
- Where: `app/_components/photo-picker.tsx:104-128` (what is shown without access), `:361` (`start`), `app/_components/report-form.tsx:352` (`photos.entries()`)
- Problem: the form learns at once when another tab logs in to another account, or when the session ends. If the new account can't add photos, the picker shows its line instead of the photos, and the photo open large disappears without telling anyone its covers. The photo stays in the report as it was. Two results: "Post sighting" still sends the uncovered photo to the server, which refuses to store it. And when the first account comes back, the photo opens again without the covers, so "Done" leaves it uncovered and it is posted.
  Seen in a browser with two tabs.
- Fix: the picker remembers the covers as they are drawn and starts from them when the photo comes back. The form sends photos only while the account can add them, and otherwise says that not all photos could be added (a text that exists).
- Checks: `photo-flows.mjs`, with two tabs.

### 4.36 "Move pin" while a photo is being prepared: the photo opens out of sight and freezes the map
- Group: C (privacy: a photo can be sent without ever having been seen large). Stage: first, with 4.1. Risk: low. Effort: small. Recommend: yes. Found on 24 December 2026 in the review of the cover fixes: fixed under the brief's rule for bugs found later.
- How often: seldom, but possible in normal use: a large photo takes a second or more, and "Move pin" is on the same screen. Fixed: `ce49c72`. What is left: 4.42.
- Where: `app/_components/photo-picker.tsx:153-180` (`choose`), `app/_components/photo-viewer.tsx:37-40` (`showModal`), `app/_components/map-app.tsx:2638` (`hidden`)
- Problem: "Move pin" hides the form but keeps it. When the photo is ready, it opens inside the hidden form. The browser accepts that: nothing is to be seen, but the map, the pin and "Back to form" no longer react. Escape closes the photo nobody saw, against the rule in the code ("so none is sent without being seen"), and the report can be posted with it.
  Seen in a browser.
- Fix: the form tells the picker that it is out of sight. The photo waits, and opens when the form is back. Until then it counts as work, so the report can't be sent without it.
- Checks: `photo-flows.mjs`: the banner's button works, and the photo opens when the form is back.

### 4.37 A double press on "Next photo" closes the next photo before it was seen
- Group: B (a press is ignored for a moment, as in 4.26). Stage: first, or 2. Risk: low. Effort: small. Recommend: yes; the owner's choice. Found on 24 December 2026 in the review of the cover fixes, so not part of the answer at checkpoint 1.
- How often: every time with an ordinary double press, when two or more photos are chosen together. Fixed: `72bca80`.
- Where: `app/_components/photo-cover.tsx:436-462` (the buttons), `app/_components/photo-viewer.tsx:34`
- Problem: two photos are chosen together. "Next photo" is pressed twice. The next photo opens within one or two frames, with "Done" in the same place, so the second press closes it after a flash. It then counts as seen, and is posted without covers. The same can happen when a photo opens just as the person presses "Post sighting", because "Done" lies over it.
  Seen in a browser, at 390x844 and 1280x800, with 120 and 250 ms between the presses: every time.
  Another way in, really rare, from the third review (read in the code, not seen in a browser): "Move pin" while a photo is being prepared, then a double click on "Back to form" on a window of about 1280x800. The second click lands on "Done" of the photo that has just opened. New with 4.36; before it the photo opened out of sight. The same fix covers it.
- Fix: ignore "Done", "Next photo", "Remove this photo", Close and a press outside for half a second after a photo has opened, as 4.26 does for "Post sighting". Nothing on screen changes.
- Checks: `photo-flows.mjs`: a double press leaves the second photo open.

### 4.38 On phones, a double tap on "Remove this photo" or on the photo's X throws the whole report away
- Group: B (a press is ignored for a moment, as in 4.26). Stage: first, or 2. Risk: low. Effort: small. Recommend: yes; the owner's choice. Found on 24 December 2026 in the review of the cover fixes, so not part of the answer at checkpoint 1.
- How often: every time with an ordinary double tap, on a phone. Fixed: `cc93c09`.
- Where: `app/_components/report-form.tsx:610` (Cancel), `app/_components/map-app.tsx:2648` (the form's X), `:644-669` (`cancelReport`)
- Problem: on a phone "Remove this photo" lies over the form's "Cancel", and the photo's X over the form's X. Both close the report without asking, because they are a clear choice. The second tap of a double tap isn't one, but it lands there: the text, the photos and the covers are gone.
  Seen in a browser at 390x844, with 120 and 250 ms between the taps: every time, for both buttons. At 1280x800 the form stayed.
- Fix: let those two buttons ignore a press for half a second after a photo has closed, as 4.26 does. Nothing on screen changes.
- Checks: `photo-flows.mjs`: a double tap on each leaves the form as it was.

### 4.39 Deleting a cover while the mouse still holds it moves another cover
- Group: C. Stage: none. Risk: low. Effort: small. Recommend: no. Found in the second review of the cover fixes, 24 December 2026. It was so before.
- How often: practically impossible in normal use: the keyboard and the mouse on the same cover at the same time.
- Where: `app/_components/photo-cover.tsx` (`remove`, `undo`, `onPointerMove`)
- Problem: `remove` takes the cover out of the list, but the drag goes on with its number. That number now belongs to the next cover, which jumps to the place of the deleted one. The person sees it. Seen in a browser.
- Fix: end the drag in `remove` and `undo` (`drag.current = null`).
- Checks: none.

### 4.40 "Move pin" doesn't stop a report that waits for a cover to be painted
- Group: C. Stage: none. Risk: low. Effort: small. Recommend: no. Found in the second review of the cover fixes, 24 December 2026. It was so before.
- How often: really rare. Painting takes a fraction of a second, and "Post sighting" ignores presses for the first half second.
- Where: `app/_components/report-form.tsx` ("Move pin", and the effect that sends the waiting report)
- Problem: the report waits, the person presses "Move pin", the cover is ready, and the report is posted from behind the map: at the old spot, or at one that was tapped but not confirmed. Seen in a browser, with the painting held back. The rest of 4.4 is about "Move pin" while a report is being posted, and stays approved.
- Fix: "Move pin" stops the wait, as Cancel does.
- Checks: none.
- Fixed along the way in stage 2, by 4.4: "Move pin" does nothing while the report waits for a photo. Check: `photo-flows.mjs`, part `posting`.

### 4.41 For a moment after the account is back, a report could be sent before the form knows of the open photo
- Group: C (privacy). Stage: none. Risk: low. Effort: small. Recommend: no. Found in the second review of the cover fixes, 24 December 2026. What is left of 4.35. It was so before.
- How often: practically impossible in normal use. It needs a second tab that logs in twice while a photo is open here, and a press on "Post sighting" in the few thousandths of a second between two steps of React.
- Where: `app/_components/photo-picker.tsx` (`onWorking`, reported in an effect)
- Problem: the form is drawn with photos allowed again one step before it hears that a photo is open, so a report sent in between doesn't wait. Seen in a browser only with a script that sends the form at that moment.
- Fix: `useLayoutEffect` instead of `useEffect` there, and stop a waiting report when a photo comes on screen.
- Checks: none.

### 4.42 Escape out of "Move pin" also closes the photo that was waiting
- Group: C (privacy: the photo wasn't seen large). Stage: none, or with 4.37. Risk: low. Effort: small (one line). Recommend: yes; the owner's choice. Found in the second review of the cover fixes, 24 December 2026.
- How often: really rare. It needs a keyboard, "Move pin" in the second or so in which a photo is being prepared, and Escape instead of "Back to form". Fixed: `403a902`.
- Where: `app/_components/map-app.tsx` (`onKeyDown`)
- Problem: Escape brings the form back, the waiting photo opens at once, and the browser then uses the same key press to close it. Before 4.36 the photo was closed unseen too, and the map was frozen besides. Seen in a browser.
- Fix: `preventDefault()` for the Escape that leaves "Move pin".
- Checks: `photo-flows.mjs`, part "covers".

### 4.43 Focus on "Next" is lost when another photo gets ready
- Group: C. Stage: none, or with 4.37. Risk: low. Effort: small. Recommend: yes; the owner's choice. Found in the second review of the cover fixes, 24 December 2026. New with 4.1.
- How often: really rare. It needs two photos in the report, a third being prepared, and keyboard focus on "Next" at the moment it is ready. Fixed: `1dfd600`.
- Where: `app/_components/photo-cover.tsx` (the row with Previous and Next)
- Problem: "Next" goes, because "Next photo" takes its place, and focus goes with it. The next Tab starts at the top of the photo's window. Seen in a browser.
- Fix: move focus to "Next photo" if it was on "Next".
- Checks: `photo-flows.mjs`, part "covers".

### 4.44 A double tap on a photo's tile puts a cover on the photo
- Group: B (a press is ignored for a moment, as in 4.37). Stage: 1 (the owner approved it on 24 December 2026). Risk: low. Effort: small. Recommend: yes; the owner's choice. Found in the fourth review of the cover fixes, 24 December 2026. It was so before.
- How often: every time with a double tap on the first tile, on a phone. Nobody needs to double-tap there, but some people do it everywhere.
- Where: `app/_components/photo-cover.tsx` (`onStageClick`, and "Add cover")
- Problem: the first tap opens the photo, and the second lands on it and draws a black cover the person didn't ask for. It can be seen and undone, and nothing private is sent. If it isn't noticed, the photo is posted with a black square.
  Seen in a browser at 390x844 with a wide and an ordinary photo: on the first tile every time, on the second and third not. At 820x1180 and 1280x800 not (with an upright photo it did there too, as the review of stage 1 found). By the styles it can also happen on a tablet after a double press on "Next photo", when the next photo has another shape (not run).
- Fix: ignore a press on the photo and on "Add cover" for the same half second after it opened. A wanted tap that quick would be ignored too.
- Checks: `photo-flows.mjs`: a double tap on a tile leaves the photo without a cover.
- Done in stage 1: `onStageClick` and "Add cover" ignore a press that comes half a second or less after the photo opened, as the buttons that close it already did (`tooSoon` in `photo-cover.tsx`). New checks in `photo-flows.mjs` (`twice`): a double tap on a tile, at 1280x800 and 390x844, leaves the photo without a cover, and a press a moment later adds one. Before the fix both sizes ended with a cover: with an upright photo the second tap lands on "Add cover", also on the large screen. The review of stage 1 added 820x1180, where it lands on the photo itself. The checks that tap a photo (`tapPhoto` in `photo-flows.mjs`, `report-photo-cover` in `scripts/lib/app-states.mjs`) now wait 550 ms first.

### 4.45 A double press on "Remove this photo" can land on Previous, and the next new photo isn't seen
- Group: B. Stage: none. Risk: low. Effort: small. Recommend: no. Found in the fourth review of the cover fixes, 24 December 2026. What is left of 4.37. It was so before.
- How often: really rare. It needs a photo already in the report, two or more new ones chosen together with different shapes, a double press on "Remove this photo", and a window where the buttons happen to lie over each other (by the styles about 768x1024 and some computer sizes; never on phones).
- Where: `app/_components/photo-cover.tsx` (`onPrevious`), `photo-picker.tsx` (`closed`)
- Problem: the second press goes back to the photo before, and the new one counts as seen. Read in the code, not seen in a browser.
- Fix: a photo left by Previous within half a second stays in the queue. Ignoring the press would be simpler, but two quick presses on Previous are a normal way to go two photos back.
- Checks: none.

### 4.46 Focus on "Next" is still lost if the window wasn't active when another photo got ready
- Group: C. Stage: none. Risk: low. Effort: small. Recommend: no. Found in the fourth review of the cover fixes, 24 December 2026. What is left of 4.43.
- How often: really rare. It needs a keyboard, focus on "Next", and another window or tab in front at the moment a third photo is ready.
- Where: `app/_components/photo-viewer.tsx` (`onBlur` of Next)
- Problem: the browser says that focus left the button when the window goes to the back. Read in the code, not seen in a browser.
- Fix: don't count that when the button is still the page's `activeElement`.
- Checks: none.

### 4.47 "New sighting near you" can come up after that sighting has already gone
- Group: C. Stage: 2. Risk: low. Effort: small. Recommend: no. Found by the review of 4.30, 25 December 2026, and tried in a browser.
- How often: really rare. It needs three things together: a photo left open large, a new sighting nearby, and that sighting gone before the photo is closed.
- Problem: since 4.30 a message that comes under an open photo waits until the photo closes, and then shows for its full time. The sighting can be gone by then. Before 4.30 the message was gone after 20 seconds, unseen. "Connection lost" doesn't have this problem: it goes when the connection is back.
- Where: `lib/use-notices.ts`, `lib/alerts/nearby.ts`
- Fix, if wanted: when the photo closes, show such a message only if its sighting is still on the map.

## Looked at and left alone (area 4)

- Double posting by pressing twice: not possible. The button is disabled in the same moment, Enter in a field never sends the form, and PostCheck lies away from the button.
- Metadata in photos sent by the app: none. The file is drawn on a canvas and written anew, and the server removes what comes before the image data once more. The file's name isn't sent ("photo.jpg").
- Covers: painted over the pixels with 2 px to spare, from the uncovered copy, which is never sent once covers are painted. If painting fails, the photo is taken out of the report with a message, not sent. Only 4.1 to 4.3 get past this. The fourth result of 4.4 can leave a photo in the report that was never shown large, and 4.16 sends a half-covered one uncovered, which the server refuses.
- blob: addresses are released on every way out (tiles, card, large photo, form closed while a photo is prepared), except the one in 4.1.
- Logging: nothing in this area writes to a log except purge-photos, with fixed words and two counts.
- Server actions: every argument is checked, no user id is taken from the caller, and the secret key is used only after the database has agreed with the person's own session. `photosAvailable` tells anyone whether photos are on, which the page shows anyway.
- purge-photos: compares the secret in constant time, checks the names, 1000 files an hour at most, the rest an hour later. No problem found. `deno.json` is empty on purpose ("No package is imported").
- Answers in the wrong order: the street lookup drops an answer for an earlier spot, a photo covered twice keeps only the newest covers, and each card has its own state (`key={selected.id}`).
- The safety tip while a photo is still being prepared (phones): the photo opens on top of the tip, and after covering it and Done the tip is back. Its "Post" sends the covered photo. Seen in a browser.
- Deleting your own report that is already gone (deleted in another tab, or expired): live updates close the card first. Only while they are down does the card stay and say "You can only delete active sightings you posted."
- The card's scroll area gets its place in the Tab order from a `ResizeObserver` that watches the parts there at the start (`sighting-card.tsx:113-124`). Photos that appear later may not count until the card changes. Chrome lets the keyboard reach a scroll area by itself, and the photos in it are buttons.
- Next.js and Back: a Back press marks a running server action as discarded, but its answer still reaches the code that waits for it (`server-action-reducer.js:237`), so a post or upload isn't lost by it.
- 10 MB and HEIC outside Safari: decided in PLAN.md. The sending order (report first, then each photo once): decided in PLAN.md.
- Canvas in Tor Browser and others that block reading a canvas: the copy comes out blank or as noise. The person sees that in the large view before posting. From general knowledge; it needs a new text, so there is no item.
- "Too many tries" for every failed request: 2.19. Photos hidden for the whole visit after one failed question: 2.18. The street lookup's missing time limit: 3.11. Loading the form later: 2.27 (it names `photoAccessFor` too).

## For other areas (area 4)

- Area 2: 4.4, 4.5, 4.8, 4.9, 4.23 and 4.30 need changes in `map-app.tsx` (470-500, 631-639, 950, 984-993, 1771-1777, 2638-2676), and 4.29 in `lib/use-live-sightings.ts`, so do them before or with 2.42. 4.5 is the same as 2.45.
- Area 5: the forms in `settings-dialog.tsx` (937-940, 1056-1085, 1242-1248, 1302-1305) and `account-recovery.tsx` (406-409, 502-505, 558-561) also use `disabled` while busy, against `docs/accessibility-checklist.md:226`, so focus is lost there as in 4.12. Their calls that are server actions (password recovery, alerts) wait in the same queue as a card's photos (4.6).
- Area 7: `secretMatches`, `digest`, `readConfig` and `reply` exist in both `supabase/functions/purge-photos/index.ts:58-96` and `supabase/functions/push-sightings/index.ts` (101, 143, 182, 189). Each function is deployed alone, so sharing them may not be worth it. `app/actions/push.ts:39` has the third `UUID`.
- Area 9: `sighting_photo` with gaps (4.10); `photo_uploaded` returns an empty row when the photo is gone; 4.33. The planned rate limit and photos: 4.6. `docs/database-handoff.md`, from line 185, holds a whole copy of `app/actions/sightings.ts` that no longer matches it: it returns messages instead of codes, and has no demo flag and no check of the covered area. Shorten it to a pointer to the file.
- Checks that don't exist: a lost connection while posting, voting, deleting, choosing a photo while another is open, Back on a card's photo, a double press on Done, a wrong clock.

## Read (area 4)
In full, by both agents, by the one who read it fresh, and by me:
- app/_components/report-form.tsx, 637 lines
- app/_components/sighting-card.tsx, 502
- app/_components/sighting-photos.tsx, 131
- app/_components/photo-cover.tsx, 464
- app/_components/photo-picker.tsx, 375
- app/_components/photo-viewer.tsx, 138
- app/_components/post-check.tsx, 48
- lib/photos.ts, 143
- lib/jpeg.ts, 93
- lib/card-motion.ts, 100
- app/actions/photos.ts, 141
- app/actions/sightings.ts, 187
- supabase/functions/purge-photos/index.ts, 132
- supabase/functions/purge-photos/deno.json, 3

Also in full, for context: HANDOFF.md, lib/run-action.ts, lib/use-back-layers.ts, lib/use-my-activity.ts, lib/features.ts, lib/supabase/config.ts, admin.ts and server.ts and app/api/reverse/route.ts (both agents); lib/errors.ts, lib/sightings.ts and lib/geo.ts (the first agent; the check read parts); lib/use-live-sightings.ts, proxy.ts and lib/same-origin.ts (the check). In parts, by searching: map-app.tsx, globals.css, PLAN.md, docs/, the photo part of the database schema, photo-flows.mjs, mock-supabase.mjs, app-states.mjs, messages/en.json, and Next.js's and React's own code.

Not opened: .env files and the files the brief says never to open whole. Nothing of this area was left unread.

# Area 5: Accounts and Settings

## How this area was checked (area 5)
How this was checked: one reader read the code at commit 0b2af95, and a second opened every place named here and followed each bug step by step. I then opened the places of 5.1, 5.2, 5.3, 5.8 and 5.17 myself and tried these and 5.7 in Chromium against the stand-in database. All six happen. The other bugs come from reading only, so reproduce each one before fixing it. "Measured" means one small Node script against the installed `@supabase/auth-js` with a stubbed `fetch` (scratchpad `a5/verifier.cjs`), run by both readers with the same result. Where a point was seen in a browser, that was in area 6, and it says so.

`settings` = `app/_components/settings-dialog.tsx`, `recovery` = `app/_components/account-recovery.tsx`, `map` = `app/_components/map-app.tsx`, `setup` = `app/_components/setup-screen.tsx`.

The most serious points: 5.1 (a new recovery key can be lost without a word) and 5.2 with 5.3 ("Clear this device" can leave an account signed in). After them come 5.9, 5.10 and 5.8.

## Bugs, privacy and behavior (area 5)

### 5.1 Closing Settings while a recovery key is being made loses that key without a word
- Group: C. Stage: 2 (no style, no translators' files), with 6.2 and 6.20, where the same key is lost in two other ways. Risk: medium. Effort: small. Recommend: yes, first in this area.
- Seen in a browser: Escape 0.8 seconds after pressing Save account, with an answer that takes 2.5 seconds. Settings closed, the server made the key, and neither the key nor a notice appeared.
- Where:
  - settings:177-182: `onCloseGuard(view === "key" ? t("settings.closeWithKey") : null)`. The question is only asked once the key is on screen, not while it is being made.
  - map:756-760 `closeModal` (Close, Escape, a tap outside), 780-784 `closeSetup` (Close, Escape).
  - The work that is running then: settings:834-875 (`SaveAccount.save`), recovery:280-327 (`ForgotPassword.reset`), recovery:444-473 (`MakeRecoveryKey.make`), recovery:535-544 (`AskForRecoveryKey.make`).
- Problem: the form's own Back button is off while it works, but Close, Escape and a tap outside Settings are not. They unmount the form, the work carries on, and `onKey`/`onSaved` has nowhere to show the key, which exists only in that answer.
  - The phone's or browser's Back loses the key in two cases. In the setup, from Save account (6.20, seen in a browser). In Settings, on the question "make a recovery key?" after a log-in, because that view (`nokey`) has no Back step of its own (settings:213), so Back closes Settings. From the other views in Settings, Back only changes the view: Settings stays open and the key still appears when it is ready.
  - What is lost is that key, not the account: someone who knows the password can make another in Settings. But nothing tells them to. The key they wrote down no longer works, and Settings says "Your recovery key lets you set a new password if you forget yours". If they forget the password later, the account can't be reached any more.
- Steps: Settings > Log in > Forgot password, fill it in, press Reset password, and press Close or Escape while it works. The password is changed, the used key no longer works, the new key was never shown, and there is no message. The same with Make a new recovery key (the written-down key stops working) and Save account (saved, key never seen).
- Fix: do what the report form does (map:746-747, "While the report is being posted, Close, Escape and Back don't close it"; 950; 2648 `disabled={reportBusy}`): these forms report that they are busy, and `closeModal`, `closeSetup`, the setup's Back and the Back of `nokey` do nothing until they finish.
  - Give the wait a limit (say 30 seconds), after which closing works again: neither Supabase requests nor server actions have a time limit, so a stalled connection would trap the person, as in 4.8.
  - In `reset` the new key has already arrived when the sign-in starts (recovery:319), but it is shown only after that sign-in has ended. Give the sign-in a limit too, and show the key then with `signedIn: false`, as after a failed sign-in.
  - The `beforeunload` question (recovery:139-143) should cover the busy time as well. No text changes.
- Checks: `recovery-flows.mjs:300-308` tests closing only while the key shows. Add: Escape during a delayed reset, and during a delayed save in the setup.
- Done in stage 2: while a recovery key is being made (Save account, Forgot password, Make a new recovery key, and the question after a log-in), Close, Escape, Back and a press outside do nothing, for 30 seconds at most, and the browser asks before the page is left. After a reset the new key waits 10 seconds for the log-in at most, then shows, and Done goes to Log in. Checks: `recovery-flows.mjs` (`closing`), 9 of them failed on the code before. What is left, really rare and only read in the code: the connection hangs for longer than those 30 seconds, the person then closes the form, and the answer still comes later.

### 5.2 "Clear this device" shows the terms while an account is still signed in on the device, sometimes for 25 seconds
- Group: C (privacy). Stage: 2, together with 5.3. Risk: low to medium. Effort: small. Recommend: yes.
- Seen in a browser: the real map's account with a session that has run out, then Clear this device on /demo. The terms showed at once, and the real account's cookie was gone 25.5 seconds later.
- Where: settings:1268-1290 (`clearDevice`), `lib/supabase/client.ts:9-19, 25-35`, `proxy.ts` (`connect-src`)
- Problem: `clearDeviceStorage()` (1277) brings back the terms at once. The sessions are only removed after that: `await Promise.all([supabase.auth.signOut(…), other?.auth.signOut(…)])`, and `forgetSession` comes after both.
  - The page's own account: its cookie goes only when the server has answered the sign-out, and before that a token that has run out is renewed first. Normally that is a moment. Offline with a token that has run out it is 25 s. On a stalled connection there is no limit, although `disableAlerts` has one for exactly this (`lib/alerts/client.ts:51-53`: "Clear this device must finish on a stalled network too").
  - The other project's account (the demo's on the real map, or the reverse) can never be reached: the page's security policy allows only its own project's address. If that session's access token has run out (by default an hour after it was last renewed), auth-js tries to renew it again and again. Measured: 25.4 s, 8 tries, and the session is still stored until `forgetSession` runs. With a token that is still valid it is removed at once.
- Steps: use the map, open /demo more than an hour later, Clear this device there, and close the tab when the terms appear. The real account's cookie (400 days) is still there. The next person to open ICEPik on this device and agree is in that account. The text promises that this "signs this device out of ICEPik and its demo", and the comment at 1278-1280 says this must not happen.
- Fix: remove the cookies in the same step in which the terms come back:
  1. after `disableAlerts()`, read the own session (`getSession()`, waiting at most about 3 seconds);
  2. then, without an `await` in between: `clearDeviceStorage()`, `forgetSession(demo)`, and `forgetSession(!demo)` if `projectFor(!demo).configured` (`sessionCookieName` throws for a project without an address);
  3. then, in the background, `supabase.auth.admin.signOut(token, "local")`, the request that `signOut` sends today (the same call is in recovery:112). If step 1 got no session in time, nothing is sent and the session's row stays on the server, as today when `signOut` fails.
  A renewal that answers late can't bring the cookie back: auth-js drops it when the stored session has gone meanwhile. The other project needs no client any more, so the `shared` parameter of `createClient`, used only here, can go. Its session's row stays on the server, as it does today. This needs 5.3's fix in the same change, because auth-js's own removal of the "code-verifier" cookies no longer runs.
- Checks: `setup-flows.mjs:414-419` and `alerts-flows.mjs:1048-1088` clear the device but don't look at cookies. Add: no `sb-` cookie is left at the moment the terms show, with an expired session of the other project, and with the sign-out request held back.
- Done in stage 2, as described. The cookies of both accounts go in the same step in which the terms come, after waiting 3 seconds at most. Requests that are still open are dropped then (`window.stop()`), so no late answer brings a cookie back. Checks: `recovery-flows.mjs` (`clear`): 6 of its 13 failed on the code before.
- Found by the stage's review and fixed: signing out also told the connection for live updates that nobody is signed in, and dropping the cookies directly doesn't. So whoever agreed next on the same page connected with the old account's token first, until their own was there. Nobody was signed in to the old account, and nothing showed it. This never was on the live site. Now every tab looks again who is signed in when its map goes away (`lib/use-live-sightings.ts`). Checks: `recovery-flows.mjs` (`clear`), for one tab and for two; both failed on the build before.

### 5.3 Saving an account leaves three "code-verifier" cookies, and the clean-up misses two
- Group: C. Stage: 2, with 5.2 (whose fix makes this one necessary). Risk: low. Effort: small. Recommend: yes.
- Seen in a browser: one cookie before saving, four after.
- Where: settings:851 (`updateUser({ email, … })`), `lib/supabase/client.ts:31`
- Problem: `@supabase/ssr` always uses the PKCE flow, so `updateUser` with an email stores a verifier for a confirmation link that ICEPik never sends (confirming emails is off, `docs/database-handoff.md:27`). Measured: after a successful save these stay: `<name>-flow-<id>-code-verifier`, `<name>-flows-code-verifier`, `<name>-code-verifier`. They last up to 400 days and go along with every request to ICEPik. A normal sign-out removes them. `forgetSession`, for when signing out fails, deletes `name`, `name.N` and `` `${name}-code-verifier` `` only. The other two stay and show that an account was saved in this browser.
- Fix: in `forgetSession` delete every cookie that is `name` or starts with `name.` or `name-`. The two projects' names (`sb-<ref>-auth-token`, `sb-icepik-demo-auth-token`) don't start alike. Removing them right after a save is optional.
- Checks: none. The new check for 5.2 (no `sb-` cookie left) covers it.
- Done in stage 2: when an account can't be signed out, "Clear this device" deletes all of its cookies, also the two that stayed after Save account. Check: `recovery-flows.mjs` (`clear`), which failed on the code before. Since 5.2 the cookies are always deleted that way.

### 5.4 Log in and Forgot password leave the replaced session, with its IP address, on the server
- Group: B (one more request to Supabase). Stage: 3. Risk: low. Effort: small. Recommend: yes.
- Where: settings:985-989 (`logIn`), recovery:319-323 (`reset`)
- Problem: both call `signInWithPassword` directly. Save, Make a new key and Delete end the session they replace, "so its IP address and browser don't stay on the server" (recovery:96-100). `docs/database-handoff.md:1091` lists this among the known gaps and names those three as the flows that end it. The policy says it openly (`policy.privacy.providers` in `messages/en.json`: "Logging in to another account on this device can leave the earlier session behind."). So nothing is broken; it is a gap that can be closed.
- Fix: use `signInWithPasswordAgain` (recovery:101-114) in both. In `reset`, don't let the new key wait for the extra request. The policy's "can leave" stays true (the sign-out can fail), so its text needs no change. The note in `docs/database-handoff.md` does.
- Checks: `recovery-flows.mjs` covers both flows; it doesn't look for the sign-out.

### 5.5 `recovery-flows.mjs` can type into the wrong field and then stop
- Group: A (script only). Stage: 1, because the later stages rely on this check. Risk: low. Effort: small. Recommend: yes.
- Where: `scripts/recovery-flows.mjs:161-175` (`formError`); every field filled in straight after it: 322-325, 341-353, 371-374, 429-436
- Problem: the baseline run stopped once after "A key in the wrong form is caught before sending", with a 30 s timeout waiting for the new key; the second run passed 47 of 47. The likely cause is a race, **not reproduced**. That step is refused in the browser itself, where `focusInvalid` (`lib/focus.ts:26-37`) focuses and selects the key field one frame later. The message can be on the page before that, so the script starts filling in fields. Playwright's `fill` focuses a field and inserts the text in two separate steps, and the second goes to whatever has focus. If that frame falls between them, a password lands in the key field and the form is refused again. A person can't type within one frame, so the app is not at fault.
- Fix: in `formError`, wait two animation frames after the message has been seen. (Waiting for a marked field to have focus is not safe: after an answer from the server that focus may never come, see 5.6.) Also print the form's message when waiting for the key times out, so the next failure explains itself.
- Checks: is itself the check. Run it several times on a busy machine.
- Done in stage 1, 24 December 2026: `formError` waits two frames, and a missing key now ends with what the form says. The cause is now seen: with the machine busy, one run in nine stopped as described, and repeating only that step (a refused key, then every field filled again), 2 of 324 times a text went into the wrong field with the old wait and 0 of 432 with the new one.

### 5.6 After an answer from the server, focus may not move to the field with the mistake
- Group: C. Stage: 3. Risk: low. Effort: small. Recommend: yes, together with 5.7. Possible from the code, not seen.
- Where: `lib/focus.ts:26-37`, called after an `await` at settings:862, 995, 1147 and recovery:313, 462
- Problem: `focusInvalid` waits one frame "so the error's aria-invalid is on the page first". That holds for a check inside the submit event. After an `await`, React renders in a later task, which can come after that frame. Then no field is marked yet and focus moves nowhere. `docs/accessibility-checklist.md:234` promises "Errors send the cursor to the field", also for a wrong login.
- Fix: move focus from an effect that runs when the message has rendered.
- Checks: `recovery-flows.mjs` could test focus after "That password is wrong."; today it doesn't.

### 5.7 Buttons switched off while a form works drop the keyboard's focus
- Group: C. Stage: 3. Risk: low. Effort: small. Recommend: yes. The same as 4.12 in the report form.
- Seen in a browser: Save account pressed with Enter on the button while the request fails: focus was on the page afterwards.
- Where: settings:937, 940, 1056, 1079, 1085, 1242, 1248, 1302, 1305; recovery:406, 409, 502, 505, 558, 561
- Problem: `disabled={busy …}`. When the button itself has focus (reached with Tab, or clicked), pressing it switches it off, and focus falls to the page. (Enter in the password field keeps focus there.) If the answer marks no field (offline, too many tries, security check failed, "Something went wrong"), nothing brings focus back. The project's rule, written for the sighting card in `docs/accessibility-checklist.md:226`: "While busy, buttons are `aria-disabled` instead of `disabled`, so a focused button keeps focus".
- Fix: `aria-disabled` plus an early return in the handler, after `event.preventDefault()`, since a submit button that is only `aria-disabled` still submits. The styles exist (`globals.css:1570-1572, 2616-2621`). `!captcha.ready` has to change with it: the security check is reset after each try, which switches the button off again.
- `scripts/recovery-flows.mjs:251, 485` and `scripts/photo-flows.mjs:358` wait for `button[type="submit"]:not([disabled])` and must change too.
- Checks: `a11y-audit.mjs` can't see lost focus. Add it to `recovery-flows.mjs`.

### 5.8 A log-in or deletion that ends late closes whatever dialog is open by then
- Group: C. Stage: 2, with 5.1 and 6.20. Risk: low. Effort: small. Recommend: yes.
- Seen in a browser: Know Your Rights closed by itself when the slow log-in ended.
- Where: settings:1003-1004 (`logIn`), 1167-1168 (`DeleteAccount`), map:1961 `onClose: () => setModal(null)`; in the setup, setup:181-194 (`onExit`)
- Problem: the form's function goes on after the form has gone, and `onClose()` closes any dialog.
- Steps: press Log in, close Settings while it works, open Know Your Rights. It closes by itself when the log-in ends. In the setup: press Back while the log-in runs and go on; when it ends, the setup jumps to the Location step (6.20, seen in a browser).
- Fix: in `logIn` and `deleteAccount`, call `onClose()` only if the form is still on screen (a ref that an effect sets and its clean-up clears). The notice "Logged in as …" or "Your account was deleted…" still shows. Blocking Close while busy, as in 5.1, would do it too, but isn't needed here, because nothing is lost.
- Checks: none. Add: a held-back log-in, close, open another dialog, let it go.
- Done in stage 2: a log-in or a deletion that ends after its form has gone shows its notice and closes nothing. A late log-in to an account without a recovery key said nothing before; now it shows the notice too. Checks: `recovery-flows.mjs` (`late`), 4 of them failed on the code before.

### 5.9 When the answer to a reset, save, new key or deletion gets lost, the person is told the wrong thing
- Group: B. Stage: 3. Risk: medium. Effort: medium. Recommend: yes. Related: 4.7 and 2.19.
- Where: recovery:301-315 (`reset`), 466-470 (`make`), settings:851-864 (`save`), 1156-1161 (`deleteAccount`), `app/actions/recovery.ts:133-142`
- Problem: each of these changes something on the server and then relies on the answer arriving.
  - Reset: the password is changed and the key replaced, then the connection drops. `runAction` answers "offline" or "too many tries". Trying again with the same key says "That username and recovery key don't match.", because that key has been used. The new password does work, and nobody says so. The new key is lost.
  - In the action: if the first `replace_recovery_key` worked but its answer was lost and the second fails, the message says "Reset again with the same key to get one." That key no longer works.
  - Save: the account is saved but the answer was lost. Pressing Save again gets `current_password_required`, shown as "Your current password is wrong." in a form that has no such field.
  - Make a new recovery key: the key is replaced, the form says "Something went wrong", and the key the person wrote down no longer works.
  - Delete account: the account is gone but the form says "Something went wrong". For a saved account, trying again says "That password is wrong." Turning alerts off and signing out come after this point (1162-1166), so neither happens: alerts stay on for a deleted account.
- Fix: treat "no answer from the server" as its own case. Reset and save: try signing in with the new password (this needs a fresh security check); if it works, go on and make a key. New key: say that the old one may no longer work and offer to make another (needs a text). Delete: ask the server whether the account still exists (`getUser`), and if not, finish as after a success.
- Checks: none. `mock-supabase.mjs` would need a way to do the work and drop the answer.

### 5.10 A phone signed out by a reset elsewhere quietly gets a new, empty account
- Group: B (needs a text). Stage: 3. Risk: low. Effort: small to medium. Recommend: yes.
- Where: map:445-449 (`onAuthStateChange`, `setUser(session?.user ?? null)`), `app/_components/account-starter.tsx:46-73`, `lib/supabase/proxy.ts`
- Problem: a password reset ends every session. On the other phone the session's next renewal is refused, `user` becomes null, `AccountStarter` finds no session and creates an anonymous account. "Setting up your anonymous account…" shows for a moment; nothing says that the person was logged out, so they post and vote from another account. `docs/database-handoff.md:1096` counts on the opposite: "every session ends instead, so the owner notices".
- Fix: when a saved account's session ends without the person having asked for it, show a notice with a way to Log in. This works while the page is open. When ICEPik is opened afresh, the server's renewal (`lib/supabase/proxy.ts`) has already removed the cookies, so the browser can't know that there was a saved account; covering that needs a mark kept on the device, and with it a change of the policy.
- Checks: none.

### 5.11 After "Just view the map", the app keeps saying that the account "is still being set up"
- Group: B (the sign-up is sent at another moment than today). Stage: 3. Risk: low. Effort: small. Recommend: yes.
- Where: map:371, 1491, 2790-2796; settings:442, 532, 540, 797; profile-menu.tsx:128; sighting-card.tsx:228
- Problem: "Just view the map" is offered only when setting up the account has failed. It sets `starterHidden`, which removes `AccountStarter`, so nothing is being set up any more. Settings, the profile menu and the sighting card still say "Your account is still being set up.", "Still being set up" or "Setting up…", with Save account and Delete account switched off. Only tapping Report (`setStarterHidden(false)`, map:1491) starts it again, and nothing tells the person that. Reloading the page does too.
- Fix: show the starter again when Settings' Account section is opened without an account. No new text. Not on every card: the person chose to just look at the map.
- Checks: none.

### 5.12 "Clear this device" tells a person without an account to log back in with a password
- Group: C. Stage: 3. Risk: low. Effort: small. Recommend: yes.
- Where: settings:1295 `user?.is_anonymous ? t("settings.clearIntroAnonymous") : t("settings.clearIntroSaved")`
- Problem: with `user` null (first visit offline, or the starter dismissed) it shows "You can log back in with your username and password."
- Fix: choose by `usernameOf(user)`: the saved text if there is a username, otherwise the anonymous one. For `null` that text is still not exact ("Your account isn't saved, so you won't be able to get back to it or its posts."), but it promises nothing false. A text of its own would touch `messages/`.
- Checks: none.

### 5.13 If a new profile picture can't be stored, only screen readers hear it
- Group: B (visible text). Stage: 3. Risk: low. Effort: small. Recommend: no: only a full storage gets here (blocked storage stops at the terms), and the button simply seems to do nothing. Same case as 6.8.
- Where: profile-menu.tsx:138-159 (`setStatus("error.avatarChangeBlocked")` into a `visually-hidden` line)
- Problem: the message is only in the line for screen readers; someone looking at the screen sees no change and no reason.
- Fix, if wanted: show the line when it is the error.
- Checks: none.

### 5.14 Without a connection, the account forms say "Something went wrong"
- Group: B. Stage: 3. Risk: low. Effort: small. Recommend: yes.
- Where: `lib/accounts.ts:116-118` (`default: return "generic"`), `lib/errors.ts:49-52` (`databaseErrorCode`); seen at settings:863, 996, 1148, 1160, recovery:463, 470, 541-543, account-starter.tsx:69
- Problem: a request that failed on the way has no error code, so it becomes "Something went wrong. Please try again." Forgot password, one screen further, says "You're offline. Check your connection and try again." (`lib/run-action.ts`).
- Fix: in the browser, answer `offline` when `navigator.onLine` is false and the error has no code. `authErrorCode` is called only in the browser and can do it itself. `databaseErrorCode` can't: the server actions use it as well (`app/actions/photos.ts:138`, `app/actions/sightings.ts:182`), so do it where the forms call it (settings:1160, recovery:470 and 541). The text exists.
- Checks: none.

### 5.15 The security check pushes the buttons down when it arrives, and is too wide for small phones
- Group: B (visible layout; needs the owner's OK). Stage: 3. Risk: low. Effort: small. Recommend: yes, after a look at the real check on a phone.
- Where: captcha.tsx:94-104 (`render` without `size`), globals.css:2548 (`.captcha:empty { display: none }`), 3773-3778 (the starter's box)
- Problem: the check is 300 px wide and about 65 px high. Its place is empty until Cloudflare's script answers, then the buttons under it move, possibly under a finger. `scripts/recovery-flows.mjs:250` allows for this: a click can land "while the check's widget still moves the form". Worked out from the CSS, the account card has 300 px inside at a 360 px screen and 264 px at 320 px, and the box of the first account has 264 px at 320 px too. So below 360 px the check sticks out (WCAG 1.4.10 asks for 320 px). Every check runs with the CAPTCHA off, so none sees it. Not seen on a real widget.
- Fix: keep the height free while it loads, and pass `size: "compact"` when the box is under 300 px.
- Checks: none with the CAPTCHA on.

### 5.16 If the security check's script hangs, forms stay off and the first account never gets a way out
- Group: C. Stage: 3. Risk: low. Effort: small. Recommend: yes.
- Where: captcha.tsx:44-61 (`loadTurnstile`), account-starter.tsx:87-110
- Problem: only `onload` and `onerror` end the wait. While a request neither arrives nor fails, the submit button is off with no message, until the browser itself gives up, which can take minutes. The promise is kept in `loading`, so going back and opening the form again waits for the same request. On a first visit it is worse: the box says "Setting up your anonymous account…" with no button at all, because "Just view the map" and "Try again" come only with a message.
- Fix: a time limit that calls `fail`. Both messages exist (`error.captchaLoadFailed`, `error.captchaLoadFailedStarter`).
- Checks: none.

### 5.17 The profile menu jumps to the corner when the phone is turned
- Group: C. Stage: 3. Risk: low. Effort: small. Recommend: yes.
- Seen in a browser: at 390x844 the menu is at 12, 68. Turned to 844x390 it is at 8, 8, and its button is hidden.
- Where: profile-menu.tsx:22-43 (`placeBeside`), 69-73 (`resize`)
- Problem: the menu hangs on the button that opened it. Upright that is `.panel-settings`, on its side `.rail-settings`; the other one is `display: none`. After turning, the button's box is all zeros and the menu goes to the top left corner. When it closes, focus can't return to a hidden button.
- Fix: close the menu when its button has no box any more, and give focus to whichever of the two buttons is on screen.
- Checks: none.

### 5.24 Deleting the account leaves its emoji and a mark of the account on the phone
- Group: B (it changes what the device keeps, and when). Stage: 3. Risk: low. Effort: small. Recommend: optional.
- Where: settings:1162-1168 (`DeleteAccount`), `lib/avatar.ts:73-77` (the mark), 120-134 (saving and removing), `lib/device-storage.ts:254-256`
- Problem: `icepik.avatar-emoji` holds the emoji and `for`, 8 bytes of the hash of the account's id. Deleting the account turns alerts off and signs out, but leaves this until "Clear this device". The mark can't be turned back into the id, and the policy promises to remove the emoji only for "Clear this device", so no promise is broken.
- Fix: `saveAvatarEmoji(null)` when the account has been deleted. On /demo that touches only the demo's own key.
- Checks: none.

### 5.25 On iPhones, Safari may forget an unsaved account after 7 days
- Group: B. Stage: 3. Risk: high for the obvious fix. Effort: medium. Recommend: no. The owner, 24 December 2026: leave it, no test on an iPhone needed. Asked by area 1.
- Where: `lib/supabase/client.ts:14` (`createBrowserClient`), account-starter.tsx:66, `lib/supabase/proxy.ts`
- Problem: the browser writes the session with `document.cookie`, at sign-up and at each renewal in the page. Safari keeps cookies written by a page's script for at most 7 days, whatever date they carry (general knowledge of Safari, not tested here). The server sends the cookie itself only when it had to renew the session, that is, when a page loads more than about an hour after the last renewal; the next renewal inside the page writes it by script again. So a person who comes back after more than a week can get a new account without a word. They lose almost nothing by it: a report is on the map for 4 hours, or a little longer when people confirm it, so theirs are gone long before. Safari also clears localStorage after 7 days of use without a visit, so the terms come back too.
- Fix, if the test confirms it: the obvious one, sending the cookie again from the proxy at each page load, can overwrite a newer token written by another tab, and a reused token can end the session. It needs a design of its own. The fix for 1.10 must not drop the server's renewal.
- Checks: none possible in Chromium.

### 5.26 Two open tabs can each create an account
- Group: C. Stage: 3. Risk: low. Effort: small. Recommend: optional: the only harm is an empty account left in the database. Asked by area 1. Possible from the code, not run.
- Where: account-starter.tsx:46-73
- Problem: after agreeing (or deleting the account) with two tabs open, both ask for the session, find none and call `signInAnonymously`. The last cookie wins.
- Fix: `navigator.locks` around "is there a session? if not, sign up".
- Checks: none.

### 5.27 A sign-up that answers late can replace the account someone just logged in to
- Group: C. Stage: 3, with 5.26. Risk: low. Effort: small. Recommend: optional: rare, but confusing when it happens. Possible from the code, not run.
- Where: account-starter.tsx:60-73, settings:536 (Log in is on while there is no account), 985-1004 (`logIn`), recovery:319-323
- Problem: `signInAnonymously` stores its session when the answer comes, without looking at what is stored by then. Closing `AccountStarter` doesn't stop it.
- Steps: a first visit on a poor connection. The sign-up has been sent but not answered. Log in from the setup or from Settings. If the log-in is answered first and the sign-up after it, the sign-up's session overwrites the log-in's. The notice says "Logged in as …", but the person is in a new, empty account and posts from it. The same after a reset with a recovery key.
- Fix: let the log-in and the reset wait for a running sign-up, with the same lock as 5.26.
- Checks: none. A check would hold back the answer to the sign-up.

### 5.28 When asking about the recovery key fails, Settings speaks as if there were one
- Group: B (visible text). Stage: 3. Risk: low. Effort: small. Recommend: optional.
- Where: settings:157, 166-175 (`setHasKey(error || … ? null : data)`), 564, 572; 1000-1002 (`logIn`)
- Problem: `hasKey` null means "not known", but the text is chosen with `hasKey === false ? recoveryNone : recoveryHave`. So a saved account without a key reads "Your recovery key lets you set a new password if you forget yours." whenever the question fails (offline, say), and for a moment each time Settings opens. The comment at 165 says that such an account "is told so in Settings". Log in has the same gap: if the question fails there, the offer to make a key doesn't come.
- Fix: while it isn't known, show neither sentence, only the heading and the button. Ask again when the connection is back.
- Checks: none.
- After the review of pull request 46, 30 December 2026: when saving the account worked but making its key didn't, Settings again didn't know, and the next screens spoke of an old key that never existed. Fixed (`recovery-flows.mjs --only nokey`).

### 5.29 The stand-in ends an account that Supabase would keep, when a session is renewed twice at once
- Group: A (only `scripts/`). Stage: 1. Risk: low. Effort: small. Recommend: yes. Found by the review of stage 1, 24 December 2026, and by a check that failed by chance.
- Where: `scripts/mock-supabase.mjs` (`/auth/v1/token`).
- Problem: a page that comes without a renewed session (1.10) lets the browser and a server action renew it at the same time. The stand-in refused the second one with a 400, and the app then deleted the session: the last check of `outage` failed in 5 of 12 runs. Supabase doesn't refuse it. The token right before the one in use still works, also later, and everyone gets the session in use (its documentation on sessions says so, and so does its public source). So nobody loses an account this way. It was not tried against a real project.
- Fix: the stand-in follows the same rule.
- Checks: `recovery-flows.mjs` (`outage`): a renewal whose answer came too late, and two at once, keep the account, and after logging out no token of that login works.
- Done in stage 1: as described. The part that failed by chance then passed 18 times out of 18, and the checks of 1.27 still fail on the code before it.
  The next review found the new rule too kind in two cases, now fixed too: logging out ends every token of that login, not only the last one, and a token that is two or more renewals old ends the login after 10 seconds, as Supabase does.
- Still different from Supabase, and no check depends on it: deleting an account leaves its session, and a new password leaves the account's other sessions.

### 5.30 "Clear this device" while the sign-in service fails
- Group: C. Stage: 3. Risk: low. Effort: small. Recommend: yes, in stage 3. Found by the review of 1.29, 25 December 2026. Older than this work, but it can happen in more cases since 1.29. Tried by me too.
- How often: really rare. The session has to be renewed, the sign-in service has to fail, and the person has to clear the device in the first 25 seconds after opening ICEPik.
- Where: `app/_components/settings-dialog.tsx` (`clearDevice`).
- Problem: the first screen comes at once, but the session is forgotten only when the renewal gives up. What that can mean is with the owner.
- Fix: wait a few seconds at most, then forget the session anyway. That is what the fix of 5.2 does, so it is done there, in stage 2, with a check for this case too.
- Done in stage 2, with 5.2.

### 5.31 "Clear this device" with ICEPik open in a second tab
- Group: C. Stage: 2. Risk: low. Effort: small. Recommend: yes. Found by the review of 5.2, 25 December 2026, and tried in a browser.
- How often: really rare. A second tab has to be in the middle of a log-in, of saving an account or of a vote at that moment.
- Where: `app/_components/icepik-app.tsx`; `clearDevice` in `app/_components/settings-dialog.tsx`.
- Problem: clearing drops every open request of its own page, but not those of other tabs. Two of the three cases are older than this work; for a vote it was the other way round before 5.2. What that can mean is with the owner.
- Done in stage 2: when the terms are forgotten in one tab, the others drop their open requests too. New checks in `recovery-flows.mjs` (`clear`): both fail on the build before it.
- One case is left: a second tab that is just being loaded. Really rare; the owner decided on 26 December 2026 to leave it.

## Found by the review of pull request 46, 30 December 2026 (areas 5 to 7)

Fixed. Where a check is named, it fails without the fix:

- Alerts: after the security check couldn't load, "Turn on alerts" loads it again. Before, only unticking the box or leaving the screen helped (`recovery-flows.mjs --only security`).
- "Connection lost" waits while "You were logged out of your saved account" is on the screen. Before, it took its place, and the "Log in" button was gone (`recovery-flows.mjs --only sessions`).
- A reset without an answer: the form says to press "Reset password" again, because only that shows the new recovery key.
- Small fixes for alerts (`alerts-flows.mjs --only sync,teardown`).
- With 200% text the buttons of "You were logged out of your saved account" were off the screen on phones. They go below the text now, and at normal text size nothing moves (`recovery-flows.mjs --only sessions`). A layout change, approved by the owner on 30 December 2026.
- On the first visit on phones narrower than about 356 px, the security check covered the last language choices, and they couldn't be scrolled free. There is more room to scroll now (measured by hand at 320x568: 77 px covered before, 1 px after). A layout change, approved the same day.

Really rare, so left alone. "Seen" was tried in a browser, "read" was only found in the code:

- A new recovery key that takes longer than 30 seconds is lost when the person closes the form meanwhile (seen; see 5.1).
- "This account has no recovery key yet" can show right after saving, when the question about the key takes longer than writing the key down (seen).
- A wrong "You were logged out" after deleting the account or clearing the device. It needs a reset elsewhere, a new log-in here and a second tab, all within an hour (read).
- A second tab gets the new account without the message. It needs a reset elsewhere and two open tabs (read).
- "Don't match" or "Your current password is wrong" at the second press. It needs a lost answer, a lost question after it, and something else typed the second time (read).
- A recovery key that nobody saw. It needs an account without a key, a lost answer to making the first one, and then "Not now" (read).
- "Try again" on the security check can take 20 seconds more. It needs a first script that comes too late and a second one that hangs (read).
- Closing the account set-up message with the keyboard over Settings sends the focus to the page behind it (seen).
- On a 320x568 phone the same message covers "Save account" and "Log in" when the sign-up fails. "Just view the map" uncovers them (seen).
- "Home saved on this device." can stay after Home was removed again within 20 seconds (read).
- The same ids are in the page twice. It needs the setup open at its log-in form, a log-out elsewhere, and "Log in" pressed in the message (read).
- A second press on "Turn on alerts" waits behind a first request that still hangs (seen).
- ICEPik opened in a second tab while the first says "Turning on…" ends the first one's try (read; as 7.30).
- "Alerts stopped because this phone is no longer signed up" right after turning them off by hand. It needs two changes in a row and a slow connection (read). The same at the next open, when ICEPik was closed while it still said "Turning off…" (seen).
- An empty database called `icepik-alerts` comes back after turning alerts off. It holds nothing (read).
- No hourly refresh for a while after the phone's clock was set back (read).

## Found by the review of pull request 47, 30 December 2026 (part 4)

Fixed, each tried on a version with the problem and on one with the fix:

- The build didn't notice a change of the list in `lib/i18n/text-parts.cjs` when it started from the last build's cache, so the map could have shown a text's key for a moment after a later update. This version was right. The loader's own text is among its options now (`next.config.ts`). There is no script for it; it was built four times over the same cache, with the list changed and changed back.
- Two checks passed when they shouldn't: "Settings, Alerts: a screen reader finds no empty area" with an empty Alerts tab (`setup-flows.mjs --only focus`), and "a button of the map gets no hover colour from a tap" (`style-flows.mjs`), which couldn't fail.

Really rare or without effect, so left alone ("seen" and "read" as above):

- The language changes in another tab while the old one's dialog texts are still loading, and a dialog is opened just then. It opens once the old texts are here, in the right language (seen).
- A new version goes live between the page and its question for the map's files. The start is only slower, as before part 4 (read).
- In a later language written without spaces, the text used to know a file by could be short and stand in both parts. The start would only be slower (read).
- `scripts/i18n/check.mjs` doesn't follow `app/error.tsx` and `app/global-error.tsx`, an `import(` over two lines, a folder's `index.ts`, or a key glued together with `+`. None of these is a problem today (seen).
- `scripts/a11y-audit.mjs` drops a text without a word when it still doesn't show after scrolling. It never happened in 357 screens (read).

## After stage 3, 30 December 2026: two wishes of the owner

- **The Translate button without its key.** It could be pressed, and only then said that translation isn't set up. Now it is grey from the start, with "Translation is turned off right now." under it, and a press sends nothing. It still takes the keyboard's focus, so a screen reader says what it is and why it is off (`translate-flows.mjs`, "without a key").
- **A double click on something to press marked words:** on switches, choices, checkboxes, field names and the questions under "Know your rights", and on whatever showed up when the first click opened or closed something. Now it marks nothing (`style-flows.mjs`, fails before). All words can still be selected by dragging, by holding a finger on them or with the keyboard, because people have selected words read aloud or translated. That is why it isn't `user-select: none` (`lib/double-click.ts`).

## Speed and refactoring (area 5)

### 5.18 Settings works out the profile picture a second time and shows the grey one first
- Group: A. Stage: 3. Risk: low. Effort: small. Recommend: yes.
- Where: settings:435 (`useProfileAvatar(user)` in `ProfileCard`), map:719 (the same)
- Problem: the pattern comes from an async SHA-256 of the account id and starts as `{ kind: "generic" }`. The map screen already has it. `ProfileCard` starts again each time it is mounted, so for a moment it shows the silhouette. On phones that is each time one goes back to the list of sections.
- Fix: pass the avatar from map-app through Settings' props.
- Gain: the flash goes away; the time saved is negligible.
- Checks: `capture-layout.mjs --compare`.

### 5.19 The security check, signing in and the form's frame are written out several times
- Group: A. Stage: 3. Risk: low. Effort: small to medium. Recommend: yes, before 5.20.
- Where:
  - The check's token, reset and "broken" state: `useCaptcha` (recovery:51-75) exists, but `LogIn` (settings:962-966, 991, 1061-1072) and `DeleteAccount` (settings:1106-1110, 1143, 1218-1229) do it by hand. `account-starter.tsx` and `alerts-settings.tsx:423-434` have their own messages and can stay.
  - settings:1134-1153 repeats `signInWithPasswordAgain` (recovery:101-114).
  - settings:1003 `username.trim().toLowerCase()` is `normalizeUsername`.
  - recovery:349 `maxLength={20}` is `USERNAME_MAX_LENGTH`.
  - The logo with the `account-card` inside, in six places: settings:878-883, 1008-1013; recovery:173-175, 330-332, 476-478, 547-549. Four of them are a `form`, two are a `div` (the key on screen, 173, and the question after a log-in, 547).
- Fix: use what exists; one small component for the logo and the card, with the `form` or `div` left where it is. In `DeleteAccount` keep `loginId !== null` in the button's condition: an anonymous account gets no security check there, so `useCaptcha`'s `ready` would stay false and the button off.
- Checks: `recovery-flows.mjs`, `capture-layout.mjs --compare`.

### 5.20 settings-dialog.tsx (1,321 lines): move the forms out
- Group: A. Stage: 3. Risk: low. Effort: small. Recommend: yes.
- Where: `SaveAccount` 815-947, `LogIn` 949-1093, `DeleteAccount` 1095-1255, `ClearDevice` 1257-1321
- Problem: four forms that share nothing with the sections but the file. They import `Msg`, `errorMsg`, `useCaptcha`, `useCaptchaMessage` and `signInWithPasswordAgain` from `account-recovery.tsx`, a file of screens.
- Fix: one file for Save account and Log in, one for Delete account and Clear this device, and the shared pieces in a file of their own. No behavior changes.
- Checks: `recovery-flows.mjs`, `alerts-flows.mjs`, `setup-flows.mjs`.

### 5.21 settings-dialog.tsx: give each section its own component
- Group: A. Stage: 3, after 5.20 and 6.12. Risk: low. Effort: medium. Recommend: yes.
- Where: `TabPane` 457-813: account 516-578, places 580-690, alerts 692-694, general 696-773, privacy 775-810
- Problem: one function of 357 lines holds five sections and everybody's state. Only the places section uses `placeStatus` and the nearby counts. Every child gets `{...props}` with 17 fields, most of them unused there. The indentation is off at 277-289 and 581-689.
- Fix: `AccountSection`, `PlacesSection` (or 6.12's shared list), `GeneralSection`, `PrivacySection`, each with only the props it uses. Keep `placeStatus` in the parent: on tablets and desktop the line "Home removed from this device." survives a change of tab today, and it would vanish if the places section held it.
- Checks: `capture-layout.mjs --compare`, `setup-flows.mjs`.

### 5.22 The switch row exists six times
- Group: A. Stage: 3. Risk: low. Effort: small. Recommend: yes.
- Where: settings:712-734, 737-759; alerts-settings.tsx:222, 253, 485, 543 (each with `{...{ switch: "" }}`)
- Problem: the same label, text, checkbox and the trick for the `switch` attribute.
- Fix: one `SwitchRow` component. They are not quite alike: the two in Settings have the class `info-card`; the one at 222 can be `disabled` and has an optional hint; the one at 543 has a ref and its own `onChange`.
- Checks: `capture-layout.mjs --compare`, `a11y-audit.mjs`, `alerts-flows.mjs`.

### 5.23 Comments that no longer match, and exports nobody uses
- Group: A. Stage: 3. Risk: low. Effort: small. Recommend: yes.
- Where:
  - `app/actions/recovery.ts:8` "This is the only action that uses a secret key": push and photos do too, as `lib/supabase/admin.ts:9-13` says.
  - `lib/supabase/admin.ts:31` "for its demo-only reset": `app/actions/photos.ts` uses the demo client as well.
  - `app/actions/recovery.ts:101-102` "The demo project holds few accounts": every first visit to /demo makes one, and the nightly reset clears only sightings. (Supabase may remove anonymous accounts after 30 days by itself; `docs/database-handoff.md:1094` says that isn't certain.) The list is read up to 50 pages of 1,000; after that a saved account is "no match". Far off, so correct the comment only.
  - `lib/turnstile.ts:27` `turnstileCheckIsOn`: used nowhere, nor named in PLAN.md or docs/. Delete it.
  - Exported but used only in their own file: `lib/avatar.ts` `PATTERN_TONES` 23, `AVATAR_EMOJI` 27, `patternFrom` 49; recovery:118 `KeyReason`.
- Checks: `tsc`, `eslint`.

## Checked, no problem (area 5)

- Reset by recovery key: a wrong key and an unknown username take the same path, call the same function and get the same code. Checks that run first reveal nothing. The answer about a weak password comes only after the key has matched.
- No limit on tries in the action, and the CAPTCHA not being checked by it, are written down as choices (`docs/database-handoff.md`: Vercel's firewall rule, 128-bit keys).
- The demo's reset can't reach the real project, nor the reverse: only a literal `true` picks the demo, with its own address, key and a guard on the host.
- Secret keys are only read in files marked `server-only`. Nothing in the area logs.
- Signing out after deleting the account removes the session even when the server answers with an error.
- `captcha.tsx` cleans up its widget, and tries the script again after a failed load (not after a hanging one, 5.16).
- Two tabs with different accounts follow each other.
- `hold-button.tsx`: timers and listeners are cleaned up. Escape in the profile menu doesn't also close a card.
- `clearDeviceStorage` covers every `icepik.*` key a person can get (not `icepik.dev.i18n-override`, which only development uses).
- Turnstile's language follows the browser. Passing ICEPik's choice would put it in a third party's address, which AGENTS.md forbids.
- `settings-tabs.tsx`, `profile-avatar.tsx`, `lib/supabase/server.ts`: nothing found.

## For other areas (area 5)

- Area 2: 5.1 and 5.8 need changes in map-app.tsx:756-784 and 1961. "Sightings within a mile" is worked out twice: settings-dialog.tsx:496-502 and map-app.tsx:1478-1480 (see 6.13).
- Area 4: `disabled` while busy in report-form.tsx:610, 613 (their 4.12, the same as 5.7). 4.7 and 5.9 have the same cause: `runAction` can't tell a lost answer from a request that never arrived.
- Area 6: 6.2 and 6.20 lose the same recovery key as 5.1; do the three together. 6.1 changes the effects at settings:146-152 and 217-231.
- Area 7: `disabled` while busy in alerts-settings.tsx:463; its own copy of the CAPTCHA state (67-69, 137-155, 423-434); four of the six switch rows (5.22).
- Area 1: 5.2 and 5.3 change lib/supabase/client.ts:9-19, 25-35.
- Area 9 (scripts, docs): docs/database-handoff.md:659 says "The server actions return only a message", and its samples at 209, 490, 505 and 604 use `result.message`; the actions return codes now. ICEPik itself never cleans up the demo project's anonymous accounts (Supabase may, after 30 days: docs/database-handoff.md:1094).

## Read (area 5)
In full, by both readers, all 14 files of the area: app/_components/settings-dialog.tsx 1321, settings-tabs.tsx 35, account-recovery.tsx 568, account-starter.tsx 125, captcha.tsx 132, profile-avatar.tsx 48, profile-menu.tsx 180, hold-button.tsx 152; lib/accounts.ts 129, lib/avatar.ts 136, lib/turnstile.ts 53, lib/supabase/admin.ts 42, lib/supabase/server.ts 38; app/actions/recovery.ts 143. Together 3,102 lines. Nothing in the area was left unread.

Also in full: HANDOFF.md, lib/run-action.ts, lib/focus.ts, lib/errors.ts, lib/supabase/config.ts, client.ts, proxy.ts, proxy.ts, lib/use-back-layers.ts, lib/use-my-activity.ts, app/_components/icepik-app.tsx; by the first reader also scripts/recovery-flows.mjs. In parts: map-app.tsx, setup-screen.tsx, alerts-settings.tsx, lib/alerts/client.ts, lib/device-storage.ts, globals.css, messages/en.json (by key), database/icepik_schema.sql, database/icepik_demo_changes.sql, docs/database-handoff.md, docs/accessibility-checklist.md, scripts/mock-supabase.mjs, recovery-flows.mjs, setup-flows.mjs, alerts-flows.mjs, and the installed code of @supabase/auth-js, @supabase/ssr, Next.js and Playwright.

Not opened: .env files, and the files the brief says never to open whole.

# Area 6: The setup and small parts

## Bugs (area 6)

### 6.1 Settings opened while the setup or a report waits behind the map looks in the wrong dialog
- Group: C. Stage: 3. Risk: low. Effort: small. Recommend: yes.
- Where: settings:146-152 (effect on `shownTab`), settings:217-233 (effect on `view`)
- Problem: both effects take the first match in the whole page: `document.querySelector(".modal")`, `".modal-layer"`, `".split-pane"` and `".modal .settings h3"`. While a place is chosen on the map or "Show where I am" shows the person's location, the setup stays in the page, hidden (map:2684 `hidden={!setupShown}`), and it comes before Settings (map:2682 and 2724). Its root has the class `settings` too (setup:267, 289: `className="settings setup split"`). The rail is not inert then (map:414), so Settings can be opened. The same goes for a report whose pin is being moved (map:2638), except for the heading, because the report form has no `.settings`.
- Steps: Settings, General, Open setup; go to Places; tap Set on map. With "Tap the map" showing, open Settings from your picture, then Log in. The code finds the hidden setup's heading, and `focus()` does nothing on a hidden element. The button that was tapped is gone, so keyboard and screen reader users are left on the page's body, although the comment at 184-186 says "Its heading takes focus". Scrolling back to the top goes to the hidden dialog too: a new view can open scrolled down, and another tab or section keeps the last one's scroll position.
- Seen in a browser: focus was on the body after Log in, Privacy and Terms, at five sizes; without a hidden setup it was on the heading. One Tab then goes to the form's first field, so what is lost is mostly that the heading is read. The scrolling only shows in low windows: on a phone on its side (844x390) General opened with its title 68 px above the screen, and focus on it. On an upright phone or an ordinary desktop window nothing carried over. A hidden report causes it only in the phone layout.
- Fix: look inside the dialog on screen, as `onDialogChange` already does (map:1049, `.modal-layer:not([hidden]) .modal`). With 6.11 this becomes one shared function.
- Checks: none. `setup-flows.mjs` part "places" is the best place for a new one.

### 6.2 With ICEPik open in two tabs, finishing the setup in one closes it in the other, and with it a recovery key or an error
- Group: C. Stage: 2, with 6.20 and 5.1. It changes no style and no text, and `map-app.tsx` is split in that stage. Risk: low. Effort: small. Recommend: yes.
- How often: really rare in normal use. Approved before the owner's rule for rare problems, and asked again: leave it (24 December 2026).
- Where: map:326-328 (`setupShowing = setupOpen ?? setupDone === false`); `lib/device-storage.ts:219-222` (`useSetupDone`), 62-69 (listens to `storage`)
- Problem: a setup that opened by itself has `setupOpen === null`, so storage decides at every moment, and another tab's `icepik.setup = "done"` reaches this tab at once.
- Steps: open ICEPik in two tabs on a new device and agree; the setup shows in both. In tab B go to Account and Create an account, until the recovery key shows. In tab A tap Close. In tab B the setup is gone in the middle of the step, and with it the key, which "shows only once" (map:749-750). The question that Close, Escape and Back ask first (map:780-783) is never asked. The same happens while the account is still being saved: the key is made, but nobody sees it.
- What is lost: that key, not the account. The person is still logged in and can make a new key in Settings, Account with the password. But nothing tells them to: Settings says "Your recovery key lets you set a new password", as if they had it.
- Worse, when the server refuses the save after the setup has gone (the username is taken, say): the account is not saved, and no message says so. Someone who believes it was saved can't log in to it anywhere else.
- Seen in a browser, by two of us, all three cases: the setup in tab B was gone 150 to 180 ms after Close in tab A, without a question or a message. A setup opened from Settings stayed open.
- Fix: once the setup has opened by itself, remember that in this tab (set `setupOpen` to true when `setupDone` is first seen as false). Finishing still sets it to false. A setup nobody touched in the second tab then also stays open until it is closed there.
- Checks: `setup-flows.mjs` part "first" covers one tab. Add a second page in the same context.

### 6.3 "Still being set up. Try again in a moment" stays after the account is ready
- Group: C. Stage: 3. Risk: low. Effort: small. Recommend: yes.
- Where: setup:485, 495-504 (`carryOn`), 515-517 (`AccountStep`)
- Problem: `waiting` is worked out at each render (490), but the line is kept in state: `if (waiting) return setMessage({ key: "error.setupAccountNotReady" })`. It is only cleared by another tap on Continue or by another choice.
- Steps: on a first visit, before the anonymous account exists (its security check still runs), choose Create an account and tap Continue to Save account. The line says "Your anonymous account is still being set up. Try again in a moment." When the account is ready it still says so. On phones, Back and Next show it again, because `AccountStep` stays mounted for both pages. Seen in a browser: the line was still there 11 seconds after the account was ready. Another tap on Continue works.
- Fix: keep only "Continue was tapped" in state, clear it when another choice is made, and work the line out while rendering: not connected, or `waiting`, or nothing.
- Checks: none for this line.

### 6.4 After you tap Allow, the setup still says "Waiting for your answer in the browser's question…"
- Group: C. Stage: 2 or 3. Risk: low. Effort: small. Recommend: yes. It touches `lib/use-my-position.ts`, so do it with 2.12 to 2.14.
- Where: `lib/use-my-position.ts:51-58` (`locate`), 127-134 (`permission.onchange` in `begin`); shown at setup:616-617 (`LocationStep`) and map:1976-1978
- Problem: the comment at 6-7 says `"asking"` means the browser is asking, and `"finding"` "it's allowed, and the first position hasn't come yet". When the person allows it, `onchange` sets `allowed.current = true` and calls `locate()`, but that stops in its first line, `if (watch.current !== null) return;`, before it sets the status, because the watch is what made the browser ask. So the status stays "asking" until the first position. "Finding where you are…" only shows to people who had allowed it before.
- Steps: a new device; in the setup's Location step tap Show where I am, then Allow, where the position takes a few seconds (indoors). The line still asks for an answer already given. On the map, the line that explains the browser's question ("ICEPik asks for your location…") stays up in the same way. Seen in a browser: 12 seconds after Allow the line still asked for an answer, on the map 9 seconds after; also with Chrome's own permission switched on from outside.
- Fix: in `onchange`, when it is granted, change "asking" to "finding" (`setStatus((current) => (current === "asking" ? "finding" : current))`) before `locate()`.
- Checks: nothing covers it today. It fits part "preview" of `setup-flows.mjs`, but its stand-in for the permission (`pageStubs`, 128-134) always answers "prompt" and never calls `onchange`, so the stand-in has to learn to allow, and to send a late position.
- Done in stage 2: when the person taps Allow, the line in the setup changes at once from "Waiting for your answer…" to "Finding where you are…", and on the map the line that explains the browser's question goes, as the item said. Checks: `setup-flows.mjs`, new part `position` (2 checks; its stand-ins can now allow location and hold a position back). Both failed on the code before.

### 6.5 After Remove or Delete in the setup, the line keeps the place's name in the old language
- Group: C. Stage: 3. Risk: low. Effort: small. Recommend: only as part of 6.12, not alone.
- Where: setup:714, 741-745 and 756, 773-777 (`PlacesStep`)
- Problem: `setStatus({ key: "setup.placeRemoved", values: { place: label } })` keeps `label`, the finished word "Home". The comment at setup:84-85 says a line holds "its key and values, never the finished words, so it changes with the language". Settings keeps the code for Home and Work and says why (settings:484-490). For a place without a name both keep the finished words "Saved place" (setup:756, settings:635 and 662).
- Nobody can see it today: only English is switched on (`lib/i18n/languages.ts:26-28`), and a change of language rebuilds the whole screen, so the line is gone anyway (1.11). It will show once another language is on and 1.11 is fixed: remove Home in the setup, then change the language in another tab. The sentence changes, "Home" doesn't.
- Fix: keep the code, the typed name, or "no name", in both screens.
- Checks: none.

### 6.6 The setup's last page says "Location: Off" while the location is being found
- Group: C. Stage: 3. Risk: low. Effort: small. Recommend: yes.
- Where: setup:919 (`DoneStep`)
- Problem: `location.status === "on" ? t("setup.doneLocationOn") : t("setup.doneLocationOff")`. "on" only comes with the first position (`lib/use-my-position.ts:61-70`), which can take many seconds indoors (the limit is 20, line 82). Someone who allowed it, on this visit or an earlier one, and moves on quickly reads "Off", though the browser is following the position. Seen in a browser. The line turns to "On" by itself when the position comes. While the browser's question is still unanswered "Off" is right.
- Fix: count "finding" as on, after 6.4 (today a first permission never becomes "finding"). No text changes.
- Checks: `setup-flows.mjs:818` checks only the summary's heading, not this line.

### 6.7 The lamp's pause button is already faded when it first appears
- Group: C. Stage: 3. Risk: low. Effort: small. Recommend: yes, low priority. Devices with a mouse only.
- Where: `app/_components/lava-lamp.tsx:33-36` (`LavaToggle`); map:2713-2719 and 2769-2776, where it is mounted; `globals.css:5573-5577` hides it until Log in, Save account or a recovery screen shows (5600), 5805 fades it
- Problem: the comment at `lava-lamp.tsx:7` says "How long the pause button stays at full strength before it fades": 10 seconds. The timer starts when the button is mounted, and that is when the setup or Settings opens, not when the button shows.
- Steps: with a mouse, open Settings, wait 10 seconds, choose Log in. The button comes up at half strength at once. In the setup this is likely, because the account step has a lot to read before Log in. Seen in a browser: the button came up at half strength and was never at full strength.
- Fix: start the timer when the button is first on screen (an `IntersectionObserver` on the button, which a hidden element doesn't trigger).
- Checks: none.

### 6.8 If the phone's storage is full, a choice jumps back and nothing says why
- Group: C. Stage: 3. Risk: low. Effort: small. Recommend: no. Blocked storage can't get this far (the terms need it), so this is left to a full storage only, and the fix needs a new text in `messages/` and in every language.
- Where: `app/_components/theme-choice.tsx:55`, `app/_components/units-choice.tsx:28`, settings:728 (moving background), settings:753 (keep messages), map:2370 (closing the Know Your Rights card)
- Problem: the functions behind them return false when the choice couldn't be stored ("False when it couldn't be stored: storage is blocked or full", `lib/device-storage.ts:174, 202, 213`), and these five places don't read the answer. The radio button or switch then goes back to where it was, and the card stays. Saved places and alerts do say so.
- Checks: none.

### 6.9 VoiceOver doesn't treat most of the app's lists as lists
- Group: C. Stage: 3. Risk: low. Effort: small. Recommend: yes, after one listen with VoiceOver on an iPhone. This comes from how Safari is known to work and couldn't be tried here.
- Where: in this area setup:291 (`setup-steps`), 509 (`setup-risks`), 711 (`place-list`), `app/_components/rights-resources.tsx:414` (`resource-list`). Elsewhere: map:2232 (search results), 2385 (area numbers); settings:582, 778; `report-form.tsx:418`; `alerts-settings.tsx:350`; `photo-picker.tsx:273`; `sighting-photos.tsx:82`
- Problem: Safari drops the list role from a `ul` or `ol` that has no markers, unless it is inside a `nav`. Tailwind's base styles take the markers from every list (`node_modules/tailwindcss/preflight.css`, `ol, ul, menu { list-style: none; }`), and only three rules put them back (`globals.css:1478` `.resource-more ul`, 1813 `.warning-list`, 2647 `.policy ul`). So VoiceOver doesn't say "list, 5 items" or where you are in it, and the names given to three of these lists (`setup-steps`, `resource-list`, `detail-photos`) may not be read. `docs/accessibility-checklist.md:107` says of the setup: "The steps are an ordered list named "Setup steps"". `split-view.tsx:94` and `profile-menu.tsx:165` are inside a `nav`, so they are fine. `a11y-audit.mjs` runs in Chrome and can't see this.
- Fix: `role="list"` on these `ul` and `ol` elements.
- Checks: none can cover it. By hand, with VoiceOver.

### 6.10 A foldable, a small tablet or a resized window that changes layout empties the page of the setup you are on
- Group: C. Stage: 3. Risk: medium (touches the setup's markup and layout). Effort: small to medium. Recommend: no, unless the setup's markup is changed anyway. An ordinary phone keeps the phone layout when turned, so few people meet it.
- Where: setup:265-283 and 288-312 (`SetupScreen`), `rights-resources.tsx:316-334` and 337-355, settings:388-403 and 406-428 (`SettingsShell`)
- Problem: the phone layout puts `{content}` straight into the root, the wide layout puts it into `.split-pane`. React sees two different trees, so it throws the page away and builds a new one.
- Steps: a foldable whose open screen is at least 768 px wide (where the phone layout ends), or an iPad mini (744 px wide upright, 1133 px sideways). In the setup's Alerts warnings (on an iPad only in the app on the Home Screen, because Safari has no alerts there): tick the box, pass the security check, then unfold or turn the device. The tick and the check are gone (`understood` and `token` live in `AlertsSettings`), and focus is on the page's body. In Know Your Rights the opened "What you'll find" parts close. In Settings the same happens to the Alerts section and to a password typed under Delete my account. Log in and Save account are not affected. Seen in a browser, between 744 and 1024 px wide (the security check couldn't be tried, the test build has none). Under Delete my account the 10-second hold is lost as well, so the person starts again at the red button; the line after Remove or Delete in the setup's Places is gone too.
- Fix: keep the page at the same place in both trees, for example the same wrapper element in both layouts, with the phone's one styled to change nothing.
- Checks: `capture-layout.mjs --compare` for the look; none for the state.

### 6.19 "Open setup" does nothing while a spot is being chosen, and later covers the report form
- Group: C. Stage: 2, with 2.44 (`map-app.tsx` only, no text, no style). Risk: low. Effort: small. Recommend: yes, low priority.
- Where: map:763-767 (`openSetup`), 388 (`setupShown`), 382 (`reportShown`), 1649-1669 (`pickPlace`), 2512-2523 ("Use this spot")
- Problem: Settings can be opened while a spot is chosen on the map (nothing is inert then, map:414). `openSetup` closes Settings and sets `setupOpen`, but leaves `picking` as it is, and `setupShown` needs `!picking`. So nothing opens. As soon as the choosing ends, `setupShown` turns true. It doesn't look at the report form, so both can be on screen, the setup on top (map:2682 comes after 2637, same `z-index`). `dialog` is "report" then, so keyboard focus goes into the form underneath.
- Steps: tap Submit a report. While the banner asks for a spot, open Settings from your picture, General, Open setup: Settings closes and no setup shows. Tap a spot, then Use this spot: the setup appears over the report form. Closing the setup shows the form again, nothing typed is lost. Cancel instead of a spot makes the setup appear as well, long after the tap on Open setup. Seen in a browser at both sizes: on a phone the setup hides the form completely while the keyboard types into it, and after Close focus is on the body.
- The same cause, in Settings, Places, Set on map (`pickPlace`): with Move pin active, the report form comes back over the map at once, and when it closes, choosing the place has ended too. When a report's first spot had been tapped but not yet used, its pin "New sighting" stays on the map after the place is saved, until the next report; Escape doesn't remove it. All three seen in a browser.
- Fix: at the start of `openSetup` and `pickPlace`, end what is being chosen: a place or a name by clearing it, a report with `cancelReport()`, after the question Escape already asks when something was typed (map:951, `report.discard`).
- Checks: `setup-flows.mjs` part "settings" opens the setup only with nothing else going on. Add this case.
- Done in stage 2: "Open setup", and choosing a place on the map from Settings, now first end the report or place that was being chosen on the map. If something was typed in the report, the question that Escape asks comes first, and No keeps Settings and the report. It uses `endReport()` and not `cancelReport()` as the item said: Cancel moves the map and the search back to before the report, which would take away a place just searched for. Checks: `setup-flows.mjs`, part `settings` (5 new checks). All five failed on the code before.

### 6.20 Back while logging in or saving inside the setup: a new recovery key is never shown, or the late answer moves the person
- Group: C. Stage: 2, with 5.1, 5.8 and 6.2 (the same key is lost in three ways). Risk: medium (accounts). Effort: small. Recommend: yes, high priority.
- Where: `settings-dialog.tsx:211-215` (`useBackStep` for the views), 843-874 (`save`), 985-1004 (`logIn`); setup:181-194 (`onExit` calls `next()`), 165-168 (`next` with the old `at`)
- Problem: while the form is busy its own Back button is off, but the phone's or browser's Back is not.
  - Save account: press Back while it says "Saving…". The account is saved and a recovery key is made, but the answer goes to a screen that is gone. The key is never shown, and no message says that anything was saved. Only the setup's choices then say "This device is logged in as …". The person can make a new key in Settings with the password, as in 6.2, but nothing tells them to. If the save fails, nothing says that either (from the code).
  - Log in: press Back while it runs, choose Stay anonymous and go on to Places. When the answer comes, the setup jumps to "Step 3 of 5: Location", and the person is logged in after all. In Settings a late log-in closes whichever dialog is open then (5.8, seen in a browser).
- Seen in a browser, by two of us: Save account at 390x844, Log in at 390x844 and 1280x800.
- Fix: while Save account runs, Back does nothing, as in the report form (map:950); do it with 5.1, so that Close, Escape and Back behave the same. For Log in, the setup ignores the answer when its account form is no longer on screen; the notice "Logged in as …" still tells the person.
- Checks: none. Add both to `recovery-flows.mjs` or `setup-flows.mjs`: hold the answer, `page.goBack()`, let it go.
- Done in stage 2. Save account in the setup: Back, Escape and Close do nothing until the key is here, as in 5.1. Log in in the setup: an answer that comes after Back still shows the notice, but moves nobody to another step. Checks: `recovery-flows.mjs` (`closing`, `late`), at 390x844 and 1280x800; they failed on the code before.

### 6.21 "Home removed from this device." still shows after Home has been set again
- Group: C. Stage: 3, with 6.12. Risk: low. Effort: small. Recommend: yes.
- Where: setup:683, 730, 741-745, 793, 804-806 (`PlacesStep`)
- Problem: the line under the list is set by Remove and Delete and never cleared, and the setup is only hidden while a place is chosen on the map. Steps: in the setup's Places step remove Home, tap Set on map, choose the spot. The row says "Saved on this device", and the line below still says that Home was removed. The same with Delete and a new place of the same name. Settings closes for Set on map, so it doesn't have this.
  Seen in a browser, by three of us, at 390x844, 1024x768 and 1280x800.
- Fix: clear the line in the buttons that call `onPickPlace`.
- Checks: `setup-flows.mjs` part "places": add one line.

### 6.22 After turning alerts off you can't turn them on again until you leave the screen
- Group: C. Stage: 3, with area 7, which has the file. Risk: low. Effort: small. Recommend: yes.
- Where: `lib/alerts/client.ts:416` (`disableAlerts`: `registration = null`), 304-305 (`enableAlerts`: `notReady`); `app/_components/alerts-settings.tsx:89-101` (the effect), 160-169 (`turnOff`)
- Problem: turning alerts off also removes the service worker. Only `prepareAlerts` registers it again, and the screen calls that once, when it opens. `ready` stays true, so the hint says "Ready to turn on.", but Turn on alerts answers "Alerts aren't ready yet. Wait a moment and try again." Waiting never helps. Steps: Settings, Alerts: turn on, turn off, tick the box, turn on. The same in the setup.
  Seen in a browser, by two of us, with a stand-in for the push service. Closing Settings and opening it again helps.
- Fix: when alerts go from on to off while the screen is open, set `ready` to false and run `prepareAlerts` again, for example by letting that effect depend on `settings.on`. Its clean-up waits one tick, and the next run stops it, so the worker isn't removed in between (from the code).
- Checks: `alerts-flows.mjs:1330-1333` turns alerts off and then leaves the tab. Add: turn them on again first.

### 6.23 The setup's Alerts step can't be passed when alerts only watch "where I last opened ICEPik"
- Group: C. Stage: 3. Risk: low. Effort: small. Recommend: yes.
- Where: setup:841-843, 872-877 (`AlertsStep`); against `lib/alerts/client.ts:603` (`updateAlertSettings`)
- Problem: alerts may be on with no place switched on, when "Also alert near where I last opened ICEPik" is on and a spot is known. The setup doesn't know this. On "Places to watch" Next only says "Switch on at least one place first.", and there is only Back beside it. The ways out are to switch on a place the person doesn't want watched, or to close the setup. Without a saved place the page has no switches at all (from the code, `alerts-settings.tsx:196`).
  Seen in a browser, by two of us, at 390x844 and by one at 1280x800: Settings, Alerts: that option on, Home off; then General, Open setup, to Alerts, Next.
- Fix: ask for a place only on the page before alerts are on. `updateAlertSettings` already refuses to switch off the last thing that is watched.
- Checks: none. Add to `setup-flows.mjs` part "alerts".

### 6.24 When notifications are blocked, focus is lost and the setup's step counter jumps back
- Group: C. Stage: 3. Risk: low. Effort: small. Recommend: yes.
- Where: `alerts-settings.tsx:146-157` (`turnOn`), 375-450; setup:77-82 (`alertsPages`), 196-204, 860
- Problem: tap Turn on alerts and choose Block in the browser's question. The section with the button goes away, and nothing moves focus, so it falls to the page's body, in the setup and in Settings. (Success does move it.) In the setup the page still says "Read this first. “Turn on alerts” is at the end.", and at the next redraw, up to 15 seconds later, its heading goes from "part 3 of 3" to "part 1 of 2" and the bar to half, with nothing touched. The reason itself is shown and announced.
  Seen in a browser, by two of us, with the refusal played by a script.
- Fix: move focus to the text that explains the block, or in the setup to the step's heading. Keep the page that is open in the list of pages. Show the sentence about the button only while there is one.
- Checks: none. Add to `setup-flows.mjs` part "alerts": a refusal.

### 6.25 Turning alerts off in the setup never says that they are off
- Group: C. Stage: 3. Risk: low. Effort: small. Recommend: yes.
- Where: `alerts-settings.tsx:78-80` (`said.page`), 160-169 (`turnOff`); setup:65-72 (`pageOf`)
- Problem: "Alerts are off." is stored for the page where the button was, "Alerts are on". With alerts off that page turns into "Get alerts near your places?", and the line shows only on its own page, so it is never seen or read. Settings does say it.
  Seen in a browser, by two of us: no status text in 1.5 seconds.
- Fix: store the line for the page that comes next.
- Checks: none. Add to `setup-flows.mjs` part "alerts".

### 6.26 After alerts are turned on in the setup, Back and Next count wrongly
- Group: C. Stage: 3. Risk: medium (the order of pages is checked on purpose). Effort: small. Recommend: yes, low priority.
- Where: setup:77-82 (`alertsPages`), 169-175 (`back`), 197 (`justTurnedOn`), 255
- Problem: "just turned on" is read from the way the person came, and Back shortens that way. So the list of pages changes from two to four. On a phone: "Alerts are on, part 1 of 2", Back: "part 3 of 4", Next: "part 4 of 4", past the page with the test alert and Turn off. On a desktop Next then leaves the step. Where Back lands is right and checked (`setup-flows.mjs:758-760`); the numbers and the skipped page are not.
  Seen in a browser, by two of us.
- Fix: remember "just turned on" in state while the step is open, and let Next from a page before "Alerts are on" go there. Keep where Back lands. Correct the comment in `back`: the pages for places and distance stay pages of their own.
- Checks: `setup-flows.mjs` part "alerts": add Next after that Back.

### 6.27 With focus on the sidebar's tabs, the keyboard's Back switches tabs instead
- Group: C. Stage: 3. Risk: low. Effort: small (one line). Recommend: yes.
- Where: `app/_components/split-view.tsx:38-53` (`onKey`)
- Problem: only `event.key` is looked at. Alt+Left (Back on Windows and Linux) and Cmd+Left (on a Mac) are taken as the left arrow, and the browser never gets them. The same for other shortcuts with an arrow key, Home or End. It concerns Settings and Know Your Rights on tablets and desktops.
  Seen in a browser, by two of us: both keys were stopped and moved to another tab. The browser's own Back can't be seen in a scripted browser.
- Fix: return at the start of `onKey` when Alt, Ctrl, Cmd or Shift is held.
- Checks: none. Add to `setup-flows.mjs` or `a11y-audit.mjs`.

### 6.28 The setup's last page says location can be changed in Settings
- Group: B (a text). Stage: 3, after the translations. Risk: low. Effort: small. Recommend: yes; the owner's choice of words.
- Where: setup:917-920, 932 (`DoneStep`); `messages/en.json`, `setup.doneFooter`
- Problem: under a list that includes Location it says "You can change any of these in Settings, and open this setup again there." Settings has nothing for location. It can be turned on through the setup again, but turned off only in the browser. For people who want to take it back, that is the one thing they need to know. (From the code.)
- Fix: name the browser's settings for location in that sentence. It is a text in the translators' files, so it waits for them.
- Checks: `npm run i18n:check`.

### 6.29 In the setup's Alerts step a screen reader finds two or three areas with the same name
- Group: B (what screen readers find). Stage: 3. Risk: low. Effort: small. Recommend: yes, low priority.
- Where: setup:857; `alerts-settings.tsx:197, 265-268, 313, 376, 453`
- Problem: the step's heading names its own section and, through the same id, the sections of the alerts settings inside it. On a phone the first page has three areas called "Get alerts near your places?", one of them empty when alerts aren't possible on the device. No rule of WCAG forbids it, but moving from area to area tells the person nothing.
  Seen in Chrome's accessibility tree, by two of us.
- Fix: in the setup leave the name off the sections that would repeat the step's title, and don't draw the first section when it has nothing in it.
- Checks: `a11y-audit.mjs` doesn't look for it.

## Duplicated code (area 6)

### 6.11 "Start at the top and take focus" is written four times
- Group: A. Stage: 3. Risk: medium (focus order). Effort: small. Recommend: yes. It is also the fix for 6.1.
- Where: setup:149-159, `rights-resources.tsx:294-300`, settings:146-152, settings:217-233
- Problem: each scrolls two or three of `.modal`, `.split-pane` and `.modal-layer` to the top, finds an element and focuses it. In three of them the element's selector waits in a ref that is cleared; the setup always takes its own heading. The setup and Know Your Rights name their own dialog in the selector (`[data-kind="setup"]`, `[data-kind='rights']`); Settings names none, which is 6.1. They differ for no reason too: only the setup and settings:217-233 scroll `.modal-layer`, and settings:225 focuses without `preventScroll`, the others with it.
- Fix: one function in `lib/focus.ts` that takes the selector or element to focus, looks only in the caller's own dialog, does nothing when that one is hidden, scrolls the three boxes up and focuses. Not simply `.modal-layer:not([hidden])`: the setup's effect also runs while the setup is hidden (its pages depend on the layout), and would then scroll the Settings dialog that is open over it. Keep settings:225 as it is, since the button it goes back to may be further down.
- Checks: `setup-flows.mjs` (headings take focus at each step), `recovery-flows.mjs`, `a11y-audit.mjs`.

### 6.12 The list of saved places exists twice, in the setup and in Settings
- Group: A. Stage: 3, after the translations. Risk: low. Effort: medium. Recommend: yes.
- Where: setup:711-806 (`PlacesStep`), settings:582-688 (`TabPane`, tab "places")
- Problem: about 100 lines each with the same rows, icon, name, line under it, Remove and Delete with `keepFocusInList`, an "add" button, the "full" line and the status line. They have already come apart once (6.5). What really differs: the setup's list stays in the page while a place is chosen, Settings' doesn't. Settings has Show, says how many sightings are near, and has a hint about the search box (settings:684); the setup says "Saved on this device" and has Move for a saved Home or Work; the add button says "Add a place" in Settings and "Add another place" in the setup. Nine texts exist twice with the same English: `setup.placeNotSet`, `placeSetOnMap`, `placeSetOnMapAria`, `placeRemove`, `placeRemoveAria`, `placeRemoved`, `customDelete`, `customDeleteAria`, `customDeleted` are the same as `settings.placeNotSet`, …, `settings.placeDelete`, `placeDeleteAria`, `placeDeleted`.
- Fix: one `PlacesList` component with the line under a saved place, the extra button (Show or Move) and the add button's text passed in. The status line must be cleared when a place is chosen on the map (6.21). Both screens can then use the `settings.` keys. The nine `setup.` keys are left over and have to go from `messages/` in every language, so this waits for stage 3 and needs a look that no language uses two different words. Keep `data-setup-pick`: the map puts focus back with it (map:853) and `setup-flows.mjs` looks for it, as for `.place-row` and `.row-meta`.
- Checks: `setup-flows.mjs` part "places"; `capture-layout.mjs --compare` (`setup-places-list`, `settings-places`).

### 6.13 A mile is written in three places
- Group: A. Stage: 3. Risk: low. Effort: small. Recommend: yes for the first, leave the second.
- Where: `lib/units.ts:32` (`160.9344`), `lib/geo.ts:1` (`ONE_MILE_M = 1609`), `lib/i18n/format.ts:9` (`METERS_PER_MILE = 1609.344`, handed on by `lib/alerts/strings.ts:15`). `public/sw.js:19` has its own, because a service worker file can't import them.
- Problem: `const step = units === "mi" ? 160.9344 : 100` is a tenth of `METERS_PER_MILE`, which this file could import from the module it already uses. `ONE_MILE_M` decides which sightings count as near a place, and is 34 cm shorter; the database's `sightings_near` uses the same 1609.
- Fix: `METERS_PER_MILE / 10` in `lib/units.ts` (exactly the same number). Changing `ONE_MILE_M` would change (by 34 cm) what is counted, for no gain.
- Checks: none for this sum.

## Smaller code (area 6)

### 6.14 Two icons, a field, two options and a few small things nobody uses
- Group: A. Stage: 3. Risk: low. Effort: small. Recommend: yes. No gain in speed worth naming.
- Where and what:
  - `app/_components/icons.tsx:318-340`: `WarningIcon` and `InfoIcon` are used nowhere. Searched in every file of the repository except the very large ones. They came with commit bccc596 and nothing planned names them. Every other icon is used.
  - `icons.tsx:13`: the class `close-icon` is in no style, no script and not in the layout baseline.
  - `app/_components/morph.tsx:20, 31, 94` (`viewBox`) and 96, 101 (`cap`): options no icon ever passes, so they can be fixed values.
  - `lib/units.ts:49-50`: `alertDistance` in what `useUnits()` returns is read nowhere; the map calls `formatAlertDistance` itself (map:567).
  - `rights-resources.tsx:21` and the 15 `id: "…"` lines of the resources: `Resource.id` is never read; the list uses `resource.href` as its key (420). The groups' `id` is used.
  - setup:102: `SetupLocation` is exported, but only this file uses it.
  - `lib/units.ts:16`: the default for `language` in `languageUnits` is never used; both callers pass it.
  - `units-choice.tsx:17`: `useUnits()` makes all the distance functions, and works out the vote limit's text, to read only `choice`. `useUnitsChoice()` from `lib/device-storage.ts` is enough, and then nothing reads `choice` from `useUnits()` (units.ts:44).
  - `rights-resources.tsx:205, 218, 229` (no space after a comma) and 274-275 (two empty lines); setup:30 (a comment line of 131 signs, not wrapped again after a change).
- Checks: `npm run lint`, `npx tsc --noEmit`.

### 6.15 The setup's list of steps includes "done", and then takes it out again
- Group: A. Stage: 3. Risk: low. Effort: small. Recommend: yes, when the file is open anyway.
- Where: setup:37, 128-130, 141-143, 166, 271, 292, 297, 300 (`SetupScreen`); 337-341 and 901-902
- Problem: `steps` ends with "done", which "isn't counted as a step" (142), so the code writes `steps.length - 1`, `steps.slice(0, total)` twice and `name as Exclude<Step, "done">` twice to get rid of it. Separately, `DoneStep` counts the saved places by hand (901-902), while `savedPlaceIds(settings).length` in the same file gives the same number.
- Fix: keep only the counted steps in `steps`; after the last one comes "done". Watch `at` (141): `steps.indexOf("done")` would become -1, and then Back on the last page would close the setup instead of going one page back (178 asks for `at > 0`). So write `step === "done" ? steps.length : steps.indexOf(step)`, and `steps[at + 1] ?? "done"` at 166. Use `savedPlaceIds` for the count.
- Checks: `setup-flows.mjs`. Add: Back on the last page returns to the step before.

### 6.16 Comments and documents that no longer match
- Group: A. Stage: 3. Risk: low. Effort: small. Recommend: yes.
- `app/_components/split-view.tsx:6-10`, `README.md:97` and `docs/accessibility-checklist.md:84` ("all three share one component for it (`split-view.tsx`)") say the setup uses this file. It imports nothing from it. It shares only the styles `.split`, `.split-aside` and `.split-pane`.
- `README.md:15` lists the setup's steps as "account, location, saved places and alerts". The first step is light or dark. `README.md:96` says General holds "the moving background and the setup"; it also holds light or dark, distances and "Keep messages".
- `docs/TO-DO.md:31`: "Today it is three links to trusted legal resources." There are 15, in four groups.
- `app/_components/icons.tsx:79`: "A map pin, for the empty report list." `PinOutlineIcon` is not used there; it stands for Places in Settings, the profile menu and the setup's sidebar.
- Checks: none.

## Speed and motion (area 6)

### 6.17 Every icon on the map screen is described anew each time the screen renders
- Group: A. Stage: 2. Risk: low. Effort: small. Recommend: only if a measurement shows a gain, after 2.24.
- Where: `app/_components/icons.tsx` (all icons without options), `app/_components/morph.tsx:25-89`; used in map:2053-2078, 2183, 2568-2621 and more
- Problem: a `MorphIcon` with details is 21 or 22 SVG elements (two masks, a clip path, the body's path written five times). On a phone eight icons are always on the map screen (three tabs, search, the report button's plus, locate, zoom in and out), about 120 elements, and they never change. `MapApp` renders for every key in the search box, every map drag and every position (2.24), and React compares all of them each time. The setup, Know Your Rights and the report form already avoid this by keeping their icons as constants (setup:89, `rights-resources.tsx:52`, `report-form.tsx:69`).
- Fix: in `icons.tsx`, keep each fixed drawing in a constant and return it (`const GEAR = <MorphIcon …/>; export const GearIcon = () => GEAR;`). React skips an element that is the same object. Each place on the page still gets its own mask ids, because `useId` runs per place. The drawing stays the same.
- Gain: small: one part of what a key press in the search costs. Not measured.
- Checks: `measure-speed.mjs` (typing in search); `capture-layout.mjs --compare`.
- Not done: no proven difference. Tried after 2.24, with every icon that has no options in a constant (29 of them), 8 runs each at a slowdown of 5.6. In milliseconds, before and with it: a key in the search 56 (40 to 72) and 48 (40 to 64), moving the map 267 (163 to 387) and 362 (269 to 410), the report form 136 (104 to 152) and 136 (120 to 144), a card 348 (296 to 416) and 344 (296 to 392), the profile menu 132 (112 to 168) and 132 (96 to 152), Settings 244 (200 to 296) and 252 (200 to 288). All ranges overlap.

### 6.18 Starting to scroll with a finger on a row plays its icon
- Group: B (it changes an animation). Stage: 3. Risk: low. Effort: small. Recommend: yes, if the owner agrees.
- Where: `lib/icon-tap.ts:15-31` (`mark` and its listeners)
- Problem: the comment says "A quick tap still fills the icon completely". But `pointerdown` comes at the start of a scroll too, and the mark stays for 480 ms whatever follows. So scrolling the list of sections in Settings or Know Your Rights, the account choices or the resource cards fills an icon under the finger and empties it again. On a slow phone that is also a repaint of an SVG with two masks for about 0.6 seconds, right when the scroll starts.
  Seen in a browser with real touch input: the finger's scroll began after about 115 ms, but the mark stayed until 480 ms and the icon kept changing for about 0.8 seconds. With the fix added from outside, the mark was gone after 70 ms and 7 to 10 frames changed instead of about 40. Swiping over a list that has nothing to scroll plays the icon too.
- Fix: also listen for `pointercancel`, which the browser sends when a touch becomes a scroll, and take the mark away then. The icon can still start to fill for a moment.
- Gain: a little less to draw at the start of a scroll. Not measured.
- Checks: none.

## Checked and fine, so nobody looks twice (area 6)

- **What the icons' motion costs.** Nothing runs at rest, and nothing runs while hidden: every icon movement is a CSS transition that starts only when `--icon-on` changes on a control on screen (`morph.css:37-69, 79-92`). It lasts 0.32 seconds. It changes `stroke-width` and `stroke-dashoffset`, so each frame is painted again on the main thread, for that icon only. A tap on a tab animates two icons. `lib/icon-tap.ts` adds two passive listeners for the whole page and one timer per tapped control, and removes them all.
- **Reduced motion:** icons fade in place (`morph.css:96-119`). The setup's tick, the locate button's pulse and the lamp are all inside `(prefers-reduced-motion: no-preference)`.
- **The lamp behind the setup** is in the page at every step, but `display: none` until Log in, Save account or a recovery screen shows (`globals.css:5573, 5585`), so its animation doesn't run before.
- **Timers, listeners and location after the setup closes:** none of this area's seven components starts a timer, a listener or a location request itself. What stays behind is in `map-app.tsx`: 2.12 (the request that waits for the position). The position watch goes on after the setup on purpose: it draws the blue dot.
- **Focus and Back in the setup:** each page's heading takes focus; Back goes one page back and passes over pages that would look the same; from the first step it closes; inside Log in it is Settings' own Back, registered for the setup's layer (settings:211-215); with a recovery key on screen it asks first. Not fine: 6.20 (Back while an account is saved or logged in), 6.24 (focus after a refusal) and 6.26 (the pages after alerts were turned on). Know Your Rights on phones goes back to the list, with focus on the topic's row.
- **Changing units, the theme or the language while open:** all texts here are worked out while rendering, except the line in 6.5. A change of language still rebuilds the whole screen today (1.11).
- **Rights links:** `rel="noreferrer"` on every one, nothing added to an address, the phone numbers come from the code and not from the translated text. Every placeholder in the `rights.` texts has its value, and every `rights.`, `setup.`, `theme.`, `units.`, `preview.` and `place.` key is used (checked by script).
- `data-page`, `data-setup-skip`, `data-setup-back`, `setup-status` and `data-theme-option` look unused in the styles, but the scripts need them (`scripts/lib/app-states.mjs`, `scripts/setup-flows.mjs`).
- **Location allowed, but no position:** the setup's step and its last page agree ("Your device couldn't find your location. Try again in a moment.", "Location: Off"), and another tap works. Tried with a failure and with a time-out. "Off" holds for this visit only: the permission stays, so the next visit shows the dot.
- `theme-choice.tsx`: no problem found. `morph.tsx`: only the unused options in 6.14.

## For other areas (area 6)

- Area 2: 2.12 was found here too, from the setup's side: Next stays usable while the position is looked for (setup:613, 646). 6.2, 6.4 and 6.19 need changes in `map-app.tsx` or `lib/use-my-position.ts`. 6.4 also decides how long the map's own explanation (`map.locationAsk`, map:1978) stays up.
- Area 2, to try on a real Android phone, not proven: the setup registers one Back step for all its pages (setup:178), so after each Back `useBackLayers` puts the entry back with `pushState` without a new tap (`lib/use-back-layers.ts:62-64`). Chrome's own Back button may skip entries a page adds without a tap, and it may start counting again after a Back. Playwright's `goBack()` doesn't do that, so the scripts can't show it. Go to the setup's fourth step and press Back four times without touching the page: each press should go back one step. If it skips or leaves ICEPik, give each page of the setup its own entry, added by the tap that opens it.
- Area 5: 6.1, 6.11 and 6.12 are half in `settings-dialog.tsx`, and so is part of 6.10. 6.2 and 6.20 belong with 5.1: 5.1 stops Close and Escape while a key is being made, but not another tab or Back. 6.20 is also in Settings. `placeCount` (settings:371) is the same sum as setup:901-902 (6.15). `SettingsDialog` reads the account's totals again each time Log in opens inside the setup (settings:160-163).
- Areas 1 and 2, loading: the setup and Know Your Rights are part of 2.27. Their texts belong to 1.4: compressed alone, the `rights.` texts are 4.8 KB and the `setup.` texts 2.2 KB. Know Your Rights is needed by nobody before a tap.
- Area 7: 6.22 to 6.25 and 6.29 are in `alerts-settings.tsx` and `lib/alerts/client.ts`. `alerts-settings.tsx:350` shows the three steps for an iPhone in an `ol`, but no style gives them numbers, so they read as three plain lines.
- Area 8: the icons sit on glass in the phone's tab bar and on the map buttons. Each frame of an icon's movement there may make the browser blur the map behind it again. Worth one measurement of a tap on a tab. Nothing in the code shows it either way.

## Read (area 6)
In full: app/_components/setup-screen.tsx 937, app/_components/rights-resources.tsx 459, app/_components/icons.tsx 383, app/_components/split-view.tsx 120, app/_components/morph.tsx 117, app/_components/theme-choice.tsx 63, app/_components/units-choice.tsx 42, lib/units.ts 59, lib/icon-tap.ts 41. Together 2,221 lines. Nothing of the area is left unread. The second reader, the one who read it fresh, and I read all nine in full again (I left out part of the list of resources in `rights-resources.tsx`).

Also in full, for context: HANDOFF.md, app/morph.css, app/_components/settings-tabs.tsx, app/_components/lava-lamp.tsx, lib/use-my-position.ts, lib/use-back-layers.ts, lib/focus.ts, lib/layout.ts. In parts, by searching: map-app.tsx, settings-dialog.tsx, alerts-settings.tsx, report-form.tsx, profile-menu.tsx, account-starter.tsx, account-recovery.tsx, sightings-map.tsx, lib/device-storage.ts, lib/geo.ts, lib/alerts/client.ts, lib/i18n/, globals.css, messages/en.json (by script), scripts/setup-flows.mjs, scripts/lib/app-states.mjs, README.md, PLAN.md, docs/TO-DO.md, docs/accessibility-checklist.md, and the notes of areas 1, 2 and 5.

# Area 7: Alerts

## How this area was checked (area 7)
One reader read the code of commit 0b2af95, and a second opened every place named here and followed each bug step by step. I then opened the places of 7.1, 7.5, 7.9, 7.27 and 7.28 and tried all of these but 7.9 in Chromium, with the stand-ins that `alerts-flows.mjs` uses (the push subscription is a stand-in too). All four happen. The other bugs come from reading only, so reproduce each one before fixing it.

"Run in Node" means: small scratch scripts ran the real `lib/alerts/client.ts`, `public/sw.js`, `lib/push-cells.ts` or `webpush.ts` with stand-ins for storage, IndexedDB, the browser and the server. That shows what the code does, not what a browser does. The second reader ran them again, the squares with a smaller sample, and got the same results.

Short names: client = `lib/alerts/client.ts`, screen = `app/_components/alerts-settings.tsx`, upkeep = `lib/alerts/upkeep.ts`, sender = `supabase/functions/push-sightings/index.ts`.

The most serious points: 7.27 (after "Clear this device" the exact place of home can come back on the phone), 7.1 (alerts go on while the app says they are off), 7.28 and 7.11 (the app says alerts are on, but none can come), 7.9 (one failed request and nobody is alerted), 7.2 and 7.3 (alerts for the wrong places, or to an old address). Several fixes are in group B only because they send the server something it doesn't get today, or sooner.

6.22 to 6.25 and 6.29 are in this area's files too and are not repeated here. 6.22 was checked again in the code and is right.

## Bugs (area 7)

### 7.1 If ICEPik closes while alerts are being turned on, alerts keep coming although the app says they are off
- Group: B (the browser ends the subscription with its push service at an opening where nothing is sent today). Stage: 2 (serious, and it touches no style and no translators' file). Risk: low. Effort: small. Recommend: yes, first of this area with 7.27.
- How often: really rare in normal use. Approved before the owner's rule for rare problems, and asked again: yes, in stage 2 (24 December 2026).
- Seen in a browser: the app killed while it waited for the answer, then opened again. Alerts are off in the app, but the subscription, the worker and the server's row are still there. Reloading the page is harmless in Chromium: the page hears that its request was cut off and ends the subscription; only the row stays.
- Where: client:317-388 (`enableAlerts`, `finishEnabling`), 238-251 (`prepareAlerts`), 254-262 (`releaseAlerts`); upkeep:69-82
- Problem: turning on goes: browser subscription, row on the server (`createPushSubscription`, client:353), and only after the answer the phone's own copy and `on: true` (375-382). If the page goes away in between, the row and the subscription exist, but the phone has `on: false` and no id to delete the row with. Nothing repairs this at the next open: every job in upkeep needs `on`. Only opening the Alerts screen again, in Settings or the setup, does (client:245: `if (!device || !readAlertSettings().on) await subscription.unsubscribe()`), and so do Clear this device and deleting the account.
  Steps: Settings, Alerts, tick the box, Turn on alerts, Allow; close the app or lose the page before "Alerts are on". From then on the phone gets "Patrol reported / Open ICEPik for details." for every sighting in the squares (`compose` in `public/sw.js:247-249`, because there is no copy), while ICEPik shows alerts as off, without a Turn off button. The server keeps the squares around home for 30 days, against what the person sees.
  Run in Node: after the page is lost, `settings.on` is false, 1 row on the server, a subscription and a worker on the phone; `refreshAlerts()` at the next open answers "off" and does nothing.
  Smaller, same cause: closing the tab (instead of leaving the screen) on the Alerts screen with alerts off leaves the worker registered, against `docs/database-handoff.md:826` ("leaving that screen with alerts off removes them again"). That worker does nothing by itself.
- Fix: in `useAlertsUpkeep`, once per page load, when `enabled` and not `on`: look for a registration, and if it holds a subscription call `releaseAlerts()`. That exists already: unsubscribe, delete the copy, unregister. Only with a subscription, so that a second tab that merely shows the Alerts screen keeps its worker. A tab opened while another one is turning alerts on would still undo that; the check in 7.27 then turns it into a clean failure. The row on the server can't be deleted (its id is lost); it goes when the next push to it is answered with 404 or 410, or after 30 days.
- Checks: none. Add to `alerts-flows.mjs` part "stop": hold back the answer to `push_create`, kill the page (`Page.crash`) and open it again, expect no worker and no subscription. Part "fresh" must still find nothing.
- Done in stage 2: the next open with alerts off ends a subscription that was left behind. A worker without one stays, because another tab may show the Alerts screen. The row on the server goes with the next push to it, or after 30 days. Checks: `alerts-flows.mjs` (`stop`), which failed on the code before.

### 7.2 A place or distance changed during "Turning on…" never reaches the server
- Group: B (one more update is sent). Stage: 2. Risk: low. Effort: small. Recommend: yes.
- Where: client:302 (`cells` worked out at the tap), 373-382 (`finishEnabling`), 613 (`updateAlertSettings`); screen:217-231, 282-293 (switches and slider stay usable while `busy`)
- Problem: the squares and the places are fixed at the tap, but the settings are read again after the server's answer: `const settings = readAlertSettings()`, then `places: copyPlaces(places)` and `saveAlertSettings({ ...settings, on: true })`. A change in between ends at `if (!current.on) return { ok: true, status: null }`, so nothing is pending and nothing is sent.
  Steps: on a slow connection tap Turn on alerts in Settings and, while it says "Turning on…", switch Work on (or Home off, or choose 5 miles). Alerts are on, the switch shows the new choice, the server has the old one. It stays so until another change or the next open (or a return to the page after more than an hour): no alerts for Work, or alerts for a place that is switched off.
  Run in Node: settings watch home and work, the server has the 9 squares of home, the copy has 1 place, nothing pending, no further call.
- Fix: after `on: true` is saved, compare `cells` with the squares of the settings as they are now and call `scheduleSync()` when they differ (`sameCells`, `alertCells` and `watchedPlaces` are there), and write the copy from the same settings. Making the switches unavailable while `busy` would send nothing new, but people see it.
- Checks: none. Add to `alerts-flows.mjs` part "enable".
- Done in stage 2: the phone's copy is written from the settings as they are when the answer comes, and the squares are sent again if they differ from those of the tap. Checks: `alerts-flows.mjs` (`enable`), which failed on the code before.

### 7.3 When the network comes back, a changed subscription is not sent, only the squares
- Group: B (the new address is sent sooner). Stage: 2. Risk: low. Effort: small (one line). Recommend: yes.
- Where: client:545-549 (`retryPending`: `pending ? syncServer(null) : "ok"`), 439-440, 468-475, 497-498
- Problem: the comment at 439 says "Sends the current squares (and a new endpoint, when the browser changed it or the worker couldn't hand it over)", but `syncServer` sends the endpoint only when it is given the subscription, and `retryPending` gives it `null`. Steps: the browser replaces the subscription and the worker can't tell the server (it sets `needsRenew`); ICEPik, still loaded, comes back to the front after more than an hour while the phone has no network yet (or the network goes just after ICEPik has loaded), so `refreshAlerts` fails and leaves `pending`; the network comes back. `retryPending` sends the squares and clears `pending`, but the new endpoint stays unsent for at least an hour (`msSinceRefresh() >= HOUR_MS`) or until the next open. Until then alerts go to an address that no longer exists. When its push service answers 404 or 410, the sender deletes the row, and the next open says "Alerts stopped because this phone's subscription ended."
  Run in Node: calls after "back online": `update` without an endpoint, `pending` gone, `needsRenew` still true, the server has the old endpoint.
- Fix: let `retryPending` call `refreshAlerts()` when something is pending. It checks permission and the subscription too.
- Checks: `alerts-flows.mjs` parts "sync" (offline, lines 876-888) and "stop" (`needsRenew`, 966-978) test the two halves alone. Add both together.
- Done in stage 2: back online, a waiting change is sent by a whole refresh, with the new address. Check: `alerts-flows.mjs` (`stop`), which failed on the code before.

### 7.4 The Alerts screen checks only once whether alerts are possible and ready
- Group: C. Stage: 3, together with 6.22 (same effect). Risk: low. Effort: small. Recommend: yes.
- Where: screen:65 (`useState(alertSupport)`), 89-101 (effect with `[]`), 149 (the only `setSupport`); client:180-186, 238-251
- Problem: three ways to get stuck until the screen is closed and opened again, each with a text that says otherwise:
  1. Notifications are blocked. The screen says "… set Notifications to Allow, then come back here." If the page wasn't reloaded meanwhile, the same text is still there when the person comes back, because nothing looks at `Notification.permission` again.
  2. The worker can't be registered when the screen opens (offline, or longer than the 15 seconds of `ACTIVATE_TIMEOUT_MS`). `ready` stays false: "Still needed: wait while alerts get ready", and the button answers "Alerts aren't ready yet. Wait a moment and try again." Nothing tries again.
  3. The Alerts screen is open in two tabs with alerts off. Leaving it in one tab unregisters the worker for both (client:260), while the other still says "Ready to turn on." and holds the old `registration`. (What the browser answers to a tap there was not tried.)
- Fix: put "look at support, then prepare" in one function and run it when the page becomes visible again, on `online`, and when a tap finds that alerts aren't ready. The tap itself must still subscribe without waiting (client:290-295), so a tap that wasn't ready only prepares the next one. It must not run while alerts are being turned on (7.28).
- Checks: none. `alerts-flows.mjs` can take permission away and give it back (`__perm`, line 264).

### 7.5 "Also alert near where I last opened ICEPik" comes back by itself when alerts are turned on again
- Group: B (what the server gets, and a stored setting). Stage: 2. Risk: low. Effort: small. Recommend: yes, it is a privacy point.
- Seen in a browser: option on, alerts off, alerts on again. The option was on by itself and the server had 12 squares, those of home and those around the current position.
- Where: client:417-420 (`disableAlerts`: `saveAlertSettings({ ...settings, on: false })`), 382 (`finishEnabling`: `{ ...settings, on: true }`); upkeep:109-122; screen:496-557 (the switch is drawn only while alerts are on)
- Problem: the option has its own warning, "Each time you open ICEPik, the squares around where you are replace the last ones on the server", and its own Turn on. But `lastLocation` stays true when alerts go off, by hand or by themselves. Turn alerts on again, weeks later, and the squares around where the person is now go to the server at once when the map has a position, or with the first position in the next 30 seconds. Nothing on the way says so: the switch isn't on the screen while alerts are off, and the warning that must be ticked speaks only of "the places you choose". On a phone the setup shows the switch one page later, after it happened.
  Run in Node: off, on again, `lastLocation` still true; after the first position the server's list went from 9 to 18 squares.
- Fix: save `lastLocation: false` together with `on: false`. The person then sees its warning again. `showDetails` can stay: it changes nothing outside the phone.
- Checks: none. `alerts-flows.mjs:1321-1327` covers switching it on and off. Add: on, alerts off, alerts on, expect it off.
- Done in stage 2: the option is switched off when alerts are turned on, not when they go off, so it also holds for phones where alerts are off already with the option left on. Check: `alerts-flows.mjs` (`screen`), which failed on the code before: 12 squares on the server instead of 9.

### 7.6 With location refused, the last-opened spot is still watched while the screen says there is none
- Group: B. Stage: 3. Risk: low. Effort: small. Recommend: yes; the owner chooses between the two fixes.
- Where: screen:534 (`alertText(location !== "granted" ? "lastHintNoLocation" : "lastHint")`); client:459 (`const last = settings.lastLocation ? (copy.last ?? null) : null`)
- Problem: the hint says "Location isn't allowed for ICEPik, so there is no spot to watch yet." Steps: with the option on and a spot stored, block location for ICEPik in the browser and open ICEPik. The hint says there is no spot, but `last` is still in the phone's copy and its squares are sent and renewed at every open, so alerts for the old spot go on. The same sentence also shows when location is allowed but no first position was found, for example within 20 seconds (`"unavailable"`, `lib/use-my-position.ts:75-78`); then "isn't allowed" is wrong as well.
- Fix, one of two. (1) When the answer is "denied", forget the spot (`writeCopy({ last: undefined })`) and sync, as switching the option off does (client:621). If nothing else is watched, the existing "no places are left" way then turns alerts off with its notice. This is what refusing location suggests. (2) Keep watching the spot and show "lastHintNoLocation" only while no spot is stored. In both, show the normal hint for "unavailable". No new text.
- Checks: none.

### 7.7 Coming back to an ICEPik that stayed open doesn't move the last-opened spot
- Group: B (when something is sent). Stage: 3. Risk: low. Effort: small. Recommend: the owner's choice.
- Where: upkeep:107-122; compare 69-82
- Problem: the texts say "Each time you open ICEPik, the squares around where you are replace the last ones". The spot is taken once per page load, within 30 seconds (`stored.current`, `fixDeadline.current`; the comment at 106 says "once per open"). A phone can keep the app loaded for days, and coming back to it is opening it for the person, as it is for the refresh ("on coming back after an hour", line 3). So after a trip the alerts are still about the old place, and that refresh sends the old spot's squares again.
- Fix: when coming back leads to a refresh, also set `stored.current` to false and a new deadline. Only a new position after that counts, because the effect runs when the position changes. Against it: the server learns more often where the person is, which is what the option's warning describes. Otherwise change the texts (translators).
- Checks: `alerts-flows.mjs` part "sync" covers one page load only.

### 7.8 Nobody is told when the server didn't take a change
- Group: B (a new text; when something is sent). Stage: 3, after the translations. Risk: low. Effort: small to medium. Recommend: yes, low priority.
- Where: client:436 (`void syncServer(null)`), 489-492, 507 (`return "failed"`); upkeep:71, 73, 75, 103, 121 (each `void`); screen:121-125 (`change` gets `{ ok: true, status: null }` before anything is sent)
- Problem: every caller throws the outcome away. Steps: with alerts on, switch Work off while offline, or while the server answers with an error. The switch goes off and nothing is said, but alerts for Work go on until the change gets through. That it waits is decided (`docs/database-handoff.md:831`); that the person isn't told is not mentioned there. One case never ends: squares that the server refuses (3.14). (The other refusal in the code, more than 1,000 squares, can't happen in the covered area: five places and the last spot at 5 miles need 906 at most, in northern Alaska.) And with an error while the phone stays online there is no "online" event, so the next try comes with the next change, on coming back after an hour, or at the next open.
- Fix: while `pending` is set, one line on the Alerts screen that the change isn't on the server yet. Try once more after about a minute when the answer was "failed" and the phone is online.
- Checks: `alerts-flows.mjs:876-899` has the offline case.

### 7.9 One failed question to the database, and nobody is alerted about a sighting
- Group: B (the Edge Function; the owner has to deploy it). Stage: 2 or any time: it is separate from the app. Risk: low. Effort: small. Recommend: yes.
- Where: sender:250-251 (`const targets = await fetchTargets(config, job); if (!targets) throw new Error("targets")`), 133-134, 295-298, 542-563 (`rpc`)
- Problem: the function answers the webhook "ok" first and then asks the database whom to alert. If that one request fails or takes more than 10 seconds, the job ends with the log line "unexpected". The webhook has its "ok" and doesn't come again, so everybody near that sighting gets nothing (or, on a later page, the rest of them). Each single push is tried up to three times; this read, on which all of them depend, once. `docs/database-handoff.md:1005` ("No second chances") explains why pushes and follow-on calls aren't repeated freely: a phone could get an alert twice. That reason doesn't hold here: nothing of this page has been sent yet, and `push_targets` only reads.
- Fix: in `runJob`, call `fetchTargets` up to two more times after `RETRY_WAITS_MS`, not after `GIVE_UP_MS`.
- Checks: none, see 7.22.
- Done in stage 2, as written. New checks: `alerts-flows.mjs` (`sender`), which runs the function in Node against stand-ins. **The owner has to deploy the Edge Function** for this to do anything.

### 7.10 A late answer creates the alerts' database again after "Clear this device"
- Group: C. Stage: 3. Risk: low. Effort: small. Recommend: yes.
- How often: really rare in normal use. Approved before the owner's rule for rare problems, and asked again: leave it (24 December 2026).
- Where: `lib/alerts/idb.ts:105-120` (`writeCopy` always opens with `open(true)`); client:477, 494-500, 569, 616, 638
- Problem: `disableAlerts` waits at most 10 seconds for the server and then removes everything, on purpose. An update that was already under way isn't stopped. When its answer comes, `syncServer` goes on to `writeCopy({ … })` without looking whether alerts are still on, and that creates the database again. Steps: alerts on, open ICEPik and lose the connection to a hang before the renewal is answered, Settings, Clear this device; the terms show; then the connection recovers while the page is still open. The cleared phone has a database "icepik-alerts" again: empty, or with the id, secret and push address of the row (deleted right after) if the address was new. No places; for those see 7.27.
  Run in Node: after Clear no database and no keys; after the late answer the database exists, empty.
  The comments at client:631-633 ("a write would create the copy otherwise") and `idb.ts:5-9` show that each caller has to think of this. The worker's own `writeCopy` (`public/sw.js:152-155`, "Writes only into a copy that exists: after "turn off" there is none") already does it right.
- Fix: the same rule in `idb.ts`: `writeCopy` opens with `open(false)` and does nothing without a database; only `finishEnabling` (client:375) creates it.
- Checks: `alerts-flows.mjs` part "teardown" checks that nothing is left right after the clearing. Add a held-back answer.

### 7.11 After a change of the VAPID key, phones say "Alerts are on" and get none
- Group: B (a delete is sent instead of a renewal). Stage: 3, or earlier if the key has to change. Risk: low. Effort: small. Recommend: yes, before the key is ever changed.
- Where: client:514-538 (`refreshAlerts`), 366 (`vapidKey` is stored); `public/sw.js:357-361`
- Problem: `docs/database-handoff.md:1006` says that a new key "makes every saved subscription useless" and that phones "have to subscribe again". Nothing tells them. The key a phone subscribed with is in its copy (`device.vapidKey`), but the page never compares it with `VAPID_PUBLIC_KEY`. Every open renews the useless row, the screen says "Alerts are on", the push service refuses every push (counted as "failed", and only 404 and 410 delete a row), and the phone stays silent. For someone who relies on alerts that is a false all-clear. It takes the owner to change the key, for example after a leak.
- Fix: in `syncServer`, where `device` is read, when `VAPID_PUBLIC_KEY` is not empty and `device.vapidKey` is another key: `disableAlerts("expired")`. The existing text says what to do: "Alerts stopped because this phone's subscription ended. You can turn them on again in Settings." Without "not empty", one deployment that lacks the key would turn everybody's alerts off.
- Checks: none. Add to part "stop": change `device.vapidKey` in the copy, open, expect off with the notice.

### 7.12 Notifications blocked while ICEPik is open: for up to an hour the app says both "Alerts are on." and "blocked"
- Group: B (the row is deleted sooner). Stage: 3. Risk: low. Effort: small. Recommend: yes.
- Where: upkeep:72-74 (`msSinceRefresh() >= HOUR_MS`); screen:367-371, 452 (`support === "ok" && settings.on`); `app/_components/settings-dialog.tsx:493-495`, 376
- Problem: permission is looked at only at an open, or on coming back an hour or more after the last look. Steps: alerts on, leave ICEPik open, block its notifications in the phone's settings, come back, Settings, Alerts. The line under the heading says "Alerts are on.", below it "Notifications are blocked for ICEPik…", and there is no Turn off alerts, because that part needs `support === "ok"`. The squares stay on the server although no alert can be shown.
- Fix: in `onVisible` also refresh when `Notification.permission !== "granted"`: reading it costs nothing. `refreshAlerts` then turns alerts off with the existing notice.
- Checks: `alerts-flows.mjs:948-957` covers it only with a reload.

### 7.13 When the browser drops the subscription, ICEPik says notifications were blocked
- Group: B (which text shows; it is written down this way). Stage: 3. Risk: low. Effort: small. Recommend: yes, low priority.
- Where: client:533-536 (`if (!subscription) { await disableAlerts("blocked")`); `docs/database-handoff.md:834`; the note of `alerts.stoppedBlocked` in `messages/en.notes.json` ("or the browser dropped the subscription")
- Problem: the documents decide this, but the text is wrong for it: permission is granted at this point (checked at 521). "Alerts are off because notifications for ICEPik were blocked." sends the person to the phone's settings, where notifications are allowed, and doesn't say that alerts can be turned on again. The text for "expired" fits: "Alerts stopped because this phone's subscription ended. You can turn them on again in Settings." It is also true for someone who blocked notifications and allowed them again.
- Fix: "expired" instead of "blocked" at 534-535. Update the line in the docs. The note belongs to the translators.
- Checks: `alerts-flows.mjs:959-964` looks only at "off".

### 7.14 Focus is lost after three buttons
- Group: C. Stage: 3. Risk: low. Effort: small. Recommend: yes. The same cause as 5.7 and 4.12.
- Where: screen:505-514 (Turn on, in the warning of the last-opened option), 463 (Turn off alerts, `disabled={busy}`), 566 (Send a test alert, `disabled={testing}`)
- Problem:
  - Turn on in that warning removes the group it is in, and nothing takes the focus. Cancel right beside it does: `requestAnimationFrame(() => lastSwitch.current?.focus())`.
  - The other two are `disabled` while they work, against the project's rule, written for the sighting card in `docs/accessibility-checklist.md:226` ("While busy, buttons are `aria-disabled` instead of `disabled`, so a focused button keeps focus"). Turn off can take up to 10 seconds before focus goes to the next heading. After a test alert focus never comes back. The Turn on alerts button in the same file does it right (439).
- Fix: the same line as in Cancel; `aria-disabled` for the other two (`turnOff` and `test` already return when busy). The look stays: `globals.css:1570-1575` styles both for `.secondary-button`.
- Checks: `alerts-flows.mjs:1307-1324` checks Cancel only; add Turn on. The others: none.

### 7.15 "Turning on…" has no end on a connection that hangs
- Group: B (when it counts as failed, and one delete more). Stage: 3. Risk: low. Effort: small. Recommend: yes, with 7.27.
- Where: client:351-357 (`await createPushSubscription(…)`), 255 (`releaseAlerts` waits for it); compare 404-411 (`DELETE_TIMEOUT_MS`)
- Problem: turning off has a limit of 10 seconds, because Clear this device "must finish on a stalled network too" (51-52); turning on has none. The button stays on "Turning on…" until the browser gives up, which can take minutes, and leaving the screen cleans nothing up in that time, because `releaseAlerts` first waits for the same promise.
- Fix: the same race with about 30 seconds, then the existing way for a failed request (unsubscribe, "ICEPik couldn't reach its server. Check your connection and try again."). If the answer arrives later after all with an id, delete that row with `deletePushSubscription`; id and secret are both known then.
- Checks: none.

### 7.16 The test alert isn't quite how an alert looks
- Group: C. Stage: 3. Risk: low. Effort: small (one line). Recommend: yes.
- Where: client:273-279 (`showTestAlert`); `public/sw.js:20-22, 242-243`
- Problem: "See how an alert looks on this phone", but the test leaves out `badge: "/icons/badge-96.png"`, which every real alert has. `sw.js:21` says what it is for: "Android draws the status-bar icon from this". On Android the test shows a generic sign there instead (`docs/accessibility-checklist.md:359`).
- Fix: add the badge.
- Checks: `alerts-flows.mjs:719` checks the badge of a push. `setup-flows.mjs:747-756` checks the test alert, but not its badge; it allows files from `/icons/`.

### 7.17 An iPhone that is too old is sent through the installation first
- Group: B (which text shows). Stage: 3. Risk: low. Effort: small. Recommend: yes, low priority.
- Where: client:76 (`return isStandalone() ? "ios-too-old" : "install-ios"`)
- Problem: in Safari on iOS 15 (an iPhone 7 can't go further) the screen gives the three steps for the Home Screen. Only after them does it say "Alerts need iOS 16.4 or later."
- Fix: read the version from the browser's name (`OS 15_8`) and answer "ios-too-old" at once when it is below 16.4. An iPad that says it is a Mac has no such number: keep today's way there.
- Checks: the state `alerts-ios` in `scripts/lib/app-states.mjs` pretends to be an iPhone on iOS 17.0 (around line 965), so it still shows the steps. Nothing covers the old one.

### 7.18 The three steps for an iPhone have no numbers
- Group: B (what people see). Stage: 3. Risk: low. Effort: small. Recommend: yes; the owner decides on the look.
- Where: screen:350-354 (`<ol>`); `app/globals.css:1` (`@import "tailwindcss"`, whose reset sets `list-style: none` on every `ol`); no rule gives the numbers back
- Problem: "To set that up:" is followed by three plain lines. The order matters: the last one ("then come back to Settings and Alerts") only works after the other two. VoiceOver may not read such a list as a list either (6.9). Found by area 6 too.
- Fix: numbers and an indent for this list. It changes the state `alerts-ios`, so `scripts/layout-baseline.json` would show a difference that the owner has to accept.
- Checks: `capture-layout.mjs --compare`, state `alerts-ios`.

### 7.19 Settings, Alerts starts with an empty area
- Group: B (a line and a gap go away). Stage: 3, with 6.29. Risk: low. Effort: small. Recommend: yes, together with 6.29.
- Where: screen:312-328; `app/globals.css:3015-3025`
- Problem: in Settings `shows("ask")` is always true, but what is inside shows only after alerts went off by themselves (314) or in the setup (`page === "ask"`, 325-326). So the first section is normally empty. A screen reader finds an area "Alerts" with nothing in it, followed by a second one with the same name (267). It also keeps the padding of 1.25rem and the bottom line of `.settings-section`: a line under nothing. (In the setup, line and padding are off, `globals.css:6413`; 6.29 names the empty area there.)
- Fix: draw the section only when it has something in it.
- Checks: `capture-layout.mjs --compare` will show the difference (states `alerts` and `alerts-…`), so the owner has to accept it.

### 7.27 "Clear this device" while alerts are being turned on: the exact place of home comes back on the phone
- Group: B (a delete is sent that isn't sent today). Stage: 2 (privacy; it touches no style and no translators' file). Risk: low. Effort: small. Recommend: yes, first of this area with 7.1.
- How often: really rare in normal use. Approved before the owner's rule for rare problems, and asked again: yes, in stage 2 (24 December 2026).
- Seen in a browser: with the terms on screen nothing was left. After the answer came, the database was back with the exact point of home in it, alerts were saved as on, and the server had one row.
- Where: client:325-390 (`finishEnabling`), 397-422 (`disableAlerts`), 254-256 (`releaseAlerts`); `app/_components/settings-dialog.tsx:1268-1277` (`clearDevice`), 1164 (deleting the account)
- Problem: `disableAlerts` doesn't know that alerts are being turned on. No `device` is stored yet, so it deletes nothing on the server, ends the subscription, removes the copy and saves nothing; `clearDeviceStorage()` then forgets the places and the terms show. When the server's answer to `createPushSubscription` arrives after that, `finishEnabling` goes on as if nothing had happened: it writes the copy with `places` from the tap (name, latitude and longitude of home) and saves `on: true`.
  Steps: on a connection that hangs, Settings, Alerts, Turn on alerts, Allow; while it says "Turning on…", go to Privacy, Clear this device, hold for 5 seconds, confirm. The terms show. The connection recovers while the page is still open (turning on has no time limit, 7.15). The same from a second tab, also on /demo.
  Run in Node: after Clear no database and no keys. After the answer: `icepik.alerts` with `on: true`, the exact point of home in the database "icepik-alerts", and one row with its squares on the server.
  It stays until somebody agrees to the terms on this phone and loads ICEPik once more; then alerts go off ("blocked", because the subscription is gone) and row and copy are deleted. If nobody does, the point stays on the phone, although the person was told that the device is cleared, and the squares stay on the server for 30 days or until a push to them is answered with 404 or 410. Deleting the account in that moment ends the same way, with alerts shown as on and none coming.
- Fix: in `finishEnabling`, after the server's answer and before anything is stored, ask whether the subscription still exists (`getSubscription()` on the same registration, same endpoint). If not, call the existing `undo()`, which deletes the row, and answer as a failed request does. This works across tabs too. 7.10's fix alone doesn't help, because this write is the one that may create the database.
- Checks: none. Add to `alerts-flows.mjs` part "teardown": hold back the answer to `push_create`, clear the device, let the answer through, expect no database, no `icepik.alerts` and no row.
- Done in stage 2: after the server's answer the phone asks whether the subscription is still there. If not, nothing is stored and the row is deleted. Check: `alerts-flows.mjs` (`teardown`), which failed on the code before: the database was back, alerts were on, and the server had a row.
- With 5.2 in the same build, the check failed: 5.2 drops every open request before the terms come, and with it the answer that names the row, so the row stayed on the server (the phone was clean). Turning alerts off now waits for a start that is under way, as long as it waits for its own delete (10 seconds at most). If the answer takes longer, the row can't be reached: it goes with the next push to it, or after 30 days, as in 7.1. Checks: `alerts-flows.mjs` (`teardown`), for both.
- What is still possible after this, all really rare, is 7.31.

### 7.28 Leaving the Alerts screen and coming back during "Turning on…" gives "Alerts are on" without any alerts
- Group: C. Stage: 2 (a false "on"; it touches no style and no translators' file). Risk: low. Effort: small (one line). Recommend: yes.
- Seen in a browser: General and back to Alerts during "Turning on…". The screen says "Alerts are on", and the browser has no subscription.
- Where: client:238-251 (`prepareAlerts`, 243-246), 232 (`enabling`), 325-390 (`finishEnabling`)
- Problem: `prepareAlerts` removes a subscription "left by an earlier attempt": `if (!device || !readAlertSettings().on) await subscription.unsubscribe()`. It doesn't look at `enabling`, though `releaseAlerts` does (255). Steps: on a slow connection tap Turn on alerts, Allow, and while it says "Turning on…" choose General and then Alerts again (or close Settings and open Alerts again, or open the Alerts screen in a second tab). The new screen's `prepareAlerts` ends the subscription that is just being saved. The server then answers, the copy is written and "Alerts are on" shows, but no alert can arrive. It stays so until the next open or a return after an hour; then alerts go off with "notifications for ICEPik were blocked", which isn't true either. In this app that is a false all-clear.
  Run in Node: on, one row on the server, no subscription; the next refresh answers "blocked".
- Fix: at the start of `prepareAlerts`, wait for `enabling` as `releaseAlerts` does. The second tab is covered by the check in 7.27.
- Checks: none. Add to `alerts-flows.mjs` part "screen": hold back the answer to `push_create`, change the section and come back, expect the subscription to exist while alerts are on.
- Done in stage 2: the Alerts screen waits for a start that is under way before it tidies up. A second press on "Turn on alerts" in that time joins the first one: its own request would be refused and end the subscription. Checks: `alerts-flows.mjs` (`screen`), which failed on the code before.

### 7.29 Turning alerts off by hand can be reported as "Alerts stopped because this phone's subscription ended"
- Group: B (one update and one delete less are sent). Stage: 3, with 7.10. Risk: low. Effort: small. Recommend: yes, low priority.
- Where: client:397-422 (`disableAlerts` saves `on: false` only at the end), 441-457, 503-505 (`syncServer`)
- Problem: while the delete waits for the server, up to 10 seconds, the settings still say `on: true`. An update that was waiting behind another one (`serialize`) starts in that time, finds alerts on, and is sent after the delete. The server answers "not_found", `syncServer` calls `disableAlerts("expired")`, and the person who has just turned alerts off reads that they stopped by themselves and can be turned on again. Steps: on a slow connection change the distance twice, a good second apart, and tap Turn off alerts about a second later. Nothing is lost: alerts are off in the end.
  Run in Node, with an answer time of 1.5 seconds and one call at a time as Next.js sends them: calls `update`, `delete`, `update`; reason "expired".
- Fix: a flag in the module that is set while `disableAlerts` runs for a reason of the person's own, and `syncServer` answers "off" while it is set, before it sends and after the answer. Don't save `on: false` earlier: if the page closes in between, that would make 7.1 more frequent.
- Checks: none.

### 7.30 Alerts say they are on, but a second tab that was just being opened ended them
- Group: C. Stage: 2. Risk: medium. Effort: small. Recommend: no. Found by the review of 7.9, 25 December 2026, and tried in a browser with a browser that is slow to end a subscription.
- How often: really rare. A second tab has to be opened while the first one is turning alerts on, and look for leftovers in the few hundredths of a second in which the server's answer comes.
- Problem: the second tab sees alerts that are off and a subscription, takes it for a leftover (`releaseLeftover`, `lib/alerts/client.ts`) and ends it. The first tab then says "Alerts are on" without any. The next time ICEPik opens, alerts are off, and the person has to turn them on again. It comes from 7.9.
- If it should be fixed: let only one tab at a time turn alerts on or look for leftovers (`navigator.locks`).

### 7.31 "Clear this device" around the moment alerts are turned on, or without a connection: the alerts' row can stay on the server
- Group: B (a delete is sent that isn't sent today). Stage: 3, if you want it. Risk: medium. Effort: small to medium. Recommend: yes, low, because it is about privacy. Found by the stage's review, 25 December 2026, and tried by the reviewer in a browser.
- How often: really rare, all three.
  1. Two tabs: alerts are being turned on in one, and the device is cleared in the other in those few seconds. Before the stage this was worse: the phone's copy with the place came back too.
  2. One tab: the server's answer to "Turn on alerts" comes in the fraction of a second in which the browser ends the subscription, because the device is being cleared. Before the stage it happened more easily.
  3. Alerts are on, the connection hangs for more than 10 seconds while the device is cleared, and comes back while the page is still open. Before the stage the delete then still got through, so this one is a step back: 5.2 drops every open request.
- Problem: nothing is left on the phone, and the terms show. But the row with the squares around home stays on the server, and no device knows its id any more. It goes with the next push to it, or after 30 days, as in 7.1.
- If it should be fixed: hold a lock that all tabs share (`navigator.locks`) while alerts are being turned on, and wait for it before the row's id is read for the last time; and send a delete that got no answer once more after everything is cleared. The reviewer tried all of this together in a copy: the three cases were clean, and the checks `teardown` and `stop` passed.

## Speed (area 7)

### 7.20 The code for alerts loads for everyone, also with alerts off
- Group: A, as long as the code still loads at once when alerts are on. (Waiting for the first pins would send the renewal later: that is B.) Stage: 2, after 2.27. Risk: medium. Effort: medium. Recommend: only if 2.5 seconds isn't reached without it.
- Where: `app/_components/map-app.tsx:25-32`, `setup-screen.tsx:5`, `settings-dialog.tsx:16`; client, `lib/alerts/idb.ts`, upkeep, `lib/alerts/strings.ts`, `lib/push-cells.ts`, screen
- Problem: compressed, each file alone: client and idb 4.1 KB, upkeep 0.9, strings 0.5, push-cells 0.4, the screen 3.1. Together 8.2 KB when packed as one (an estimate from the sources, not cut from a build). The screen goes with Settings in 2.27. The other five files stay with the map, though without alerts the map uses only `useAlertSettings`, `alertCategory` and a constant (the setup also `alertSupport`, Settings also `disableAlerts`). The worker itself (`public/sw.js`, 4.9 KB) loads only on the Alerts screen or with alerts on, as it should. The 99 texts under `alerts.` are 2.4 of the 21 KB of `en.json`: they belong to 1.4.
- Fix: keep `useAlertSettings`, the reason and its listeners in a small file, and `import()` client and upkeep's work at once when alerts are on, and with Settings or the setup when they are off. `enableAlerts` must run without waiting in the tap: that holds, because the Alerts screen brings the file along.
- Gain: about 4.5 KB compressed (11 KB of code to run) before the first pin for people without alerts, about 0.02 seconds at 1.6 Mbps. Small, for a change in the order of effects.
- Checks: `alerts-flows.mjs`, all parts. It waits for `window.__icepikAlerts` (client:644-664) after every load, also with alerts off, so in `next dev` the file must still load then, or the script has to change.
- Not done: tried on 25 December 2026 (3.5 KB fewer before the first pins). No gain that can be measured: 2480 (2404 to 2492) ms instead of 2460 (2414 to 2540), 9 runs each, and the 2.5 seconds are reached without it.

### 7.21 All saved places are turned into text at every render of the map screen
- Group: A. Stage: 2. Risk: low. Effort: small. Recommend: yes, mostly because it is simpler.
- Where: upkeep:97-104 (`const signature = JSON.stringify([places, customPlaces])`)
- Problem: this runs at every render of `MapApp` (after every move of the map, for example), for up to 27 places and with alerts off too. It isn't needed: `useSavedPlaces` and `useCustomPlaces` (`lib/device-storage.ts:125-128, 258-261`), whose results are passed in unchanged (`map-app.tsx:316-317`), give the same object until the stored text changes.
- Fix: compare the two objects themselves (`[enabled, on, places, customPlaces]`), and keep the rule "not on the first render".
- Gain: too small to measure with a few places.
- Checks: `alerts-flows.mjs` part "sync" (moving and removing a place).
- Done in stage 2: the two objects themselves are compared. `alerts-flows.mjs` (`sync`) covers it.

## Checks that are missing (area 7)

### 7.22 Nothing checks the sender, and nothing checks that the worker's sums stay the same as the page's
- Group: A (a new script in `scripts/`). Stage: 3. Risk: low. Effort: small. Recommend: yes.
- Where: `supabase/functions/push-sightings/`: left out of `tsconfig.json:33` and `eslint.config.mjs:16` (`supabase/functions/**`), and no script opens it. `alerts-flows.mjs:681-685` hands the worker messages it wrote itself.
- Problem: a slip in the message's names, the padding, the encryption or the list of push services shows only on real phones, and the docs say alerts haven't been tried on any (`docs/database-handoff.md:1085`). `webpush.ts` still has the openings for the RFC's worked example (`salt`, `ephemeral`, lines 64-67), but that check isn't in the repository. The distances in `sw.js` and `format.ts` say "Keep in step", and only the texts are compared (`scripts/i18n/check.mjs:236-265`).
- Today everything agrees (run in Node, and again by the second reader, the squares with a smaller sample):
  - A message built by the sender's own `buildPayload`, encrypted by `encrypt` and decrypted as a phone would: 1,126 octets, and `parseMessage` in sw.js reads it. A token from `signVapid` passes `vapidHeaderUsable`.
  - `formatDistance` in sw.js against the sums of `formatAlertDistance` in format.ts: 360,000 cases (0 to 30 km in steps of 0.5 m, miles and kilometers, en-US, es-US and id): no difference. The same without a stored locale, as in old copies.
  - Beyond the alert distance sw.js rounds up, format.ts doesn't, which is meant (the page shows no notice there): just past 1, 2 and 5 miles it reads 1.1, 2.1, 5.1 mi and 1.7, 3.3, 8.1 km against limits of 1, 2, 5 mi and 1.6, 3.2, 8 km. Never the same number twice.
  - `distanceMeters` in `sw.js:205-211` and `lib/geo.ts:13-18`: the same formula.
  - `cellOf` and `push_cell`: the same for points rounded to 0.001°, which is all the server gets (compared by reading). `cellsAround`: 7.5 million sightings within the distance of a place at the corners of its square, from 17.6° to 71.6° north, at 1, 2 and 5 miles: none outside the squares.
  - The pattern for push services is letter for letter the same in `push.ts:47-48` and sender:49-50; the table's check names the same hosts.
- Fix: one Node script (no browser, no network) with these comparisons and the RFC 8291 example. Node 22 reads `webpush.ts` directly or through the TypeScript package that is there. `index.ts` calls `Deno.serve` when it loads, so the script has to cut `buildPayload` and the list out of its text, as `check.mjs` does with sw.js.
- Checks: this is one.

## Simpler code (area 7)

### 7.23 Small things written twice
- Group: A. Stage: 3. Risk: low. Effort: small. Recommend: yes for the first four.
- Where and fix:
  - screen:25 `const MAX_PLACES = 5` is `MAX_ALERT_PLACES` in `lib/push-cells.ts:8`, a file it already imports from.
  - `app/actions/push.ts:50-54` (`ROW`, `LAST_ROW`, `LAST_COL`) repeats the grid of `lib/push-cells.ts:10-13`, from which it imports `MAX_ALERT_CELLS`. A check "is this a square of the grid" belongs beside `cellOf`. `cellsAround` lets columns up to 19999 through (`c < ROW`, line 40), the server only up to 13846: no place in the covered area reaches that, apart from 3.14.
  - client:257-261 and 412-416: unsubscribe, delete the copy, unregister, `registration = null`. One function.
  - client:567 rounds to 0.001° itself: `roundCoord` in `lib/geo.ts:24`.
  - `UUID` in `push.ts:39`: with 4.21.
  - Leave as they are: `base64UrlToBytes` in client:193 and sw.js:335 (the worker can't import), the same work in `webpush.ts:23-36`, and `secretMatches`, `digest`, `readConfig`, `reply` in both Edge Functions (each is deployed alone, and changing them means a new deployment for no gain).
- Checks: tsc, lint, `alerts-flows.mjs`.

### 7.24 Leftovers
- Group: A, the texts are B and wait for the translators. Stage: 3. Risk: low. Effort: small. Recommend: yes.
- Where:
  - screen:83, 574: `statusId` is made and set as an id, and nothing refers to it.
  - screen:270 and 306: `shows("distance")` inside a block that already asked it (264). 314: `shows("ask") &&` inside `shows("ask")` (312). 470-494 and 497-556: fragments around a single element.
  - `messages/en.json`: `alerts.screenTitle`, `alerts.back` and `error.pushEndpointTaken` are used nowhere (searched for the full names and their last parts, twice; `PUSH_ERROR_STATUS` uses `alerts.tapAgain` for that error).
  - `webpush.ts:52, 70`: `RECORD_SIZE` needn't be exported and `bodyBytes` is never called, unless 7.22 uses it. Not worth a deployment of its own: do it with 7.9.
  - Exported but used only in their own file: `watchedPlaces`, `WatchedPlace`, `SyncOutcome`, `AlertSupport` (client), `ALERTS_DB`, `AlertsKey` (`idb.ts`), `PushResult`, `PushKeys` (`push.ts`).
  - Leave: the message is padded twice, with spaces to 512 characters (`buildPayload`, sender:314-318) and by the encryption to 1,024 (`PADDED_BYTES`). The second alone makes every body the same length, but taking the first out needs a deployment for no gain.
- Checks: tsc, lint, `npm run i18n:check`.

### 7.25 What IndexedDB returns is believed, not checked
- Group: A. Stage: 3. Risk: low. Effort: small. Recommend: yes, low priority.
- Where: `lib/alerts/idb.ts:89` (`out[key] = request.result`, which is `any`), 133; client:403-404, 451, 466, 579
- Problem: the types say `device` has an id and a secret, and that `pendingOpen` is a point, but nothing looks. `public/sw.js` does (`typeof device.id !== "string"`, 354; `isPoint`, 213), and so does `parseAlertSettings` for localStorage. Only ICEPik's own code writes there, so today nothing goes wrong. With a damaged or newer record the server would answer "invalid", `syncServer` returns "failed" at every open (507), and alerts stay "on" for good without being renewed.
- Fix: in `syncServer` treat a `device` without a text id and secret like a missing one (452-457): alerts then end as "expired", with a notice.
- Checks: `alerts-flows.mjs` part "stop".

### 7.26 Comments and documents that no longer match
- Group: A. Stage: 3. Risk: low. Effort: small. Recommend: yes.
- Where:
  - `docs/database-handoff.md:818`: `lib/push-cells.ts` is "shared by the pages and the service worker". The worker doesn't use squares and can't import; the pages and the server action share it.
  - `docs/database-handoff.md:820`: the push actions return `{ ok: false, error, message }`. There is no `message` any more (`push.ts:36`).
  - `docs/database-handoff.md:825`: the in-app notice is in `lib/alerts/upkeep.ts`. It is in `map-app.tsx:538-574`. With 2.39 it would move to `lib/alerts/`; then correct the line to the new place.
  - `docs/database-handoff.md:766`: "the phone's side comes in later handoffs", and 776: "The setting's wording will tell people…". Both exist now.
  - `lib/push-cells.ts:1-5`: the comment about the squares runs on into the one about the distances, above the distances; `cellOf` has none. Move the first three lines down.
- Checks: none needed.

## Looked at, no problem (area 7)

- Who may call: `push.ts` checks every field before use (type, length, pattern, number of squares), creating needs a Turnstile token for the action "alerts" (every Vercel deployment checks or refuses), updating and deleting need the id and the 43-character secret, and the database checks the secret again by its SHA-256. The renew route refuses requests that the browser marks as coming from another site, query strings, more than 4,096 bytes and anything but five texts, and calls the same action. The sender refuses calls without its secret before reading the body, and checks each push address against the list before contacting it.
- Logs: nothing in this area logs except the sender's two fixed lines (`logSummary`, `logError`), without ids, addresses or coordinates. The renew route answers with an empty body.
- Old workers: `/sw.js` is never cached (`next.config.ts:58-67`), `updateViaCache: "none"`, `skipWaiting` and `claim`. Copies from before kilometers and before the locale are handled (`sw.js:27-40, 48, 217-221`). They are rewritten at each open, and a row not renewed for 30 days is gone, so this handling can go 30 days after the version of 23 December 2026 is live. Harmless until then.
- Two tabs with alerts on: both send the current squares, and turning off in one is seen in the other through localStorage. Only the tab that noticed shows why alerts went off by themselves.
- A push repeated after a network error can show twice on an iPhone. The docs accept that for pushes and avoid it for the follow-on call (`docs/database-handoff.md:828, 961, 965`).
- A tap on an alert: 2.1 and 2.2.
- Turning alerts off without a connection leaves the squares on the server for up to 30 days. The warning and the policy say so, and the subscription is ended anyway.

## For other areas (area 7)

- Area 4, 4.6: with alerts on, each open sends one server action for the renewal (upkeep:71), and a second when the last-opened option is on (121). They wait in the same queue in Next.js as votes, reports and photos, and nothing limits how long one may take (client:488). On a connection that hangs, a vote right after opening waits for it.
- Area 1, 1.4: the 99 `alerts.` texts are 2.4 KB of the 21 KB of `en.json`, compressed. The terms need none of them.
- Area 5: `disableAlerts` can take 10 seconds, so "Clearing…" and "Deleting…" can too, before the session ends. 7.27 belongs beside 5.2: both leave something on a cleared device. The captcha's token, reset and "broken" state exist here once more (screen:69-71, 137-155, 423-434), and four switch rows (206-231, 239-261, 471-493, 528-554), for 5.22.
- Area 5: with alerts on but notifications blocked, `settings-dialog.tsx:376, 495` say that alerts are on (7.12).
- Area 6: three places work out which places are set or watched: setup-screen.tsx:336-341 (`savedPlaceIds`), screen:111-117 and client:108-122 (`watchedPlaces`).
- Area 9: when the answer to `push_create` is lost, the phone knows the secret but not the id, so it can't delete the row (client:354-356; 7.1 and 7.15). It stays until a push gets a 404 or 410, or for 30 days. Letting `push_delete` find a row by the secret alone would close this, but it is a change to the database, so the owner's decision.
- Area 9: `/api/push/renew` carries no `Next-Action` header, so the one rate limit planned in Vercel's firewall (`docs/database-handoff.md:735`) doesn't count it. Without the right id and secret a call changes nothing, but a well-formed one costs a request to the database.

## Read (area 7)
In full, by both readers: app/_components/alerts-settings.tsx 579, lib/alerts/client.ts 665, lib/alerts/idb.ts 152, lib/alerts/strings.ts 96, lib/alerts/upkeep.ts 149, public/sw.js 397, app/actions/push.ts 181, app/api/push/renew/route.ts 74, lib/push-cells.ts 44, supabase/functions/push-sightings/index.ts 563, supabase/functions/push-sightings/webpush.ts 227, supabase/functions/push-sightings/deno.json 3. Together 3,130 lines. Nothing of the area is left unread.

Also in full, for context, by the first reader: HANDOFF.md, lib/i18n/format.ts, lib/geo.ts, lib/units.ts, lib/device-storage.ts, lib/use-my-position.ts, lib/same-origin.ts, lib/turnstile.ts, lib/supabase/admin.ts, lib/run-action.ts, next.config.ts. The second reader read HANDOFF.md, lib/geo.ts, lib/device-storage.ts, lib/use-my-position.ts and lib/same-origin.ts again. In parts, by searching: map-app.tsx, settings-dialog.tsx, setup-screen.tsx, globals.css, messages/en.json (by script), database/icepik_schema.sql (838-1106), docs/database-handoff.md, docs/accessibility-checklist.md, PLAN.md, README.md, scripts/alerts-flows.mjs, scripts/setup-flows.mjs, scripts/i18n/check.mjs, scripts/lib/app-states.mjs, AUDIT.md (areas 1 to 6), node_modules/next's action queue.

# Area 8: Styles

## Loading (area 8)

### 8.1 The terms screen waits for the styles of the whole app
- Group: A. Stage: 1. Risk: medium. Effort: medium. Recommend: yes, together with 1.1.
- Where: `app/layout.tsx:8-10` (imports `leaflet.css`, `globals.css`, `morph.css`); css, whole file.
- Problem: the stylesheet blocks the first paint. It is 24.6 KB compressed, and the rules that can match anything on the terms screen (Tailwind's reset, both colour blocks and `morph.css` included) are about 6.5 KB of that.
- When: the brief lets stage 3 wait for the translations because translators may change styles. This item belongs to stage 1 but touches the same file, so do it as one small commit that only moves rules.
- Fix: a new file `app/base.css` with `@import "tailwindcss"`, the colours, the page basics and the terms, imported by `layout.tsx` with `morph.css`. `globals.css` keeps the rest and its name, so the translators' changes still merge into it, and `map-app.tsx` imports it after `leaflet/dist/leaflet.css`. It only helps once `map-app.tsx` loads with `import()` (1.1).
  - Moves whole: 1-458, 1186-1202 (`.icon-button`), 1529-1575, 1745-1752 (`.form-error`), 2552-2652, 3243-3259 (safe areas and the phone's text size, keeping `--layout`), 3303-3306, 4166-4180, 4515-4522, 5172-5174, 5410-5561, 5733-5735, 5768-5825, 5925-5928, 7186-7200.
  - Lists that serve both screens: take out only the terms' selectors: 3308, 3834, 5109, 5128, 5180, 5918, 5949, 5956, 6002, 6017, 6039.
  - Order: every rule that would move up was compared with every rule it would jump over, twice, with two different scripts. Two things change the result. First, `.search-clear svg` (601), `.search-save svg` (611) and `.rights-card-close svg` (879) are beaten today by `.icon-button svg` (1199), which has the same weight and comes later. After the move they would win and make three icons smaller. Delete them first (8.12). Second, if `leaflet.css` moves too: its `.leaflet-container { outline-offset: 1px }` weighs the same as `:focus-visible` (417) and would then come later, so the ring round the focused map would sit 1 px instead of 2 from the map's edge. Most of that ring is off the screen or covered, but to keep it, add `outline-offset: 0.125rem` to `.leaflet-container` (992). `morph.css` would come before `globals.css` instead of after it: no rule in one competes with a rule of equal weight in the other.
  - Side effect: Tailwind only works on a file that holds one of its own `@` rules or an `@import` (`node_modules/@tailwindcss/postcss/dist/index.js`, "Quick bail check"). Without the import on line 1, what stays in `globals.css` no longer gets Tailwind's plain-colour fallbacks for `color-mix()`: 37 of the 59 (tried on a copy). The two forms look the same in every browser that knows `color-mix()`. Of the browsers Next.js builds for here (Chrome and Edge 111, Firefox 111, Safari 16.4, and newer), only Firefox 111 and 112 don't know it, and they would lose some shadows and tints. Compare the built files once for other differences.
  - `scripts/glass-contrast.mjs` reads the colours (58) and one rule of the lamp (`lavaBackdrop()`, 114-119) from `app/globals.css`. It must read both files and check the same things.
- Gain: about 18 KB less on the terms screen (about 1 KB less than that until 1.23 is done, because Tailwind's unused classes move along with its import), plus about 2.5 KB if `leaflet.css` moves too. That is 0.1 s at 1.6 Mbps, all of it before the first paint, and less to parse. A returning person downloads the same amount in two files, so ask for `globals.css` as early as the map's code, and measure the first pin as well.
- Checks: `capture-layout.mjs --compare` (its states include the terms but no page of the setup), `a11y-audit.mjs`, `glass-contrast.mjs`. No script checks every colour: compare pictures of every state before and after. Add a check that "I agree" never shows the map without its styles.
- Done in stage 1: as described. `app/base.css` (1,094 lines) holds the first screen's styles, `app/globals.css` (7,075) the rest; the rules were cut and moved by a script, and none was lost or changed but the three icon sizes of 8.12, which had no effect. Moved as well: what the screen without the map's code needs (`.map-failed`, `.list-empty`, `.link-button`) and the rules of 1.3. `.primary-button` is written twice in one rule for high contrast, so that it weighs as much as the list it came from. Compared before and after: every style of every element on 70 to 73 screens in each of eight forms (computer, tablet, phone upright and on its side; light, dark, high contrast, more contrast, less motion): no difference but positions, random names and pictures, and a control caught in the middle of a transition. Of the 4,372 pairs of rules that changed places, only the four named above ever meet. Measured against the build before it (five runs each, not calibrated; the final numbers are under "The end of stage 1"): terms after 0.73 s instead of 0.88, 238.8 KB instead of 259.6; the first pin is the same (3.72 s and 3.77). New checks in `setup-flows.mjs` (`loading`): the map never shows without its styles, and says so if they don't come. For the translators: rules that moved out of `globals.css` are now in `base.css`.

### Tailwind: numbers for item 1.23 (no item of its own)

- 1.23 is right that no Tailwind class or function is used, only its reset.
- Its unused classes, their `@property` rules and the fallback for those are 7 KB, 1.2 KB compressed: that is what `source(none)` saves.
- Tailwind also writes each `color-mix()` twice, a plain colour first and the real one inside `@supports (color: color-mix(in lab, red, red))`: 59 blocks, 9 KB, 0.7 KB compressed. It has no setting for this, but it only does so in a file with one of its own `@` rules or an `@import`, so 8.1 removes 37 of the 59 (5.5 KB, uncompressed) without further work.
- Check: changed: the notes said that only leaving Tailwind would remove these blocks. Running its step on the rest of the file showed otherwise.

## Speed in use (area 8)

### 8.2 Behind Log in and Save account, the blur covers the whole screen, though only the top 30% shows it
- Group: A. Stage: 3 (styles). Risk: medium. Effort: small. Recommend: yes, if a measurement shows the gain.
- Where: css:5585-5592 and 5737-5749 (`.modal-layer:has(.account-form) > .lava`), 5421-5533 (the blobs). Log in, Save account and the recovery screens, in Settings and in the setup, at every size.
- Problem: `.lava` covers the screen and has `backdrop-filter: blur(0.75rem) saturate(1.2) brightness(0.6)`. Its four children never stop moving (`animation: lava-a 41s … infinite`), so the browser very likely redraws the screen for each frame, blur included (how browsers are known to work, not measured here). But the map shows only through the top 30%: `--lava-fade` ends with `var(--lava-base) 30%` (css:83-90, light 240-246), which is solid. 70% of the blur is never seen.
- Fix: put the filter and the fade on `.lava::before`, 30% high, under the blobs, and give `.lava` the solid colour from 30% down only (a gradient with one hard stop). Start that solid colour about 2 px higher, under the end of the fade: two edges that only touch let the map show through as a thin line where they meet on part of a screen pixel, as the comment at 4866-4870 tells of another place. The fade's stops count from the full height, so its background size becomes `100% calc(100% / 0.3)`. The rule for light mode (5746) and the one that switches the filter off (5930-5934) move with it. Without `backdrop-filter`, `.lava` stays solid as today (5591).
  In the same change, move `will-change: transform` (5448) into the motion block at 5513: with reduced motion the four blobs never move, yet each keeps a layer of its own.
  Two scripts look for the filter on `.lava` itself and must follow: `scripts/glass-contrast.mjs:114-119` (`lavaBackdrop`) and `scripts/lib/seen-behind.mjs:27` (`*:not(.lava), *::before …`, which would switch off the darkening too once it is on `::before`), which `a11y-audit.mjs` uses.
- Gain: 70% less area to blur in each frame. This is work for the graphics chip, so it shows in frame times and battery, not in the time the main thread is blocked. A cloud machine without a graphics chip exaggerates it: judge on a real phone.
- Checks: `glass-contrast.mjs`, `a11y-audit.mjs` (states login, save, forgot, key). Compare pictures with the lamp paused, in both modes, above all around the 30% line.

### What the other effects cost (read, not measured; no item)

- **Nothing runs while it can't be seen.** The lamp is `display: none` until a form with it shows (5573). The locate pulse stops after five turns (5233). The ring round a photo cover's corner (7681) runs only while that corner waits for a tap. The rest plays once. With reduced motion or high contrast the lamp stands still or is gone.
- **The lamp on the terms screen** uses only `transform` and has no blur: the terms card has a plain see-through colour (5733), no `backdrop-filter`. The note in area 1 that there is one is wrong. The cost is four see-through layers, each larger than the screen (110vmax), drawn over each other in every frame. On a phone of 390x844 with three pixels to a point, each blob is 2785 pixels square, so up to 31 MB of graphics memory each if the browser keeps it whole (worked out, not measured). I found no cheaper way to the same picture. It is painted for the first time together with the terms, so one trial without the blobs would show whether it delays "terms visible".
- **Glass on phones** is small: the tab bar (5008), the alert card (4990), the banner and the account message (4929). Dialogs are solid pages there (3974).
- **The tab bar's highlight** moves by `--front` and `--end` (5146-5168, 4282-4299), so each frame of its 0.4 s is laid out and painted on the main thread, for the bar only. Moving it with `transform` would bend its round ends. Leave it.
- **"Submit a report" shrinking** while the map moves (3707-3731) animates `gap`, `padding` and a grid column: layout in each frame for 0.32 s, for one small button outside the page's flow. Leave it.
- **Icon movements** (area 6 asked): `stroke-width` and `stroke-dashoffset` repaint one icon for 0.32 s. On the tab bar the glass is drawn again too, a strip 66 px high. Leave it.
- **Pins** (area 3 asked): `filter: drop-shadow` (1129) is painted when a pin is made or selected. Dragging moves the finished picture. Worth a look only if moving 200 pins misses the target.
- **Fading list ends** on upright phones (`mask-image`, 4401) need one more full-screen pass while the list scrolls. A gradient in `--surface` over the list's end would give the same picture, because what lies behind is solid `--surface`. Only if scrolling is measured as slow.
- **Shadows**: only the vote buttons animate `box-shadow` (5122), for 0.15 s.
- Check: changed: the memory was given for one screenful, but the blobs are larger than the screen. The rest was read again and is right.

## Bugs (area 8)

### 8.3 Light mode: selected text is dark on blue
- Group: B (a bug; in B because the fix changes the colour of selected text in light mode). Stage: 3 (styles). Risk: low. Effort: small. Recommend: yes.
- Seen in a browser: selected words on the terms screen are #15191e on #2f6f9f, 3.27 to 1.
- Where: css:392-396 (`::selection`).
- Problem: the comment says "Selected text stays readable: white on the darker blue (5.4:1)", but the rule uses `color: var(--text)`, which is `#15191e` in light mode, on `--blue-strong`, `#2f6f9f` in both modes: 3.27:1. It needs 4.5:1. To see it: light mode, select words in the terms or in a sighting.
- Fix: `color: var(--on-fill)`, white in both modes. Dark mode stays the same.
- Checks: none (`a11y-audit.mjs` selects no text). `glass-contrast.mjs` could take the pair.

### 8.4 High contrast mode: the search box doesn't show that it has focus
- Group: B (a bug; in B because the fix changes what people see in high contrast mode). Stage: 3. Risk: low. Effort: small. Recommend: yes.
- Seen in a browser: with forced colours the box looks exactly the same before and after it gets focus.
- Where: css:564-572 (`.search input`, `outline: none`), 554-557 and 6178-6180 (`.search-field:focus-within`), 5394-5401 (the forced-colours rule that leaves it out).
- Problem: focus shows as a blue border and a `box-shadow`. In forced colours the browser paints no shadow and gives every border the same colour. The other text boxes get `outline: 0.1875rem solid Highlight` for that reason (5394), but `.search-field` is in none of the forced-colours blocks. To see it: Windows high contrast, Tab to the search box: nothing but the text cursor changes.
- Fix: add `.search-field:focus-within` to the rule at 5394.
- Checks: none (no script turns on forced colours). Playwright can, with `forcedColors: "active"`.

### 8.5 Light mode on a phone: "Remove this photo" turns white on light grey while pressed
- Group: B (a bug; in B because the fix changes a colour). Stage: 3. Risk: low. Effort: small. Recommend: yes.
- Where: css:8036-8040 (`.secondary-button:active…`), 7814-7820 (the colours of the phone's photo screen); button in `app/_components/photo-cover.tsx:441`.
- Problem: on phones the photo screen is dark in both modes and sets seven colours again (`--text: #ffffff` …), but not `--card-press`, which stays `#d3dae2` in light mode. While the button is pressed it gets that background (the rule comes after `.cover-actions .cover-quiet`, 7762-7771, and is at least as heavy) under white words: 1.41:1. The comment at 114-115 promises that words on it "stay above 4.5:1 (light)".
- Fix: add `--card-press: #25262a` to the list at 7814.
- Also there: the line above the buttons (7753, `--line`) is nearly white in light mode and hardly visible in dark mode, though the screen is the same. Changing it changes the look, so ask first (B).
- Checks: none (`a11y-audit.mjs` presses nothing).

### 8.6 The setup dialog never gets the width its rule asks for
- Group: B (either way the owner decides how wide it is). Stage: 3. Risk: low. Effort: small. Recommend: ask; without an answer keep today's width.
- Seen in a browser: at 1280x800 Settings is 709 px wide and the setup 658 px.
- Where: css:6628-6634, 6346-6348, 6704-6709.
- Problem: "Tablets and desktop: a little larger than Settings, for the pages that show two things at once" sets `width: min(60rem, 100%)`. The older rule at 6346, `.modal-layer .modal:has(.setup.split[data-layout="wide"])` with `width: min(52rem, 100%)`, is heavier (five classes and attributes against four) and wins. So the setup is narrower than Settings (56rem), not larger: about 658 px instead of 759 at 1280x800. The height from the same rule (47rem) does work. The 60rem came with commit bad3964 (23 December), the 52rem is from 14 December. Worked out from the rules, not measured. For the same reason 6704-6709 ("Tablets: as wide as Settings", 40rem) doesn't reach the setup's own pages: tablets get the wide setup too (`setup-screen.tsx:125`). It does set the width of Log in and Save account when they are opened from the setup on a tablet, because `SetupScreen` then shows `SettingsDialog` alone, without `.setup` and `.split` (`setup-screen.tsx:181-196`). So it must stay.
- Fix: to keep the look, delete line 6632 only. To get the intended width, delete 6346-6348 only. Either way keep 6704-6709, and correct the comments at 6628 (when the look stays) and 6704 (it is about Log in and Save account).
- Checks: none for its size: `capture-layout.mjs` has no state of the setup. `setup-flows.mjs` covers its use.

### 8.7 Reduced motion: a photo cover's corners still spring
- Group: B (a bug; in B because the fix changes an animation, for people who ask for less motion). Stage: 3. Risk: low. Effort: small. Recommend: yes.
- Where: css:7649-7656 (`.cover-handle::after`), 7658-7660, 7672-7676.
- Problem: "Motion … Only when motion is welcome" (5093-5099), but `transition: scale var(--motion-fast) var(--ease-pop)` stands outside any motion query, unlike the cover itself (7610). With reduced motion, tapping a corner still makes it grow past its size and settle.
- Fix: move the `transition` into the `no-preference` block at 7678.
- Checks: none.

### 8.8 Phones: the keyboard hint while choosing a spot is 14 px
- Group: B (a bug; in B because the fix changes the size of a visible text). Stage: 3. Risk: low. Effort: small. Recommend: yes, low priority.
- Where: css:6332-6336 (`.pick-key-hint`, `font-size: 0.875rem`); shown by `map-app.tsx:2503`.
- Problem: "nothing a person reads on a phone is smaller than 16px. The tab labels and the map's credits are the only exceptions" (3832). It is the only text I found that breaks this. It shows only while the map has keyboard focus, so with a keyboard connected to the phone.
- Fix: a phone rule with `font-size: 1rem` after it; the list at 3834 comes too early in the file.
- Checks: `a11y-audit.mjs` checks 16 px, but its state "pick" doesn't focus the map with the keyboard.

### 8.9 Less transparency: two dialogs keep their see-through layer
- Group: B (changes the look for people with this setting). Stage: 3. Risk: low. Effort: small. Recommend: yes, low priority.
- Where: css:7360-7366 (`.photo-viewer::backdrop`), 7419-7423 (`.post-check::backdrop`); compare 5276-5321.
- Problem: with "Reduce transparency" the layer behind dialogs is meant to hide what's behind ("the layer behind dialogs loses its blur and hides what's behind", 5277; `--overlay-solid`, 58 and 232). `.modal-layer` does that; these two stay `var(--overlay-tint)`, 40 to 60% see-through. No text sits on them, so nothing is unreadable.
- Fix: `background: var(--overlay-solid)` for both backdrops with reduced transparency. Not in the block at 5281: the rules at 7360 and 7419 weigh the same and come later, so they would win. Put it after 7423, in a block of its own with the same condition.
- Checks: none.

### 8.10 Hover colours stay on after a tap, and show on buttons that are switched off
- Group: B (changes the look). Stage: 3. Risk: low. Effort: small. Recommend: yes, low priority.
- Seen in a browser: the locate button is still in its hover colour a second after a tap on a phone screen.
- Where: on touch: css:490, 643, 793, 1035, 1195, 1242, 1369, 1549, 1558, 1566, 1651, 1997, 2169, 2696, 3439, 3473, 4966, 4997, 5781, 6226, 7083, 7457, 7524, 7658, 7732, 7768. Switched off: 1549, 1558, 1566.
- Problem: "Hover only where there's a pointer to hover with: on touch screens a tapped row would stay lit" (2817) is applied to the rows of Settings, the report form and the setup (2819-2835), and `morph.css` does the same for icons. The rules above have no such condition. `docs/accessibility-checklist.md:77` promises it for the profile menu too ("Hover colours only where a pointer can hover, so a tapped row doesn't stay lit"), but the menu's rows (7083) have none. Example: tap the locate button on a phone and it keeps `--control-hover` until the next tap elsewhere. Second, `.primary-button:hover`, `.secondary-button:hover` and `.danger-button:hover` also match a `disabled` button, so with a mouse it still changes colour; only the `aria-disabled` main button is kept still (2616).
- Fix: put the hover rules in `@media (hover: hover)`, each in its place so the order stays; add `:not(:disabled, [aria-disabled="true"])` to the three button rules, as `:active` has (5128). Then the second selector at 2617 can go. Look at 3292 in the same change: it takes the blue off the Reports tab behind a dialog only while the tab is `:not(:hover)`, so a hover that stays on after a tap keeps the tab blue, today as well. On touch screens it should hold without that condition.
- Checks: none. Not tried on a phone.

## Leftovers and structure (area 8)

### 8.11 Old rules still place notices where they no longer are
- Group: A. Stage: 3. Risk: low. Effort: small. Recommend: yes.
- Where: css:2510-2512, 2524-2530, 3760-3771, 4053-4055, 4337-4340, 4474-4480, 4511-4513, 4688-4690 (whole rules); `.notice` and `.pick-banner ~ .notice` in 4331-4335; `.notice` in 4679-4682; and in 2493-2508 the lines `position`, `bottom`, `left`, `z-index`, `width`, `max-width`, `padding`, `transform`.
- Problem: the notice is now a child of `.app` (`map-app.tsx:2001-2003`), placed by `.app > .notice` (6201-6215, 6248-6268), which is heavier and sets every one of these properties. It is no sibling of the banner, so `.pick-banner ~ .notice` and `.place-form ~ .notice` match nothing. It is only drawn when it has text, so `.notice:empty` never applies.
- Fix: delete them. Keep the colours, corners, shadow and text of 2493.
- Checks: no script looks at where the message stands: the flow scripts read the hidden copy for screen readers, and `capture-layout.mjs` has no state with a message. So compare pictures with a notice at each size, also over the banner and the naming form.

### 8.12 Rules that a later rule always replaces
- Group: A. Stage: 3 (the three icon sizes with 8.1). Risk: low. Effort: small. Recommend: yes. The three icon sizes went in stage 1, with 8.1.
- Where and why, all in css. What is shown today stays:
  - Icon sizes: `.search-clear svg` 601-604, `.search-save svg` 611-614, `.rights-card-close svg` 879-882, by `.icon-button svg` 1199 (1.5rem is shown, 1.125 and 1.25 are written). `.search-icon` 559-562, by `.icon-button svg`, 1977 and 2001; then the class in `icons.tsx:31` is unused as well.
  - Shadows from before the glass: 1012 and 1028 (by 3158), 1165 (by 4823, 4918, 5045), 1273 (by 3988 and 5036), 2446 and 2544 (by 4814), 2572 (by 5556), 3373 (by 3382), 4643 (by 5045); `.card` at 526-530 (by 3397, 4823; `.search` still needs it).
  - Blur: `backdrop-filter` at 1259 (phones 3978 switch it off, larger screens 5020 replace it); then 3978 can go. 5019 repeats 1258.
  - Focus rings: 1704-1708 and 2476-2478 (by 5080-5087; only the hidden radio buttons of the report form are left out there, and nobody sees those), `box-shadow` at 556 (by 6178).
  - Widths: 4706-4710, Know Your Rights on tablets, 44rem, by the 56rem at 2672: the layout baseline shows 896 px at 1024x768, which is 56rem.
  - Same value again: 3499 and 3504 (`border-bottom-width`), 3522 (`padding`), 1524-1527 (same as `.place-icon`, 3087), `--knob-on` in the light block (260), `display: block` of `.photo-add` (7235, by 7251), `color` for `.secondary-button` (1539, by 1555), `background` of `.consent` (2556, by 5543), `white-space: nowrap` for `.row-title` and `.row-meta` (826, by 6317), `--layout: tablet` (4539, already set at 3246).
- Fix: delete them, one group per commit.
- Checks: `capture-layout.mjs --compare` for sizes; pictures for shadows and focus.

### 8.13 Names nobody uses
- Group: A. Stage: 3. Risk: low. Effort: small. Recommend: yes.
- Where: `.button-column` css:3038-3042, 4153-4155 and its part of 4157-4160; `--font-serif` css:196; the name `"Glacial Indifference"` in `--font-sans` css:195, a font nothing loads; `[aria-checked="true"]` and `[data-icon-on]` in `app/morph.css:41-42`.
- Problem: I compared all 308 classes, 53 attribute selectors, 156 custom properties and 11 keyframes of both files with `app/`, `lib/`, `public/` and `scripts/`, names put together from pieces included (`status-`, `status-text-`, `badge-`, `cluster-`, `pin-`, `avatar-`, `avatar-tone-`). Only these are used nowhere, and `PLAN.md` and `docs/` don't mention them. No rule is there for a script alone.
- Fix: delete them.
- Checks: the type-check and the linter see nothing here; search again before deleting.

### 8.14 One file of 8,075 lines
- Group: A. Stage: 3, after 8.1 and the deletions. Risk: low. Effort: small. Recommend: yes.
- Where: css, whole file.
- Problem: the rules for one part are spread over the file: `.modal` in 32 rules, `.detail-card` in 22, `.report-row` in 21, `.notice` in 19. The condition for phones is written 16 times. That makes leftovers like 8.6, 8.11 and 8.12 easy to miss.
- Fix: cut it at its own section borders and import the pieces in the same order from `globals.css` with `@import`, which must stand at the top. The colours and page basics (lines 3-459) must become the first piece, because a rule left in `globals.css` itself would come after all the imports. The order of the rules stays. Tailwind puts the pieces together itself: tried on a copy, its result for twelve pieces was the same byte for byte as for the whole file, so comparing the built stylesheets proves the step. That holds while `@import "tailwindcss"` is still in the file. After 8.1 it isn't, and then the new `@import` lines make Tailwind work on this file again and bring back its 37 `color-mix()` fallbacks (5.5 KB uncompressed). To avoid that, import the pieces one after the other in `map-app.tsx` instead of in `globals.css`.
  `scripts/glass-contrast.mjs` reads `app/globals.css` by name (58) for the colours and one rule of the lamp, so it must read the new pieces and still check the same. Today's lines: page and desktop 460-2652; Settings 2654-3133; map extras 3135-3216; phones and tablets 3218-4790; glass, edges, motion, transparency, forced colours 4792-5408; lamp and account views 5410-5988; forced-colour edges, accessibility, approved changes 5990-6336; setup 6338-6933; profile 6935-7200; photos 7202-8032; pressed states 8034-8075.
  Don't sort the rules by component in one go: that changes which rule wins, and no script checks all of it. Do it for a part when it is changed anyway.
- Neighbouring blocks with the same condition can be joined without changing any order: 6713-6786 with 6789-6798, 5948-5989 with 6000-6090, 5108-5142 with 5158-5168 and 6162-6174 with 6185-6189 (what lies between touches none of the same elements).
- Checks: compare the built CSS file before and after; `glass-contrast.mjs`.

### 8.15 Comments that are no longer true
- Group: A. Stage: 3. Risk: low. Effort: small. Recommend: yes.
- Where: css:
  - 378 "Every scrolling surface is dark": not in light mode.
  - 4800-4810: the list of glass surfaces leaves out the phones' tab bar (5008), and "The last two blocks of the file" that switch glass off are now at 5276-5408, in the middle.
  - 5413-5414 and 5564-5570: the lamp is "behind Log in and Save account, and nowhere else" and ":has() picks these two views only": the recovery screens have it too (`account-recovery.tsx:173, 330, 476, 547`).
  - 6628 (it is not larger than Settings) and 6704 (it is only about Log in and Save account): see 8.6.
  - 2552 "before anything loads": in 1.2.
- Fix: correct them.
- Checks: none needed.

## For other areas (area 8)

- Area 1: item 1.23 stays right; numbers under "Tailwind" above. The note in "For other areas" there about a `backdrop-filter` on the terms card is wrong: it has none. With 8.1, `leaflet.css` can leave `layout.tsx:8` without changing which rule wins, as long as `map-app.tsx` imports it just before `globals.css` and the one line for the map's focus ring is added (8.1).
- Area 2: `map-app.tsx:2001` draws the notice outside the map, and `capture-layout.mjs` has no state with the setup open, so moving setup code or styles is not covered by the layout comparison.
- Area 5: `lib/avatar.ts:22` names "avatar tones in globals.css (--avatar-tone-0 to -3)"; they are classes, `.avatar-tone-0` to `-3` (css:6978).
- Area 6: `icons.tsx:31` gives the magnifier the class `search-icon`, whose only rule never wins (8.12), and no script looks for it. Gone with 8.2's commit.
- Area 3: `map-pins.ts` writes colours as numbers that also exist as tokens, such as `#8a6a00`, which is `--pin-yellow-edge` (css:181).
- All: no script checks forced colours, reduced transparency, selected text or pressed buttons. 8.3, 8.4, 8.5, 8.7 and 8.9 were all missed for that reason.

## Read (area 8)

- app/globals.css: 8,075 lines, in full, in sections.
- app/morph.css: 119 lines, in full. No problem beyond 8.13.
- postcss.config.mjs: 7 lines, in full. No problem.
- Also in full: HANDOFF.md, lava-lamp.tsx, consent-screen.tsx, icepik-app.tsx, profile-avatar.tsx. In parts, by searching: map-app.tsx, layout.tsx, the other components, map-pins.ts, lib/, scripts/ (glass-contrast.mjs, seen-behind.mjs, a11y-audit.mjs, the layout baseline by script), docs/, PLAN.md, Next's guide to CSS, the baseline build's stylesheet.
- Not read: nothing of the area.
- The second reader: app/globals.css and app/morph.css in full again, postcss.config.mjs, HANDOFF.md, layout.tsx, lava-lamp.tsx, consent-screen.tsx, icepik-app.tsx, brand-logo.tsx, split-view.tsx, lib/layout.ts and scripts/lib/seen-behind.mjs in full. In parts: setup-screen.tsx, settings-dialog.tsx, map-app.tsx, policy.tsx, photo-cover.tsx, icons.tsx, glass-contrast.mjs, a11y-audit.mjs, the flow scripts, the layout baseline by script, docs/accessibility-checklist.md, Leaflet's stylesheet and Tailwind's PostCSS step.

# Area 9: The database

## How this area was checked (area 9)
Read against the app's code of commit 0b2af95. A second reader opened every place named here and followed each point step by step. Neither reader ran SQL. I then ran the project's own files on a throwaway Postgres 16 on this machine, with stand-ins for Supabase's schemas and made-up accounts, and tried 9.1, 9.2, 9.3, 9.5, 9.7 and 9.12: all six happen. Points that need a look at the real project are marked "Unproven". The real and the demo project were not touched.

Every fix in `database/` changes something under Must stay, so it is group B and needs the owner, who also has to run it. The most serious points: 9.1 (the policy's promise about disputed photos), 9.12, 9.4 (photos may not load at all on the real project), 9.2 (the demo project can't be set up), 9.3 and 9.6. The details of 9.6 and 9.12 were given to the owner and are not in this file, because it is public.

`schema` = `database/icepik_schema.sql`, `handoff` = `docs/database-handoff.md`.

## Privacy, security and bugs (area 9)

### 9.1 Photos of a Disputed report stay in storage until the report expires, but the policy says they are deleted within an hour
- Group: B (database, or the policy text). Stage: 3. Risk: low. Effort: small. Recommend: yes. It is a promise in the terms people agree to.
- Seen in Postgres 16: two disputes, then the clean-up. The report is Disputed, the photo's row is still there, and no file is named for deletion.
- Where: schema:799-805 (in `purge_expired_links`) and :1319-1329 (`photos_to_delete`); the same functions in `database/migrations/20261217_sighting_photos.sql`. The promise: `messages/en.json:781` (`policy.privacy.photos`), `README.md:29`, handoff:1013.
- Problem: the policy says "When the report leaves the map, is disputed or is deleted, or you delete your account, its photos can no longer be viewed in ICEPik, and they are deleted from our storage within an hour." Hiding works: the row policy has `s.verification_status <> 'disputed'` (schema:1150). Deleting does not look at the status. The cleanup removes rows only when `s.expires_at <= now()` or an upload never finished, and `photos_to_delete` keeps every file of a finished photo while `s.expires_at > now()`.
- Steps: post a report with a photo and let two other accounts dispute it. Nobody can see the photo, but its file stays in the bucket for the rest of the report's life: up to about 4 hours, longer if someone confirmed it. A photo of the wrong person is the case the hiding was meant for (`PLAN.md:439`, which asked only about hiding).
- Fix: the owner chooses one.
  - (a) In a new migration and in the schema, let `purge_expired_links` also delete the photo rows of sightings that are Disputed at that moment. The files then go in the same run, and `photo_count` becomes 0. This keeps the promise and touches no text. The price: today the photos come back when the report is confirmed again; with (a) they are gone for good after the next full hour, so two throwaway accounts could remove the photos of a true report.
  - (b) Keep the behavior and correct the policy, with a new `POLICY_VERSION`, the README and the handoff doc.
- Checks: `scripts/photo-flows.mjs:902` covers the cleanup of expired pins through `/__mock/purge`, not of a Disputed one. The stand-in has the same rule (`scripts/mock-supabase.mjs`: `toDelete()` at :764 and the `/__mock/purge` handler at :815), so both places must change with (a).

### 9.2 The demo's SQL file can no longer run: it drops a column that the photo policy needs
- Group: B (a file in `database/`), a bug. Stage: 3, but fix it before anyone sets up or renews the demo project for the pitch. Risk: low. Effort: small. Recommend: yes.
- Seen in Postgres 16: the file stops at line 58 with "cannot drop column verification_status of table sightings because other objects depend on it".
- Where: `database/icepik_demo_changes.sql:58` (`alter table public.sightings drop column verification_status;`); the policy at schema:1143-1150 and in `database/migrations/20261217_sighting_photos.sql`. Instructions that lead there: the demo file's header (steps 1 and 2, "It is safe to run again"), `README.md:74`, handoff:40 and :1038. `PLAN.md:23-24` says "the demo file needs no change", which is no longer true.
- Problem: since the photos, the policy "Anyone can read the photos of active sightings" reads `s.verification_status`. Postgres refuses to drop a column that a policy depends on, also a policy of another table, unless `cascade` is given ("cannot drop column ... because other objects depend on it").
- Steps: new project, run `icepik_schema.sql`, uncomment the demo line, run the demo file: it stops at line 58, and as the SQL Editor sends the file as one piece, nothing of it stays. A new demo project then has the real map's rules (1 km, two confirmations) and no samples. On the existing demo project the documented photo steps (the migration, then this file "again") fail the same way; its older demo rules and its nightly reset stay. The photo steps haven't been done on the demo project yet (handoff:1011). `PLAN.md:102` lists the schema and the migration as tested, not this file.
- Fix: in the demo file, before line 58, `drop policy "Anyone can read the photos of active sightings" on public.sighting_photos`, and create the same policy again once the column is back. Not `cascade`, which would silently leave the photos without a read policy.
- Checks: none runs the SQL files. A run of the schema, the demo file and the demo file again on a local Postgres would show it.
- Done in stage 1: as described: the photo policy goes before the column is dropped and comes back after it. The header now says that an older demo project needs every newer migration first, in the order of their dates, and `PLAN.md:23` is corrected. New check, `scripts/demo-sql-check.mjs`: it runs the schema, the demo file, the demo file again and the photo migration with the demo file after it on a throwaway local Postgres, and reads photos as a visitor would. Before the fix 5 of its 7 checks failed (line 58, as described), after it all pass. **The owner still has to run the file on the demo project.** Nothing was run against a real project.

### 9.3 Running the recovery-keys migration again undoes a part of the photo migration
- Group: B (files in `database/`), a bug. Stage: 3. Risk: low. Effort: small. Recommend: yes.
- Seen in Postgres 16: before running the November file again, `delete_my_account()` deletes the photos. After it, it does not.
- Where: `database/migrations/20261116_recovery_keys.sql:316-334` (`create or replace function public.delete_my_account()`, without photos) and its header ("is safe to run more than once", "then fix it and run this file again"); schema:270-273 ("run the migration again to put it back"); handoff:1095. The newer version of the function: schema:570-576 and `20261217_sighting_photos.sql`.
- Problem: if the username trigger ever blocks sign-ins, the documented way back is to drop it, fix it and run this file again. On a project that has photos, that puts the old `delete_my_account()` back, which has no `delete from public.sighting_photos`. Nothing reports it. From then on, deleting an account leaves the photos of its active reports on the map, visible to everyone, until the reports expire. The policy says "their photos are deleted" (`policy.privacy.deleteAccount`), and the photos item says the same.
- Fix: say in the three places "then run 20261217_sighting_photos.sql again", which restores it. Or give the trigger's repair its own few lines of SQL in the handoff doc, so that nobody needs to run a whole migration again.
- Checks: none.

### 9.4 The files never grant the browser roles the right to read the tables, and the photos table may be missing it
- Group: B (database). Stage: 3, but the owner should run the query below now, because it is quick and only reads. Risk: low. Effort: small. Recommend: yes.
- Answer from the real project (the owner ran the query of this item on 24 December 2026): both roles have the right on all five tables. So photos can be read there, and nothing is urgent. The demo project was not asked.
  - The rights also let visitors ask for the three private tables (`profiles`, `sighting_reporters`, `sighting_votes`). That is how Supabase sets up every new table, and row level security is what keeps them out. Tried on a local Postgres 16 with the same rights and the project's own schema: a visitor gets 0 rows from all three, and a signed-in person only their own.
  - What is left of this item: the files still count on that default, so a new project may come without it. When the rights are written down, leave visitors out for the three private tables, as a second lock.
- Where: schema:106-180 (profiles, sightings, sighting_reporters, sighting_votes), :1130-1150 (sighting_photos), :1389-1426 (policies); `database/migrations/20261217_sighting_photos.sql`.
- Problem: a policy "for select to anon, authenticated" only works when the role also has the `select` right on the table. The files have many `revoke` lines but no `grant select` or `grant insert` on any table. They count on the project giving these rights to new tables by itself, which Supabase has done for years.
  - Unproven: as far as both readers remember, Supabase announced that in 2026 it stops doing so, for new projects first and in the autumn also for new tables in existing projects. Neither could look it up. Where the default is missing, a freshly made project (the demo, a scratch project) answers every read with code 42501 and the map stays empty.
  - The table to worry about on the real project is the one made last: `sighting_photos` (17 December 2026). `sighting_photo()` is `security invoker`, so without the right on that table it fails for every viewer, and each photo shows as one that couldn't be loaded, while adding one works, because those functions run with the owner's rights. The handoff doc says the photo flows "haven't run on Supabase yet" (handoff:1086).
- Fix: first ask the database (owner, SQL Editor, reads only): `select t, has_table_privilege('anon', t, 'select'), has_table_privilege('authenticated', t, 'select') from unnest(array['public.sightings','public.sighting_photos','public.profiles','public.sighting_reporters','public.sighting_votes']) t;`. For the first two tables both answers must be true, for the other three the second one. Then write the rights into the schema and a migration: `select` on sightings and sighting_photos to anon and authenticated, `insert` on sightings to authenticated, `select` on the three private tables to authenticated. Where the default exists, this changes nothing.
- Checks: none. `scripts/supabase-live-checks.mjs` reads neither sightings nor photos, so it would not notice.

### 9.5 The rule that removes a house number also removes the number of a numbered street
- Group: B (database). Stage: 3. Risk: medium (a rule that is too narrow lets a house number through). Effort: small. Recommend: yes, with the next migration.
- Seen in Postgres 16: the rule turns "200 South" into "South".
- Where: schema:329-330 (`prepare_new_sighting`), the same line in `20261217_sighting_photos.sql`. The label comes from `app/api/reverse/route.ts:89-101` and `app/_components/report-form.tsx:208-219`, or is typed.
- Problem: `'^\s*\d+(-\d+)?[a-z]?\s+(?!block\y)'` drops every leading number that is followed by a space, unless the word "block" comes next. ICEPik covers the whole country, and some streets begin with a number that is their name. Both readers ran the same pattern in Node: "200 South" becomes "South", "300 East & 400 South" becomes "East & 400 South", "8 Mile Road" becomes "Mile Road". "5th St & Market St" stays, as intended.
  - Steps: post in Salt Lake City with the suggested "200 South". The form shows "200 South", and the finished sighting says "South" on everybody's map. The reporter sees it only on the card that opens after posting, and can't change it.
  - Second, the label is written in the reporter's language since `place.blockOf` is a message. A translation that starts with the number and doesn't go on with the word "block" would lose its number too ("1200 de N Broad St" becomes "de N Broad St"). This matters only if the suggestion ever contains a block, see 3.12.
- Fix: keep the number when what follows is only a direction and then the end or "&", and before "Mile", for example `(?!block\y|(north|south|east|west|[nsew])\s*(&|$)|mile\y)`. Tried in Node: the three examples stay whole, "1234 N Broad St" and "1234 South Broad St" still lose their number; a typed "1234 South" would keep it. For the translations, which are the translators' files: a note at `place.blockOf` in `messages/en.notes.json` that a label starting with `{block}` must go on with "block", or else put the street first.
- Checks: none; `scripts/mock-supabase.mjs:667` stores the label as it came, so no script can see it.

### 9.6 Privacy when an account is deleted
- Group: B (database). Stage: 3. Risk: medium. Effort: medium. Recommend: the owner decides.
- Where: `database/icepik_schema.sql`.
- Problem and fix: given to the owner directly on 24 December 2026, because this file is public. The details follow here once it is fixed.
- Checks: none.

### 9.7 Two votes on one sighting at the same moment can make one of them fail
- Group: B (database), a bug. Stage: 3. Risk: low. Effort: small (two words). Recommend: yes, with the next migration.
- Seen in Postgres 16: with both votes held just before the recount, one ends with "deadlock detected" and only one vote is stored. With `for no key update` both are stored and counted.
- Where: schema:401-405 (`refresh_sighting_votes`: `perform 1 from public.sightings ... for update`)
- Problem: the comment says "the second recount waits here and then counts both votes". Before that line, the foreign key check of the new vote row has taken a KEY SHARE lock on the same sighting (Postgres runs triggers by name, and the check's name comes first), and FOR UPDATE conflicts with it. When both votes are past that check before either reaches the FOR UPDATE, each waits for the other, and Postgres ends one with a deadlock error (40P01) after about a second. `failure()` in `app/actions/sightings.ts` turns that into `generic`: "Something went wrong. Please try again." Trying again works. The moment is very short, so it is rare; it can happen when many people stand at the same raid. 
- Fix: `for no key update` in place of `for update`. It still makes two recounts wait for each other, but does not conflict with the foreign key check.
- Checks: none; needs a real Postgres with two connections.

### 9.8 After an account was deleted on another device, posting and voting only say "Something went wrong"
- Group: B (the error code of a server action changes). Stage: 3. Risk: low. Effort: small. Recommend: optional, low priority. It clears up by itself within an hour.
- Where: `app/actions/sightings.ts:180-187` (`failure`); in the database schema:338-348 (no profile row, so `posts_this_hour` is null and the check passes), :371-372 and :533-534 (the insert then breaks the foreign key to `profiles`).
- Problem: an access token is accepted until it expires, 1 hour by default, also after its account is gone. Steps: log in to one saved account on phones A and B, delete the account on A, post or vote on B. The database refuses with code 23503 (foreign key). `failure()` knows P0001 and 42501; everything else is `generic`, "Something went wrong. Please try again.", and trying again gives the same until the token runs out.
- Fix: treat 23503 as `sessionExpired` when the message names one of the two keys to profiles (`sighting_reporters_reporter_id_fkey`, `sighting_votes_voter_id_fkey`). On a vote, 23503 can also mean that the sighting was deleted in that instant. The text of that code, "Your session has expired. Reload the page and try again.", names the cause, but reloading helps only once the token has expired. A really helpful answer belongs to 5.10 (say that the account is gone and offer Log in).
- Checks: none; the stand-in deletes the account and its sessions at once.

### 9.9 A signed-in person can write a sighting straight to the database, past the rules that only the server action has
- Group: B (database). Stage: 3. Risk: medium. Effort: large for the area, small for the rest. Recommend: no for now; for the area it is written down as a choice (handoff:722).
- Where: schema:1411-1413 (`with check ((select auth.uid()) is not null)`), :313-357; `app/actions/sightings.ts:148-163` (`checkNewSighting`).
- Problem: with the public key and the session in their own browser, anybody can insert into `sightings` without the app. The database keeps the 100 m rounding, 5 posts an hour, the lengths, the counts, the times and the vote counts. It does not check: the covered area (`inServiceArea` is only in the server action, and `README.md:142` says "the server refuses a sighting posted there"), a house number that isn't at the start of the label ("Apt 2, 1234 N Broad St"; through the app a person can type that too), or the row's `id`, which the caller may choose. Vercel's limit on requests is passed by too. The harm is a pin at sea or in another country; no private data is reached.
- Fix: if wanted, give only the needed columns to the browser roles (`revoke insert on public.sightings from anon, authenticated`, then `grant insert (lat, lng, location_label, category, agent_count, vehicle_count, description) on public.sightings to authenticated`), which stops a chosen id. If 9.4 is done, write its `insert` right this way from the start. The area in the database needs its outline there: not before the pitch.
- Checks: none.

### 9.12 Privacy: what the hourly clean-up leaves in the database
- Group: B (database). Stage: 3, with the next migration. Risk: low. Effort: small. Recommend: yes.
- Where: `database/icepik_schema.sql`.
- Problem and fix: given to the owner directly on 24 December 2026, because this file is public. It takes direct access to the database; nothing in the app shows it. Tried on a local Postgres 16, with the fix as well. The details follow here once it is fixed.
- Checks: none.

## Smaller (area 9)

### 9.10 Parts of the database that nothing calls
- Group: B (database). Stage: 3. Risk: low. Effort: small. Recommend: optional, with the next migration; `set_my_language` first.
- Where: schema:616-627 (`set_my_language`) and :108 (`profiles.preferred_language`); :447-483 (`sightings_near`); :176 (`sighting_votes.created_at`); :146 (`verification_score`). Types: `database.types.ts`. Documented in handoff:94, 105, 114, 117, 525-546, 1087.
- Problem: a search of `app/`, `lib/`, `public/`, `supabase/` and `scripts/` finds no use, except a `verification_score: null` in the made-up sightings of two scripts.
  - `set_my_language` is worse than unused: `AGENTS.md` says never to store the language in `profiles.preferred_language`, while the handoff doc shows developers how to do it, and every signed-in browser may.
  - `sightings_near` can be called by anyone, takes exact coordinates, and does not return `photo_count`. The app does this sum on the phone on purpose.
  - `sighting_votes.created_at` keeps the moment when a person was within 1 km of a place, until the cleanup deletes the vote. No one reads it (`lib/use-my-activity.ts:26` asks for `sighting_id, vote`). The photo table leaves out its time on purpose (schema:1127-1129).
  - `verification_score` is sent with every sighting and never shown.
- Fix: drop `set_my_language`, `preferred_language`, `sightings_near` and `sighting_votes.created_at` in a migration, and take them out of the schema (its "Starting over" lines too), the types and the doc. Leave `verification_score`: it costs a few bytes. If nothing is dropped, at least correct the "Settings" sample in the doc.
- Checks: none needed; `npx tsc --noEmit` shows a forgotten use.

### 9.11 Notes and instructions about the database that are out of date
- Group: A for `docs/`, B for the comments in `database/` (the brief keeps those files as they are). Stage: 3. Risk: low. Effort: small. Recommend: yes for the first two, because they lead to a wrong step.
- Where and problem:
  - handoff:13 and :38, and schema:1460-1461: to upgrade a project with data, use `20261116_recovery_keys.sql`. The schema's own header (:5-9) names all three files, in order.
  - `database/icepik_demo_changes.sql`, header step 2: for an older demo project it names only the November file, not `20261217_sighting_photos.sql`.
  - handoff:7 "seven tables" (there are eight). Its table of `sightings` columns (from line 83) has no `photo_count`. Line 75 says "Only `sightings` is public", but the rows of `sighting_photos` can be read by everyone too. The lists of tables and functions leave out the photo ones, which appear only in the photos section.
  - Who may use the secret key: handoff:138 "only the password reset uses it", :731 "Only the password reset ... and push alerts", and :1072 (under "Done when") "only app/actions/recovery.ts imports lib/supabase/admin.ts". Three files import it: `app/actions/recovery.ts`, `push.ts` and `photos.ts`, as line 36 of the same doc says.
  - schema:141-146: the comment "Verification factor: 0.00 to 1.00 ..." now stands above `photo_count`, not above `verification_score`.
- Fix: correct them. The printed copy of the server actions in the same doc is already in area 4's and area 5's lists.
- Checks: none.

### Part 1 of stage 3: what its two reviews found and left alone

`20261229_database_fixes.sql` was run on the real project by the owner on 29 December 2026. All of these are really rare, so nothing was changed for them.

- A photo that finishes uploading just as its sighting's photos are deleted because it became Disputed can leave a gap in the order of the photos.
- Both hourly jobs may ask for the photo files to be deleted in the same minute. The second request finds nothing to do.
- A house number stays in a label when a direction with no street name follows it, such as "1234 South & Broad St" or "1234 N, Broad St": a numbered street, "200 South", looks the same. ICEPik's own suggestion is always a block, never a house number. Since `20261230_database_upkeep.sql` this is only so for numbers that end in 00 or 50.
- Running the migration while someone deletes an account can stop it with "deadlock detected". Nothing is changed then, and running it again works.
- Found by the review of the pull request: with more than about 100,000 accounts, posts and votes sent at the full hour wait a second or more, because the clean-up writes every account in one go (1.5 to 3.5 seconds with 200,000). Below that nobody notices. If ICEPik ever gets that big, save after every 500 accounts.
- Found by the same review: two photos of one report that get ready in the same few milliseconds can count as one, until the next change of its photos. If `refresh_photo_count` is changed for another reason, make the second one wait, and check 9.12 again.

The review of pull request 44 led to a second file, `20261230_database_upkeep.sql`. Its header says what it changes. Among other things, an account that is deleted during the clean-up no longer stops it; an earlier version of this list called that harmless. The owner ran the file on the real project on 29 December 2026. Two new agents tried to break it first. These really rare findings were left alone:

- A vote that is still under way when its sighting ends as the clean-up runs can bring the sighting back without its photo: the row is there, the file is gone. If it ever matters, let `photos_to_delete()` keep files until 10 seconds after the end.
- The photo of a Disputed sighting can stay in storage 20 minutes longer if its sighting is in use as the clean-up runs. Nobody can see it meanwhile.
- Changing a vote and deleting that sighting at the same moment can still collide. One of the two then fails and can be tried again.

Two effects that the owner accepted: the vote of a deleted account stays in the count until the sighting leaves the map, and a place written as "614 South" or "95 South" becomes "South" ("I-95 South" stays).

A third file, `20261231_old_sightings.sql`, deletes sightings that have left the map. Until then they stayed for good, with their exact time and place, and only the links to people were deleted. Now the clean-up counts them by month and result in `sighting_results`, for the accuracy metric, and deletes them with everything that belongs to them. The owner decided this and ran the file on the real project on 29 December 2026. Three new agents looked at it first, and what they found is fixed. The checks are the two about sightings that have left the map in `sql-check.mjs`; they fail without the file.

- The privacy notice says so too since its version of 30 December 2026: a sighting is deleted within an hour after it leaves the map, and a count per month stays. That is why the clean-up runs three times an hour: with one run, a sighting that ended just after it stayed a little longer than that. The owner ran the file while it still set one run an hour, and then its two lines with the new times by themselves, on 30 December 2026. Both jobs are active with them.
- Really rare or tiny, so left alone: each deletion makes an open map draw once more, also when the sighting wasn't on it, a few times an hour. And a vote on a sighting that was deleted a moment ago hears "no longer exists" instead of "has expired". The card closes either way.

## Already found by other areas, confirmed here from the SQL (area 9)

- 4.10: `reserve_sighting_photo` counts rows (`count(*) + 1`, schema:1248), so a place left over by a failed upload makes the next photo invisible. `photo_uploaded` (schema:1266-1282) returns a row of nulls when the photo is gone.
- 4.33: the triggers for votes and photos also update a sighting when nothing changes. It touches the same function as 9.6, 9.7 and 9.12, so do the four in one migration.
- 2.47: `select("*")` on sightings without an order or a limit.
- 2.5: `useMyActivity` ignores errors of the three private reads.

## Checked and fine, so nobody looks twice (area 9)

- Every `.from(`, `.rpc(`, `/rest/v1` and `/storage/v1` in `app/`, `lib/` and `supabase/functions/`: names, arguments and result types match the schema (first reader).
- All 20 messages the database can raise for people are in `lib/errors.ts`, word for word, and `scripts/i18n/check.mjs` checks this. `push_invalid` and `push_endpoint_taken` have their own codes there.
- The schema and the three migrations: both readers compared them with a script of their own. The 27 functions they share (the newest version of each) are the same without comments, and so are the tables, policies, grants and cron jobs. The database webhook for push alerts is in neither; the handoff doc explains that it is made by hand.
- `database.types.ts` has every function that can be called; only the 6 trigger functions are missing, as with the generator. `check_recovery_key` is typed `string` but can be null; `recovery.ts` tests for it. `p_after: string | null` was added by hand, so a fresh generation will remove it; no code that uses these types calls that function.
- Limits (first reader): label 120, details 280 (the form and the server count UTF-16 units, the database characters, so the app is never looser), counts 0 to 99, 3 photos, 1600 px, 900 KB against the bucket's 1 MB, 1,000 squares, username 3 to 20, password 15 characters: the same everywhere.
- `push_cell` and `cellOf` give the same squares for coordinates inside the grid. The address list of push services is the same in the table, `push.ts` and the sender (first reader).
- Realtime: a deleted sighting sends only its id (the table keeps the default replica identity), and the app uses only `change.old.id`. An expired one sends nothing, and the hourly cleanup changes no expired sighting, so no old row is sent again; the app removes it by its clock every 15 seconds.
- Recovery keys, push rows and tokens: row level security without policies, no rights for the browser roles, and their functions only for the secret key, except `create_recovery_key` and `has_recovery_key`, which answer only for the signed-in person.
- Through the API no one can change or delete a sighting directly, write votes, reporters or photos, or read another person's rows or an expired sighting.
- The rows that link a sighting to its reporter and votes go within an hour after it ends, as the policy says, if the hourly job runs. See also 9.12. The rate-limit hour is cleared too.
- "Verified" can be faked with two accounts, a username's existence can be tested, and Supabase's logs hold user ids: all written down as known gaps.

## For other areas (area 9)

- Area 6 (translators, `messages/`): the note for `place.blockOf`, see 9.5.
- Area 10 (scripts): `scripts/mock-supabase.mjs` doesn't shorten labels as the database does (:667), and its cleanup (:764, :815) must follow 9.1. `scripts/supabase-live-checks.mjs` tests neither sightings, votes nor photos, though the handoff doc calls it the check to pass before touching the live project.
- Areas 4 and 5: `failure()` exists twice, `app/actions/sightings.ts:180-187` and `app/actions/photos.ts:137-141` (already in area 4's list of copied code); 9.8 is one more reason for a single one. `databaseErrorCode` answers `generic` for 42501 from the browser's own calls (`settings-dialog.tsx:1156`, `account-recovery.tsx:466, 538`), where the handoff doc says to sign in again.

## Read (area 9)
In full, by both readers unless noted:
- database/icepik_schema.sql, 1466 lines
- database/icepik_demo_changes.sql, 165
- database/migrations/20261116_recovery_keys.sql, 344
- database/migrations/20261125_push_subscriptions.sql, 317 (the second reader only compared it with the schema by script)
- database/migrations/20261217_sighting_photos.sql, 432 (the second reader read the first 130 lines and compared the rest by script)
- database.types.ts, 479 (the second reader only searched it)
- For context, by both: HANDOFF.md, app/actions/sightings.ts, lib/use-live-sightings.ts, lib/use-my-activity.ts, lib/supabase/proxy.ts and server.ts, app/api/reverse/route.ts, supabase/functions/purge-photos/index.ts. By the first reader also: app/actions/photos.ts, recovery.ts and push.ts, lib/errors.ts, lib/accounts.ts, lib/sightings.ts, lib/photos.ts, lib/push-cells.ts, lib/run-action.ts and the rest of lib/supabase.

In parts: docs/database-handoff.md (not the printed code copies, and the push section only by searching), README.md, PLAN.md, supabase/functions/push-sightings/index.ts (top and its database calls), settings-dialog.tsx, account-recovery.tsx, report-form.tsx, sighting-photos.tsx, map-app.tsx, scripts/mock-supabase.mjs, photo-flows.mjs and supabase-live-checks.mjs, the policy texts in messages/en.json.

Not read: nothing of this area. The real database was not looked at.

# Area 10: Outside one area

### 10.1 Next.js 16.2.4 has known security holes that later 16.x versions fix
- Group: B (a dependency changes). Stage: 1, as a change of its own. Risk: medium. Effort: small. Recommend: yes, first after 4.1 to 4.3.
- Where: `package.json` (`next` 16.2.4), `package-lock.json`.
- Problem: `npm audit` on 24 December 2026 names this version in 39 published reports, 5 of them critical. Most are about parts ICEPik doesn't use. The ones about parts it does use: Server Actions (GHSA-p3m5-59mp-jv5r, which can make the server hang, "no workaround besides upgrading"; GHSA-955p-x3mx-jcvp), pages with a nonce in their security header (GHSA-ffhc-5mcf-pf4q; `proxy.ts` already overwrites the header this needs, so it is mostly covered), and the image address `/_next/image`, which is on unless it is switched off (GHSA-2464-fhr4-w9xw, GHSA-2xp9-vwfh-vxw4). ICEPik doesn't use that address, and on Vercel it is Vercel's own service.
- Fix: update `next` to the newest 16.x (16.5.3 on that day), which fixes all 39 and is not a new major version. Keep `eslint-config-next` at 16.2.4 for now: 16.5.3 brings a stricter rule that reports 5 places (`map-app.tsx` 497, 1162, 1305, 1358; `lib/use-my-position.ts` 143). Fix those with the split in stage 2, then update it too.
- Gain: tried in a scratch copy without changing any code: 306 KB of JavaScript for the terms screen instead of 316 KB.
- Checks: in that copy the build, `tsc`, `setup-flows` (three parts), `recovery-flows` (47), `photo-flows` (92), `alerts-flows` (131) and the layout at 390x844 and 1280x800 all pass with no difference. The other sizes and the accessibility script still have to be run with it.
- Done in stage 1: `next` 16.5.3; `eslint-config-next` stays at 16.2.4. In the lock file only Next.js and what it brings changed (its compiler, `sharp`, `postcss`, `nanoid`, `@swc/helpers`). `npm audit --omit=dev` went from Next.js and two others to two small build tools (`source-map-js`, `baseline-browser-mapping`), which no item covers. One difference for local work: `next dev` now allows only one server per folder.
- `eslint-config-next`, the owner, 24 December 2026: in stage 2, to the same version as Next.js, after the 5 places it reports are fixed. The rule isn't switched off.
- Done in stage 2: `eslint-config-next` 16.5.3, and the 5 places it reports are fixed; the rule stays on. In `lib/use-my-position.ts`, `useMyPosition` now calls back when there is no position, so the map no longer has to watch the status in an effect; the first question about the permission is asked in the effect itself. In `map-app.tsx`, a card whose sighting is gone closes in the same render, and its message comes a frame later; so does the demo's opening message. Nothing on screen changed. New checks, which pass on the code before too: `setup-flows.mjs` (`position`), for the location button's messages, how close the map goes, the demo's opening message and a sighting that is taken down while it is open. In the lock file, tools for development changed, and two tables of browser data that Next.js uses while it builds (`caniuse-lite`, `baseline-browser-mapping`): with the old and the new ones, the build gives the browser the same code.

### 10.2 The profile menu's shadow makes the map's credits hard to read on a small phone
- Group: C. Stage: 3 (style). Risk: low. Effort: small. Recommend: yes, low priority.
- Where: the shadow of `#profile-menu` and `.leaflet-control-attribution` (`app/globals.css`), 360x667 in light mode, with a saved account.
- Problem: seen in a browser. The menu of a saved account ends at 606 px and its shadow (`0 20px 48px`) reaches the credits at 648 px. The links there then have a contrast of 4.01 to 1 instead of 4.5. This is the only failure of `a11y-audit.mjs` in English that comes back every time (3 of 3 runs).
- Fix: a shorter shadow for the menu on phones, or a darker colour from the existing tokens for the links. Either changes the look a little, so the owner chooses.
- Checks: `a11y-audit.mjs --sizes 360x667 --schemes light --states key,profile-emoji` (`key` saves an account first, or the screen can't be reached).

### 10.3 Accessibility failures of the script that are no problem for people
- Group: A (only `scripts/a11y-audit.mjs`). Stage: 3. Risk: low. Effort: small. Recommend: yes, low priority.
- Where: `scripts/a11y-audit.mjs`, `scripts/lib/seen-behind.mjs`.
- Problem: looked at in pictures. (1) At 320x200 the edge of the search field is measured against a report row's red edge that is just scrolling under it: 2.52 to 1, and 2.99 to 1 in dark mode, which the script measures at this size only when asked (`--schemes dark`). (2) In `en-XA`, at 360x667 and 320x568, the status badge on a card is measured where the card fades out at its scrolling edge: 1.3 to 1. Scrolled into view it is not faded. Neither can be fixed in the app, and they hide real failures.
- Fix: leave out text inside a scroll edge's fade, and scroll it into view before measuring. For (1), measure the field with the list at its top.
- Checks: the script itself; it must still fail for a badge with a really low contrast.

### 10.4 Places where longer words don't fit
- Group: C. Stage: 3, after the translations. Risk: low. Effort: small. Recommend: yes, if Spanish or Indonesian shows it too.
- Where: `.area-stats` (`app/globals.css` 916), `.rail-item`, `.row-meta time`.
- Problem: only seen in the made-up language `en-XA`, whose texts are longer than English. (1) At 1280x800, with the wider text spacing that some readers set, the card with the numbers of verified, unverified and disputed reports cuts off its lowest line. (2) At 1024x768 the word under Reports in the side bar is a few pixels wider than the bar and touches what is beside it. (3) At 1280x800 the time in a report row reads at 3.11 to 1 while the profile menu's shadow lies over it, the same cause as 10.2. (4) At 844x390 the white badge on red reads at 4.48 to 1, 0.02 short.
- Fix: let the card with the numbers grow with its text, and let the words in the side bar wrap. Look at the real translations first.
- Checks: `a11y-audit.mjs --lang en-XA` at these sizes; 28 of the 31 failures at 1280x800 in light mode are (1).

## The pass across all areas

Done on 24 December 2026 from this file, the notes, searches and two scratch tools (knip for unused code, jscpd for copied code). Nothing was read again in full.

**The same cause behind many bugs.** Fix these the same way each time, instead of finding a new way for each item.

| Cause | Items | The same fix |
|---|---|---|
| An answer that comes late is used, although the screen, the photo or the account has changed since | 2.5, 2.6, 2.7, 2.8, 2.17, 2.46, 4.1, 4.2, 5.1, 5.8, 5.27, 6.20, 7.10, 7.27, 7.28 | Remember what the request was for, and compare when the answer arrives. Drop it, or undo it when it left something behind. |
| A request that never answers has no time limit | 1.10, 3.11, 4.8, 5.2, 5.16, 7.15 | `AbortSignal.timeout`, as `lib/turnstile.ts:43` does. A server action can't be stopped that way: stop waiting for it, and say that the result isn't known. |
| The answer is lost, but the server did the work | 4.7, 5.9, 7.1, 7.27 | Never say that it failed. Ask the server, or say that it isn't known. |
| A file of the app that loads later fails | 1.1, 1.2, 1.13, 1.15, 2.3, 3.10 | One message with a button that reloads, because the loader keeps the failure. |
| A button that is switched off or taken away loses the keyboard's place | 2.8, 2.10, 4.12, 5.6, 5.7, 6.24, 7.14 | Use `aria-disabled` while something works, and put focus on what replaces the button. |

**Items to do together**

- 4.1, 4.2, 4.3 and 4.31 (photo covers), with 4.26 if the owner approves it.
- 5.1, 5.8, 6.2 and 6.20: a new recovery key can be lost in three ways, and 5.8 changes the same code.
- 5.2 and 5.3; 7.1, 7.15, 7.27 and 7.28; 1.1, 1.2, 1.4 and 8.1; 2.3 and 3.10; 1.21 and 2.21; 2.22, 2.23, 3.2, 3.3 and 3.21; 2.45 and 4.5; 6.22 and 7.4; 6.29 and 7.19.
- Everything in `database/` as one migration, so that the owner runs one file: 9.1, 9.5, 9.7, 9.12, 4.10, 4.33, and 9.4 and 9.10 if approved. The owner has to run it on the real and on the demo project.

**Copied code**: under 1 percent in the app and the styles. What is worth sharing has an item: 1.24, 4.21, 5.19, 5.22, 6.11, 6.12, 6.13, 7.23, and 8.12 to 8.14 for the styles.

**Dead code**: every unused export has an item (1.24, 3.20, 4.22, 5.23, 6.14, 7.24, 8.13, 9.10). The color and white badges in `public/google-translate/` are used by the Translate button. The greyscale ones and the SVGs aren't used.

**Packages**: none is unused. `leaflet-providers` and its types go with 3.6. `react-dom` is named in no file, but Next.js needs it.

**Names**: nothing worth changing. What the app writes to the phone is called `remember…`, `save…` or `accept…` in `lib/device-storage.ts` without a difference in meaning, but renaming touches many files for no gain. The database says `confirm_count`, the app says "confirmed" and "Verified", and both are explained in the handoff doc.

**How data moves between the areas**

- Three hooks work when the app comes back or the connection returns, each with its own listeners: `use-live-sightings.ts` (the sightings), `use-my-activity.ts` (your own reports and votes) and `lib/alerts/upkeep.ts` (the alerts). Their answers come in any order. 2.5 to 2.7 make each one safe by itself, so joining the hooks is not needed.
- Which project (real or demo) is in use travels as a value to every client and server action, never as a shared variable. No mix-up was found.
- Everything on the phone goes through `lib/device-storage.ts` and `lib/alerts/idb.ts`, and is checked when read, apart from 7.25.
- Answers of the search service are checked field by field in the route before the app gets them.

**Folders and files not checked**

- `scripts/` (39 files): only searched, for what each check covers. They ran as part of the baseline. `scripts/supabase-live-checks.mjs` was never run.
- `messages/` and `docs/translation.md`: the translators' files, only searched.
- Read once by me, no problem: `.github/`.
- Not opened: pictures and logo sources (`design/logos/`, `docs/*-screenshots/`, `docs/figma-mobile-design/`, `docs/images/`, `screenshots/`, `public/icons/`, `public/google-translate/`), `lib/service-area.json` and `package-lock.json` as a whole, and the two copies of the web guidance skill.
- Not possible here: Safari, Firefox, real phones, screen readers, and the real or the demo Supabase project.
