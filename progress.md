# Clean-up of ICEPik: progress

New session: read [brief.md](brief.md) and this file, then go on with "What comes next".

## What comes next

Part 1 runs. "Before" pictures are done (retake desktop settings-general: the dialog is missing in the dark one). Next: build the list below on deslop/prototype, one commit per number ("1.1 ..."), then the "after" pictures, one clean-up pass, build, lint, i18n:check, REVIEW.md, the preview.

## The list

Every decision is open. "Not built" means safety text: only suggested in REVIEW.md.

| Number | Change | Decision |
|---|---|---|
| 1.1 | Name this place: delete the example "For example: Mom's house" | open |
| 1.2 | Profile menu: delete "Save your account to get a profile picture of your own." | open |
| 2.1 | Phones, Reports: no Nearby/Search tabs; results take the list's place | open |
| 2.2 | Empty, loading and error states: no dashed icon box | open |
| 2.3 | Desktop panel: delete the Know Your Rights card (the rail has it) | open |
| 3.1 | Alert card: no pin icon beside the address | open |
| 3.2 | Delete it for everyone?: question on its own line, two equal buttons | open |
| 3.3 | Your own card: delete "You posted this sighting, so you can't confirm or dispute it." | open |
| 4.1 | Covering photos: one Next button instead of two | open |
| 4.2 | Already reported nearby?: a chevron on each row | open |
| 4.3 | Details: delete the placeholder "What did you see?" | open |
| 4.4 | Details: the counter shows only near the limit | open |
| 5.1 | Alerts tab opens the alerts settings directly | open |
| 5.2 | General: "stay on this device" said once | open |
| 5.3 | Settings: delete the sentences that repeat their title | open |
| 5.4 | Privacy: Delete my account is a row like Clear this device | open |
| 5.5 | Alerts: delete "Choose up to 5 places to get alerts for." | open |
| 5.6 | Safety text, not built: "never sent anywhere" isn't right once alerts are on | open |
| 6.1 | Delete "Needed to delete a saved account." and "Needed to make a recovery key." | open |
| 6.2 | Username and recovery key rules show as an error, not all the time | open |
| 7.1 | Setup: "Step 1 of 5" only for screen readers | open |
| 7.2 | Setup, account: delete two hints that repeat their label | open |
| 7.3 | Setup: delete "the setup steps aside" | open |
| 7.4 | Safety text, not built: "Everything stays on this device" isn't right with alerts | open |
| 8.1 | Know Your Rights: cards without an outline | open |
| 8.2 | Safety text, not built: drop "Trusted resources to keep close at hand." | open |
| 9.1 | No more " · " between words | open |
| 9.2 | Theme choice: delete its two hints (Settings and setup) | open |

## Facts

- origin/main that the prototype starts from, and that the "before" pictures show: 475ecf2
- `before/phone` (390x844 at 2x) and `before/desktop` (1280x800): every screen of main in light and dark, taken with `tools/shoot-all.mjs`. Names starting with x-, y- and z- are screens the repo's checks don't have.
- Take pictures again: `tools/run-look.sh with <worktree> -- env ICEPIK_REPO=<worktree> node <notes>/tools/shoot-all.mjs <folder> phone`
- Commits name no AI model and have no Co-Authored-By or session lines (AGENTS.md).
- vercel.json on deslop/prototype stops Vercel builds; it is deleted in the last push of each part.
