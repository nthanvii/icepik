# Clean-up of ICEPik: progress

New session: read [brief.md](brief.md) and this file, then go on with "What comes next".

## What comes next

Part 2 is finished except for three open numbers. Preview: https://icepik-8nkfae9j8-jawir3.vercel.app (deslop/prototype at 3b5412f, without vercel.json: **put vercel.json back before the next push there**). **Wait for the owner's answer on 6.3, 7.5 and 7.6.** Silence and general praise approve nothing. Then: change what they ask for, merge the latest main into deslop/prototype, run the checks again, delete vercel.json for a preview, and ask separately before anything goes to main.

- 6.2 and 8.1 are taken out. Their screens match the "before" pictures.
- 7.5 and 7.6 are four commits together (7061cf9, 67d0d76, a181276, cec8c90): the owner wanted fewer pages, grouped by context, and good on desktop too. To take out only one, undo its pages by hand in setup-screen.tsx.
- The checks: `tools/all-checks.sh <result file> <built worktree>` runs all of them, each with its own app (`tools/iso.sh`). Main fails some of them too; see "Checks".
- Not tried: Cloudflare's real check, real phones, VoiceOver, TalkBack, the real database.

## The list

The words of the first plan; REVIEW.md has what each number is now.

| Number | Change | Decision |
|---|---|---|
| 1.1 | Name this place: delete the example "For example: Mom's house" | approved, built |
| 1.2 | Profile menu: delete "Save your account to get a profile picture of your own." | approved, built |
| 2.1 | Phones, Reports: no Nearby/Search tabs; results take the list's place | approved, built |
| 2.2 | Empty, loading and error states: no dashed icon box | approved, built |
| 2.3 | Desktop panel: delete the Know Your Rights card (the rail has it) | approved, built |
| 2.4 | Terms: name the closed Know Your Rights card, new POLICY_VERSION 2026-12-23 | approved, built |
| 3.1 | Alert card: no pin icon beside the address | approved, built |
| 3.2 | Delete it for everyone?: question on its own line, two equal buttons | approved, built |
| 3.3 | Your own card: delete "You posted this sighting, so you can't confirm or dispute it." | approved, built |
| 4.1 | Covering photos: one Next button instead of two | approved, built |
| 4.2 | Already reported nearby?: a chevron on each row | approved, built |
| 4.3 | Details: delete the placeholder "What did you see?" | approved, built |
| 4.4 | Details: the counter shows only near the limit | approved, built |
| 5.1 | Alerts tab opens the alerts settings directly | approved, built |
| 5.2 | General: "stay on this device" said once | approved, built |
| 5.3 | Settings: delete the sentences that repeat their title | approved, built |
| 5.4 | Privacy: Delete my account is a row like Clear this device | approved, built |
| 5.5 | Alerts: delete "Choose up to 5 places to get alerts for." | approved, built |
| 5.6 | Safety text: "never sent anywhere" isn't right once alerts are on | approved, built |
| 6.1 | Delete "Needed to delete a saved account." and "Needed to make a recovery key." | approved, built |
| 6.2 | Username and recovery key rules show as an error, not all the time | rejected, taken out |
| 6.3 | Recovery key: the tick box is not stretched on touch screens | open, built |
| 7.1 | Setup: "Step 1 of 5" only for screen readers | approved, built |
| 7.2 | Setup, account: delete two hints that repeat their label | approved, built |
| 7.3 | Setup: delete "the setup steps aside" | approved, built |
| 7.4 | Safety text: "Everything stays on this device" isn't right with alerts | approved, built |
| 7.5 | Setup, Alerts: choices, then every warning, then the button (phone three pages, desktop two) | open, built |
| 7.6 | Setup, the other steps fit the screen on every device; account warnings in boxes | open, built |
| 8.1 | Know Your Rights: cards without an outline | taken back, taken out |
| 8.2 | Safety text: drop "Trusted resources to keep close at hand." | approved, built |
| 9.1 | No more " · " between words | approved, built |
| 9.2 | Theme choice: delete its two hints (Settings and setup) | approved, built |

## Facts

- origin/main that the prototype starts from, and that the "before" pictures show: 475ecf2
- `before/phone` (390x844 at 2x) and `before/desktop` (1280x800): every screen of main in light and dark, taken with `tools/shoot-all.mjs`. Names starting with x-, y- and z- are screens the repo's checks don't have.
- Take pictures again: `tools/run-look.sh with <worktree> -- env ICEPIK_REPO=<worktree> node <notes>/tools/shoot-all.mjs <folder> phone`
- Commits name no AI model and have no Co-Authored-By or session lines (AGENTS.md).
- vercel.json on deslop/prototype stops Vercel builds; it is deleted in the last push of each part.
- `after/`: the same screens of the prototype. `pairs/`: the pictures in REVIEW.md, made with `tools/pairs.py before after pairs`. REVIEW.md is written by `tools/review.py`. e- pictures come from `tools/shoot-extra.mjs`. `tools/try-changes.mjs` uses every changed control.
- Lint, i18n:check and the build pass on the prototype.

## Checks at the end of part 2

Run whole on a181276; the setup's screens again on cec8c90 (the last change to the app).

| Check | Prototype | Main |
|---|---|---|
| Build, lint, i18n:check, leftovers, glass-contrast | pass | pass |
| Setup, recovery, alerts, photo flows | pass (alerts on the second try: in the first its own app answered 404) | pass |
| fit.mjs en | pass | pass |
| fit.mjs en-XA | fails, 801 | fails, 764 |
| a11y 390x844, 844x390, 1280x800 | pass (1280: one text box edge flagged once, not when repeated) | pass |
| a11y 360x667, 768x1024, 820x1180, 1024x768 | fails, same kinds as main; 1024 also `alerts-refused`, a false alarm | fails |
| a11y 320x568, 320x200 | fails on `alert`, a false alarm: the line is over the card's red edge until the card is scrolled | fails |
| Layout comparison with the baseline | fails, old baseline; the rest is from approved numbers and 6.3 | fails |
