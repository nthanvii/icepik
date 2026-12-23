# Text fixes for the owner's approval

en-XA is a fake language with longer, accented English in brackets. It stands in for translations, which are usually longer than English.

A layout fix is built in so it can be seen, but it stays a suggestion until its number is approved. A new wording goes into the app only once it is approved.

## 0. look/base (the theme choice, shared by all four looks)

The setup now also asks about light or dark, so two texts in Settings are no longer complete. Their words in the app are unchanged.

### 0.1 `settings.setupIntro`

Where: Settings, General, above "Open setup".

- Today: "Go through your account, location, saved places and alerts again, one step at a time."
- Suggested wording: "Go through light or dark, your account, location, saved places and alerts again, one step at a time."
- It fits: 2 lines at 390 px, as today, and 3 lines instead of 2 at 360 px. Nothing is cut off and nothing scrolls sideways.

| Before | After |
| --- | --- |
| ![Today's text](fixes/0.1-before.webp) | ![The suggested text](fixes/0.1-after.webp) |

### 0.2 `settings.setupIntroDemo`

Where: the same place, on the demo.

- Today: "Go through your account, location, saved places again, one step at a time."
- Suggested wording: "Go through light or dark, your account, location and saved places again, one step at a time." (It also adds the missing "and".)
- It fits: 2 lines at 390 px, as today, and 3 lines instead of 2 at 360 px.

| Before | After |
| --- | --- |
| ![Today's text](fixes/0.2-before.webp) | ![The suggested text](fixes/0.2-after.webp) |

## 5. floating-bar (today's style, the one that was chosen)

**All 29 numbers were approved on 22 December 2026.**

The four looks were turned down on 22 December 2026, so lists 1 to 4 stay empty. This list has every text on any screen that doesn't fit, in English or in en-XA.

**In English, nothing fails any more** at 390x844, 360x667 and 1280x800 (`fit.mjs --lang en`: 0 problems in 188 states). Everything below is en-XA. No words were changed to make them fit. 5.1 to 5.6 change the layout, 5.7 stays as it is, and the rest are listed after them.

List 0: both wordings were approved on 22 December 2026, and are in the app word for word.

### 5.1 The names in the bottom bar (`nav.rights`)

Where: phone, 19 screens, such as home, map-only, alert.

- Fix: The bar shares its width by the length of the names, and a long one goes onto a second line. In today's app it runs off the bar, over its neighbour, and makes 51 screens scroll sideways.
- Status: **approved with the bar**

| Today | Now |
| --- | --- |
| ![Today](fixes/5.1-before.webp) | ![Now](fixes/5.1-after.webp) |

### 5.2 "Submit a report" (`map.report.start`)

Where: phone, 5 screens, such as home, map-only, profile.

- Fix: The button stops beside the locate button, and long words go onto a second line.
- Status: **approved**

| Today | Now |
| --- | --- |
| It fitted, or the screen could not be opened. | ![Now](fixes/5.2-after.webp) |

### 5.3 The hint in the search box (`map.search.placeholder`)

Where: phone, 15 screens, such as home, map-only, alert.

- Fix: The box runs the whole width of the phone. English shows in full from 360 px. en-XA is twice as long and ends in "…"; only a short translation can solve that, so the note for translators asks for at most 30 letters.
- Status: **approved**

| Today | Now |
| --- | --- |
| ![Today](fixes/5.3-before.webp) | ![Now](fixes/5.3-after.webp) |

### 5.4 The hint in the box for naming a place (`map.naming.placeholder`)

Where: phone, 1 screens, such as name.

- Fix: The form runs the whole width, so English shows in full, also at 360 px, where it is cut off today. A longer hint is still cut off, because this box always has the cursor in it, and browsers don't show "…" then. Only a short translation can solve that.
- Status: **approved**

| Today | Now |
| --- | --- |
| ![Today](fixes/5.4-before.webp) | ![Now](fixes/5.4-after.webp) |

### 5.5 "Not sure" in Agents and Vehicles (`report.countPlaceholder`)

Where: phone, 7 screens, such as report-form, report-nearby, report-error.

- Fix: A longer hint ends in "…" instead of being cut through a letter.
- Status: **approved**

| Today | Now |
| --- | --- |
| ![Today](fixes/5.5-before.webp) | ![Now](fixes/5.5-after.webp) |

### 5.6 "Password" and "Forgot password?" on Log in (`settings.loginForgot`)

Where: phone, 2 screens, such as login, login-error.

- Fix: They share the line and wrap beside each other. In today's app they overlap.
- Status: **approved**

| Today | Now |
| --- | --- |
| ![Today](fixes/5.6-before.webp) | ![Now](fixes/5.6-after.webp) |

### 5.7 "Reports" in the side bar (`nav.reports`)

Where: desktop, 15 screens, such as home, map-only, alert.

- Fix: No change: as in today's app, the word touches both edges of the bar when it is this long. Breaking it in the middle looked worse. If a real language needs it, the bar can be made a little wider.
- Status: **approved**

| Today | Now |
| --- | --- |
| ![Today](fixes/5.7-before.webp) | ![Now](fixes/5.7-after.webp) |

### Texts that only take one more line

These grow onto an extra line in en-XA, as the page is meant to. Nothing is cut off and nothing overlaps, so the extra line is the fix. Status of all of them: **approved**. They do the same in today's app, except on the ten screens it can't open in en-XA.

| Number | Text | Where | Now |
| --- | --- | --- | --- |
| 5.8 | `card.useLocation` | phone: alert, card-photos, photo-viewer and more | ![5.8](fixes/5.8-after.webp) |
| 5.9 | `map.naming.save` | phone: name | ![5.9](fixes/5.9-after.webp) |
| 5.10 | `place.searched` | phone: report-form, report-nearby, report-error and more | ![5.10](fixes/5.10-after.webp) |
| 5.11 | `section.modal > form.report-form > label` | phone: report-form, report-nearby, report-error and more | ![5.11](fixes/5.11-after.webp) |
| 5.12 | `report.photosLockedAnonymous` | phone: report-form, report-nearby, report-error | ![5.12](fixes/5.12-after.webp) |
| 5.13 | `report.post` | phone: report-form, report-nearby, report-error and more | ![5.13](fixes/5.13-after.webp) |
| 5.14 | `sighting.meta` | phone: report-nearby | ![5.14](fixes/5.14-after.webp) |
| 5.15 | `account.recoveryKeyRules` | phone: forgot, forgot-error | ![5.15](fixes/5.15-after.webp) |
| 5.16 | `form.form.account-form > div.account-card > label` | phone: forgot-demo | ![5.16](fixes/5.16-after.webp) |
| 5.17 | `report.photosLockedUntil` | phone: report-photos-wait | a second line in the button or label |
| 5.18 | `report.coverAdd` | phone: report-photo-viewer, report-photo-cover | a second line in the button or label |
| 5.19 | `report.coverRemove` | phone: report-photo-viewer, report-photo-cover | a second line in the button or label |
| 5.20 | `report.removeThisPhoto` | phone: report-photo-viewer, report-photo-cover | a second line in the button or label |
| 5.21 | `report.coverNext` | phone: report-photo-viewer, report-photo-cover | a second line in the button or label |
| 5.22 | `recovery.askButton` | phone: nokey | ![5.22](fixes/5.22-after.webp) |
| 5.23 | `alerts.understoodLabel` | phone: alerts, alerts-refused | ![5.23](fixes/5.23-after.webp) |
| 5.24 | `alerts.unsupported` | phone: alerts-unsupported | ![5.24](fixes/5.24-after.webp) |
| 5.25 | `nav.rights` | desktop: home, map-only, alert and more | ![5.25](fixes/5.25-after.webp) |
| 5.26 | `section.modal > form.report-form > label` | desktop: report-form, report-nearby, report-error and more | ![5.26](fixes/5.26-after.webp) |
| 5.27 | `report.photosLockedAnonymous` | desktop: report-form, report-nearby, report-error | ![5.27](fixes/5.27-after.webp) |
| 5.28 | `report.coverAdd` | desktop: report-photo-viewer, report-photo-cover | a second line in the button or label |
| 5.29 | `report.coverRemove` | desktop: report-photo-viewer, report-photo-cover | a second line in the button or label |

### Hints moved under their box

Approved on 22 December 2026, after the 29 numbers above, and in the app. "…" can't help in a box that has the cursor in it, so these two hints now sit under their box, where they can take two lines. This replaces the fix for `map.naming.placeholder` above. The words are the same.

- `map.naming.placeholder`: always under the box.
- `report.locationPlaceholder`: cut off in English at 360 px. It shows once the box is empty, so the report form stays as short as it was for everyone else.

![Naming a place and the report form, with the hints under their boxes](fixes/hints-below.webp)

### The report form

Asked for by the owner on 22 December 2026, and in the app.

- `report.locationPlaceholder`: "Street names, like Broad St & Girard Ave" is now "For example: Broad St & Girard Ave".
- `place.searched`: the pill has a row of its own and always stays on one line. Only a name wider than the whole form ends in "…".
- Cancel and Post sighting stay at the bottom of the screen, as in Alerts. An error shows right above them, or beside them on a phone on its side.

![The report form with its buttons in view: light, dark with an error, a small phone and a tablet](fixes/report-bar.webp)

### The safety tip

Asked for by the owner on 23 December 2026, and in the app. The words of the tip (`report.safetyTip`) are the same.

- Phones: it comes up in a small dialog after Post sighting is pressed, once per report. New texts: `report.checkTitle` "Before you post" and `report.checkBack` "Go back", both approved on 23 December 2026. The button bar is slimmer, 69 px instead of 91.
- Tablets and desktop: it is at the top of the form.
- A searched name wider than the form can be scrolled sideways, so its end isn't lost.

![The report form and the question before posting, on a phone, and the form on a tablet](fixes/post-dialog.webp)
