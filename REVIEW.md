# Clean-up of ICEPik: what I suggest

25 changes are built into the prototype. 3 more are safety texts, so they are only suggested here. Nothing is approved yet, and nothing on the live site has changed.

**How to answer:** by group, for example “Reports: all yes, except 2.3”. A number or group you don't mention stays open.

**The pictures** show the whole prototype, so you may see other numbers in them too. All are on a phone, except 2.3. The reports in them are made up.

**Least sure:** [6.2](#62-username-and-recovery-key-the-rule-shows-as-an-error), [2.3](#23-desktop-no-second-know-your-rights-card) and [3.3](#33-your-own-card-no-line-about-voting).

| Group | Changes |
|---|---|
| [1. Home and map](#1-home-and-map) | 2 |
| [2. Reports and search](#2-reports-and-search) | 3 |
| [3. Alert card and photos](#3-alert-card-and-photos) | 3 |
| [4. Report form](#4-report-form) | 4 |
| [5. Settings, all tabs](#5-settings-all-tabs) | 6 (1 not built) |
| [6. Account screens](#6-account-screens) | 2 |
| [7. Terms screen and setup](#7-terms-screen-and-setup) | 4 (1 not built) |
| [8. Know Your Rights](#8-know-your-rights) | 2 (1 not built) |
| [9. The same change on several screens](#9-the-same-change-on-several-screens) | 2 |

## 1. Home and map

### 1.1 Name this place: no example

![1.1: before and after](pairs/1.1.webp)

- **What changes (delete):** The example under the box goes. The line about where the name is kept stays.
- **Rule:** “HTML inputs only need 1 label. Don't add a sublabel except when displaying an error.”
- **Where:** Home, when you save a place on the map (`map.naming.placeholder`).
- **What someone could lose:** The idea of what to type. The example also went against the setup, which says “Give them names only you understand.”

| Old text | New text |
|---|---|
| For example: Mom's house | (deleted) |

### 1.2 Profile menu: no line about a picture

![1.2: before and after](pairs/1.2.webp)

- **What changes (delete):** The line above the menu goes for accounts that aren't saved.
- **Rule:** “Delete all text the user can act without. Don't over-explain, especially with sublabels.”
- **Where:** Home, the profile menu (`profile.saveForPicture`).
- **What someone could lose:** People no longer read that saving an account gives them a picture. The picture still appears by itself after saving.

| Old text | New text |
|---|---|
| Save your account to get a profile picture of your own. | (deleted) |

## 2. Reports and search

### 2.1 Reports: no Nearby and Search tabs

![2.1: before and after](pairs/2.1.webp)

- **What changes (layout, delete):** On phones the two tabs and the empty Search page go. The search box above does the same job: results take the list's place, and the list comes back when you clear the box, choose a place, go back or tap Reports.
- **Rule:** “Show each fact once per page.” “Be as minimal as reasonably possible. A page shouldn't feel busy or overwhelm the user.”
- **Where:** Reports on a phone (`.panel-tabs`, `map.tabs.nearby`, `map.tabs.search`, `map.search.paneTitle`). “Search an address or place” is there twice, once in the box and once under it.
- **What someone could lose:** Nothing you can do is gone. The word “Search” is no longer on a button, only in the box.

| Old text | New text |
|---|---|
| Nearby | (deleted) |
| Search | (deleted) |
| Search an address or place (the title on the Search page; the text in the box stays) | (deleted) |

### 2.2 List: no icon box in empty states

![2.2: before and after](pairs/2.2.webp)

- **What changes (delete):** The dashed box with a pin goes when the list is loading, is empty or can't load.
- **Rule:** “No glows, gradients, pulsing dots, or decorative icons.” “Use the fewest borders possible, and never nest them.”
- **Where:** Reports, on every size (`.list-empty-icon`).
- **What someone could lose:** Nothing. The words and “Try again” stay.
- **Also:** To take this one out alone, one line of code has to be settled by hand. Every other number comes out cleanly.

### 2.3 Desktop: no second Know Your Rights card

![2.3: before and after](pairs/2.3.webp)

- **What changes (delete):** The card in the panel goes. Know Your Rights stays in the bar on the left.
- **Rule:** “Show each fact once per page.”
- **Where:** Home on a desktop (`map.rights.title`, `map.rights.text`, `map.rights.view`). Phones and tablets already hide this card.
- **What someone could lose:** Someone new may miss the smaller link in the bar, and the card says what they'll find there.
- **Also:** This changes only the desktop, so the picture is from there.

| Old text | New text |
|---|---|
| Know Your Rights (the card's title) | (deleted) |
| Find trusted information and legal support. | (deleted) |
| View resources | (deleted) |

## 3. Alert card and photos

### 3.1 No pin beside the address

![3.1: before and after](pairs/3.1.webp)

- **What changes (delete):** The grey pin in the card's title goes, and long addresses get more room.
- **Rule:** “No glows, gradients, pulsing dots, or decorative icons.”
- **Where:** The alert card and the card for several sightings in one spot (`PinIcon`).
- **What someone could lose:** Nothing. The pin was the same for every status, and the status shows in the badge and the outline.

### 3.2 Delete it for everyone?: two equal buttons

![3.2: before and after](pairs/3.2.webp)

- **What changes (layout):** The question gets its own line, with Delete and Cancel side by side under it in the same size.
- **Rule:** “Align items exactly, and give sibling controls the same size.”
- **Where:** The card of your own sighting (`.confirm-row`). Today Cancel falls onto a second line and is smaller.
- **What someone could lose:** Nothing.

### 3.3 Your own card: no line about voting

![3.3: before and after](pairs/3.3.webp)

- **What changes (delete):** The sentence above “Delete this sighting” goes. The vote buttons aren't on your own card anyway.
- **Rule:** “Delete all text the user can act without. Don't over-explain, especially with sublabels.”
- **Where:** The card of your own sighting (`error.voteOwnPost`).
- **What someone could lose:** Someone who looks for the vote buttons there no longer reads why they're missing.

| Old text | New text |
|---|---|
| You posted this sighting, so you can't confirm or dispute it. | (deleted) |

## 4. Report form

### 4.1 Covering photos: one way to the next photo

![4.1: before and after](pairs/4.1.webp)

- **What changes (delete):** While new photos are still to come, only “Next photo” leads on, and “Previous” leads back. “Next” comes back once you've seen them all.
- **Rule:** “Be as minimal as reasonably possible. A page shouldn't feel busy or overwhelm the user.”
- **Where:** The report form, a photo shown large (`report.photoNext` beside `report.coverNext`). Two buttons do the same thing.
- **What someone could lose:** Nothing. I tried it with 3 photos: none is skipped, and all 3 are kept.

### 4.2 Already reported nearby?: an arrow on each row

![4.2: before and after](pairs/4.2.webp)

- **What changes (layout):** Each row gets the arrow that other rows already have, so people see they can tap it.
- **Rule:** “Make the full row clickable, with a cue that is visible before hover.”
- **Where:** The report form (`.nearby-row`).
- **What someone could lose:** Nothing. On a phone the distance now falls onto its own line.

### 4.3 Details: no text inside the box

![4.3: before and after](pairs/4.3.webp)

- **What changes (delete):** The question inside the empty box goes. It repeats the form's first question.
- **Rule:** “HTML inputs only need 1 label. Don't add a sublabel except when displaying an error.” “Show each fact once per page.”
- **Where:** The report form (`report.detailsPlaceholder`).
- **What someone could lose:** Nothing. “What did you see?” is still the form's first question.

| Old text | New text |
|---|---|
| What did you see? | (deleted) |

### 4.4 Details: the counter shows near the limit

![4.4: before and after](pairs/4.4.webp)

- **What changes (layout):** “0/280” shows only when 40 characters or fewer are left.
- **Rule:** “Delete low-value data: unnecessary counts or timestamps, KPI tiles, and share bars, unless the user can act on them.”
- **Where:** The report form (`.counter`).
- **What someone could lose:** People see the limit later. Screen readers still hear when it's near.
- **Also:** The picture is the same as for 4.3: look at the bottom right.

## 5. Settings, all tabs

### 5.1 Alerts opens directly

![5.1: before and after](pairs/5.1.webp)

- **What changes (move, delete):** The Alerts tab shows the alert settings at once, instead of a card and a button that opens them. What alerts do moves from the middle of the page to the top, word for word. All warnings stay where you turn alerts on.
- **Rule:** “Be as minimal as reasonably possible. A page shouldn't feel busy or overwhelm the user.”
- **Where:** Settings, Alerts (`alerts.entryIntro`, `alerts.entryOff`, `alerts.entryButton`).
- **What someone could lose:** The word “Optional.” When alerts are off, the page no longer says so in words. You see it by the “Turn on alerts” button, and in the list of settings on a phone.
- **Also:** Cloudflare's security check sees your IP address. So that looking at this tab doesn't contact it, the check now loads only after you tick the box under the warnings, in Settings and in the setup.

| Old text | New text |
|---|---|
| Get a notification when a sighting is reported near your saved places. Optional. | (deleted) |
| Alerts are off. | (deleted) |
| Alerts (the button) | (deleted) |

### 5.2 General: one note instead of three

![5.2: before and after](pairs/5.2.webp)

- **What changes (reword):** The line under the title says once that your choices stay on this device. The two switches no longer repeat it.
- **Rule:** “Show each fact once per page.”
- **Where:** Settings, General (`settings.leadGeneral`, `settings.motionHint`, `settings.keepHint`).
- **What someone could lose:** Nothing.
- **Also:** Goes well with 9.2, which removes the note a third time, under “Light or dark”.

| Old text | New text |
|---|---|
| How ICEPik looks and starts on this device. | Your choices stay on this device. |
| The slow blue background of the terms, Log in and Save account. Your choice stays on this device. | The slow blue background of the terms, Log in and Save account. |
| Messages like “Sighting posted” close by themselves after 20 seconds. Tapping or clicking one also keeps it. Your choice stays on this device. | Messages like “Sighting posted” close by themselves after 20 seconds. Tapping or clicking one also keeps it. |

### 5.3 No sentences that repeat their title

![5.3: before and after](pairs/5.3.webp)

- **What changes (delete):** Three lines that only describe the page or the row go.
- **Rule:** “Delete all text the user can act without. Don't over-explain, especially with sublabels.”
- **Where:** Settings, Account and Privacy (`settings.leadAccount`, `settings.leadPrivacy`, `settings.termsRowSummary`).
- **What someone could lose:** A hint of what's inside “Terms and privacy”. The terms themselves don't change.
- **Also:** The picture shows Account. Privacy is in the picture of 5.4.

| Old text | New text |
|---|---|
| Who you are on ICEPik, and how to get back in on another phone. | (deleted) |
| What ICEPik keeps, and how to remove it. | (deleted) |
| What ICEPik keeps, who sees what, and for how long. | (deleted) |

### 5.4 Privacy: Delete my account is a row

![5.4: before and after](pairs/5.4.webp)

- **What changes (layout):** It becomes a row like “Clear this device”, with its text word for word. The red button is on the next page, with the full warning.
- **Rule:** “Reuse the existing component, and apply each change to all sibling pages.”
- **Where:** Settings, Privacy (`settings.deleteEntryButton`).
- **What someone could lose:** Deleting stands out less. It takes as many taps as before.

### 5.5 Alerts: no line about 5 places

![5.5: before and after](pairs/5.5.webp)

- **What changes (delete):** The line goes. The page still says it when you've chosen 5.
- **Rule:** “Delete all text the user can act without. Don't over-explain, especially with sublabels.”
- **Where:** Settings, Alerts, and the setup (`alerts.placesHint`).
- **What someone could lose:** People learn about the limit only when they reach it.

| Old text | New text |
|---|---|
| Choose up to 5 places to get alerts for. | (deleted) |

### 5.6 Places: “never sent anywhere” isn't the whole story

![5.6: today](pairs/5.6.webp)

- **What changes (reword):** **Safety text, not built.** The text promises that nothing is sent. But when alerts are on, the server gets the map squares around the places you choose.
- **Rule:** “Write plain, literal copy. No slogans, cute headings, or "X, not Y" phrasing.”
- **Where:** Settings, Places (`settings.leadPlaces`), and “Name this place” (`map.naming.tip`).
- **What someone could lose:** No fact is lost, and the one about alerts is added.

| Old text | New text |
|---|---|
| Kept on this device only and never sent anywhere. ICEPik checks them against the sightings already on your map. | Kept on this device only. ICEPik checks them against the sightings already on your map. If you turn on alerts, ICEPik's server gets the map squares around the places you choose, about 2.2 km across, never the places themselves. |
| Saved on this device only, never sent anywhere. | The name is saved on this device only and never sent anywhere. |

## 6. Account screens

### 6.1 No note under two password boxes

![6.1: before and after](pairs/6.1.webp)

- **What changes (delete):** The page's title and button already say what the password is for.
- **Rule:** “HTML inputs only need 1 label. Don't add a sublabel except when displaying an error.”
- **Where:** Delete my account and Make a new recovery key (`settings.deletePasswordHint`, `recovery.makePasswordHint`).
- **What someone could lose:** Nothing.

| Old text | New text |
|---|---|
| Needed to delete a saved account. | (deleted) |
| Needed to make a recovery key. | (deleted) |

### 6.2 Username and recovery key: the rule shows as an error

![6.2: before and after](pairs/6.2.webp)

- **What changes (layout, delete):** The rule shows under the box as soon as you go on to the next one with something that can't be right. The password rule stays visible, because 15 characters is unusual.
- **Rule:** “HTML inputs only need 1 label. Don't add a sublabel except when displaying an error.”
- **Where:** Save your account (`account.usernameRules`) and Reset your password (`account.recoveryKeyRules`).
- **What someone could lose:** People learn the username rule only after getting it wrong, and no longer read up front that dashes and spaces in the key don't matter. The web guidance in the repo advises keeping such rules visible, so this rule and that advice disagree.

| Old text | New text |
|---|---|
| 3 to 20 lowercase letters, numbers or underscores | Usernames are 3 to 20 lowercase letters, numbers or underscores. (existing error) |
| 8 groups of 4 letters and numbers. Dashes and spaces don't matter | Check your recovery key: it has 32 letters and numbers, in 8 groups of 4. (existing error) |

## 7. Terms screen and setup

### 7.1 No “Step 3 of 5” line

![7.1: before and after](pairs/7.1.webp)

- **What changes (delete):** The bar shows the step and the heading names it. Screen readers still read the line.
- **Rule:** “No eyebrow labels, zero-padded numbering ("01", "02"), or all caps.” “Show each fact once per page.”
- **Where:** Every step of the setup (`setup.progress`). On a desktop the list on the left shows the steps.
- **What someone could lose:** The step as a number.

| Old text | New text |
|---|---|
| Step 3 of 5: Location | (only for screen readers) |

### 7.2 Account: two hints that repeat their label

![7.2: before and after](pairs/7.2.webp)

- **What changes (delete):** The lines under “Log in to an existing account” and “Keep using this account” go, so the warnings move up.
- **Rule:** “Delete all text the user can act without. Don't over-explain, especially with sublabels.”
- **Where:** Setup, Account (`setup.loginHint`, `setup.keepHint`).
- **What someone could lose:** Nothing. The warnings stay word for word.

| Old text | New text |
|---|---|
| Use the username and password you saved before, on this or another phone. | (deleted) |
| Carry on with the saved account this device is logged in to. | (deleted) |

### 7.3 No notes that the setup steps aside

![7.3: before and after](pairs/7.3.webp)

- **What changes (delete):** The notes under Location and Places go. People see it happen.
- **Rule:** “Delete all text the user can act without. Don't over-explain, especially with sublabels.”
- **Where:** Setup, Location and Places (`setup.locationHint`, `setup.locationHintDemo`, `setup.placesHint`).
- **What someone could lose:** The setup going away for a moment may surprise someone.
- **Also:** The picture shows the end of the Places step.

| Old text | New text |
|---|---|
| When your location is found, the setup steps aside for a moment to show you on the map. | (deleted) |
| When your location is found, the setup steps aside for a moment. (demo) | (deleted) |
| The setup steps aside while you tap the place on the map, and comes back once it's saved. | (deleted) |

### 7.4 “Everything stays on this device” isn't always true

![7.4: today](pairs/7.4.webp)

- **What changes (reword):** **Safety text, not built.** The text under this heading says that alerts send map squares to the server, so “everything” is too much.
- **Rule:** “Write plain, literal copy. No slogans, cute headings, or "X, not Y" phrasing.”
- **Where:** Setup, Places (`setup.placesNoteTitle`).
- **What someone could lose:** No fact or warning is lost: the text under the heading stays word for word.

| Old text | New text |
|---|---|
| Everything stays on this device | Your places stay on this device |

## 8. Know Your Rights

### 8.1 Cards without an outline

![8.1: before and after](pairs/8.1.webp)

- **What changes (style):** The thin outline of each resource card goes. Its grey fill still sets it apart.
- **Rule:** “Use the fewest borders possible, and never nest them.”
- **Where:** Know Your Rights, every topic (`.resource`). Some cards have a yellow box inside, so there was a box in a box.
- **What someone could lose:** Nothing. This is a small change that you see best in dark mode.

### 8.2 No slogan above the legal information

![8.2: today](pairs/8.2.webp)

- **What changes (reword):** **Safety text, not built.** The first sentence is a slogan. The two sentences after it are the ones that matter, and they would stay word for word.
- **Rule:** “Write plain, literal copy. No slogans, cute headings, or "X, not Y" phrasing.”
- **Where:** Know Your Rights (`rights.lead`).
- **What someone could lose:** No fact or warning is lost.

| Old text | New text |
|---|---|
| Trusted resources to keep close at hand. You have rights regardless of your immigration status. This is general information, not legal advice. | You have rights regardless of your immigration status. This is general information, not legal advice. |

## 9. The same change on several screens

### 9.1 No more dots between words

![9.1: before and after](pairs/9.1.webp)

- **What changes (reword, layout):** What people saw becomes a list with commas. Status, time and distance are set apart by space.
- **Rule:** “Never join words with separator characters (`word · word`, `a | b`). Use a layout that fits the content.”
- **Where:** Report rows, the alert card, “Already reported nearby?” and Know Your Rights (`sighting.row`, `sighting.rowMine`, `sighting.meta`, `sighting.metaMine`, `sighting.votes`, `time.postedUntil`, `time.notLiveUpdated`).
- **What someone could lose:** Nothing.
- **Also:** Four short texts have to be translated again. This number is two commits: the second one only evens out the spaces. The titles of browser tabs keep their dot.

| Old text | New text |
|---|---|
| Patrol · 2 agents · 1 vehicle | Patrol, 2 agents, 1 vehicle |
| Verified · 7 min ago · your post | Verified   7 min ago   Your post |
| Verified · 7 min ago · 120 m away | Verified   7 min ago   120 m away |
| 0 confirmations · 0 disputes | 0 confirmations   0 disputes |
| Posted 7 min ago · on the map until 1:35 PM | Posted 7 min ago   On the map until 1:35 PM |
| Not live · updated 1:35 PM | Not live. Updated 1:35 PM |
| National Immigrant Justice Center · Nonprofit, Chicago | National Immigrant Justice Center (new line) Nonprofit, Chicago |

### 9.2 Light or dark: no hints

![9.2: before and after](pairs/9.2.webp)

- **What changes (delete):** The two lines go in Settings and in the setup.
- **Rule:** “Delete all text the user can act without. Don't over-explain, especially with sublabels.”
- **Where:** Settings, General, and the setup's first step (`theme.hint`, `theme.deviceHint`).
- **What someone could lose:** The setup no longer says that the choice stays on this device. In Settings, 5.2 says it.

| Old text | New text |
|---|---|
| The map changes too. Your choice stays on this device. | (deleted) |
| ICEPik follows your device's setting. | (deleted) |

## Looked at and left alone

- “0 confirmations, 0 disputes” on a new report: it explains why the report is unverified.
- “Reports” and “sightings” are two words for one thing. Making them one means translating more than 60 texts again.
- “Something else” under “Other” in the report form: every other kind has such a line too.
- The white or dark bar beside the chosen report on a desktop: it helps people who can't tell the shades apart.
- “Before you post”, the photo and location notes, and everything in the terms: safety text.
- The terms screen says the app is for Philadelphia (`consent.intro`), but the map now covers all 50 states. You may want to look at that text.

## What still has to be done if you say yes

- Some of the repo's test scripts look for controls that moved or went (2.1, 5.1). They need an update in part 2.
- Texts that are no longer used stay in the text files until you approve their number.
