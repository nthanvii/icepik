# Clean-up of ICEPik: what I suggest

27 changes are approved, 2 are taken out, and 3 are new and open. Nothing on the live site has changed.

**How to answer:** by number, for example “7.5: yes”. A number or group you don't mention stays open.

**The pictures** show the whole prototype, so you may see other numbers in them too. All are on a phone, except 2.3. The reports in them are made up. The pictures of 7.3, 7.4 and 9.2 are from before 7.6.

**Please answer these 3:** [6.3](#63-recovery-key-the-tick-box-isnt-stretched), [7.5](#75-alerts-what-to-choose-first-then-every-warning-then-the-button), [7.6](#76-the-other-steps-fit-on-the-screen-on-a-phone-and-on-desktop).

| Group | Changes |
|---|---|
| [1. Home and map](#1-home-and-map) | 2 |
| [2. Reports and search](#2-reports-and-search) | 4 |
| [3. Alert card and photos](#3-alert-card-and-photos) | 3 |
| [4. Report form](#4-report-form) | 4 |
| [5. Settings, all tabs](#5-settings-all-tabs) | 6 |
| [6. Account screens](#6-account-screens) | 3 |
| [7. Terms screen and setup](#7-terms-screen-and-setup) | 6 |
| [8. Know Your Rights](#8-know-your-rights) | 2 |
| [9. The same change on several screens](#9-the-same-change-on-several-screens) | 2 |

## 1. Home and map

### 1.1 Name this place: the example is in the box

![1.1: before and after](pairs/1.1.webp)

- **Your decision:** approved, as changed
- **What changes (delete):** The example moves from under the box into it, in grey. It goes when you type.
- **Rule:** “HTML inputs only need 1 label. Don't add a sublabel except when displaying an error.”
- **Where:** Home, when you save a place on the map (`map.naming.placeholder`).
- **What someone could lose:** The example, once you start typing. The box's name, “Name this place”, stays above it.

| Old text | New text |
|---|---|
| For example: Mom's house (under the box) | For example: Mom's house (in the box) |

### 1.2 Profile menu: no line about a picture

![1.2: before and after](pairs/1.2.webp)

- **Your decision:** approved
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

- **Your decision:** approved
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

- **Your decision:** approved
- **What changes (delete):** The dashed box with a pin goes when the list is loading, is empty or can't load.
- **Rule:** “No glows, gradients, pulsing dots, or decorative icons.” “Use the fewest borders possible, and never nest them.”
- **Where:** Reports, on every size (`.list-empty-icon`).
- **What someone could lose:** Nothing. The words and “Try again” stay.
- **Also:** To take this one out alone, one line of code has to be settled by hand. Every other number comes out cleanly.

### 2.3 Desktop: close the Know Your Rights card for good

![2.3: before and after](pairs/2.3.webp)

- **Your decision:** approved, as changed
- **What changes (delete):** The card stays, with an X. After a click on the X it's gone for good on this device. Know Your Rights stays in the bar on the left. “Clear this device” brings the card back.
- **Rule:** “Show each fact once per page.”
- **Where:** Home on a desktop (`.rights-card`). Phones and tablets already hide this card.
- **What someone could lose:** Nothing, unless you close it.
- **Also:** The device now remembers that you closed the card, so the terms have to name it: see 2.4.

| Old text | New text |
|---|---|
| (none) | Close this card for good (the X's name, for screen readers) |

### 2.4 Terms: name the closed card



- **Your decision:** approved
- **What changes (reword):** The terms list what the device keeps, so they have to name the closed card too. **POLICY_VERSION is new (2026-12-23), so everyone agrees to the terms again.**
- **Rule:** “Write plain, literal copy. No slogans, cute headings, or "X, not Y" phrasing.”
- **Where:** The terms (`policy.privacy.deviceKeeps` and `policy.privacy.deleteAccount`).
- **What someone could lose:** Nothing. Words are only added.
- **Also:** 2.3 can't go to the live site without this.

| Old text | New text |
|---|---|
| What this device keeps. Your sign-in, your home, work and other saved places, your answer about location, your choice of light or dark, your choices for the moving background and for keeping messages until you close them, your alert settings, whether you finished the setup, the emoji you picked as your profile picture (if you picked one), and which version of these terms you agreed to. Saved places and these choices are never sent to us. | What this device keeps. Your sign-in, your home, work and other saved places, your answer about location, your choice of light or dark, your choices for the moving background and for keeping messages until you close them, your alert settings, whether you finished the setup, whether you closed the Know Your Rights card, the emoji you picked as your profile picture (if you picked one), and which version of these terms you agreed to. Saved places and these choices are never sent to us. |
| You can delete your account in Settings; a saved account asks for its password first. Your sightings stay on the map until they expire, with no link to you, and their photos are deleted. “Clear this device” turns alerts off, removes saved places, your choice of light or dark, the background and message choices and your profile emoji, and signs this device out. | You can delete your account in Settings; a saved account asks for its password first. Your sightings stay on the map until they expire, with no link to you, and their photos are deleted. “Clear this device” turns alerts off, removes saved places, your choice of light or dark, the background and message choices, whether you closed the Know Your Rights card and your profile emoji, and signs this device out. |

## 3. Alert card and photos

### 3.1 No pin beside the address

![3.1: before and after](pairs/3.1.webp)

- **Your decision:** approved
- **What changes (delete):** The grey pin in the card's title goes, and long addresses get more room.
- **Rule:** “No glows, gradients, pulsing dots, or decorative icons.”
- **Where:** The alert card and the card for several sightings in one spot (`PinIcon`).
- **What someone could lose:** Nothing. The pin was the same for every status, and the status shows in the badge and the outline.

### 3.2 Delete it for everyone?: two equal buttons

![3.2: before and after](pairs/3.2.webp)

- **Your decision:** approved
- **What changes (layout):** The question gets its own line, with Delete and Cancel side by side under it in the same size.
- **Rule:** “Align items exactly, and give sibling controls the same size.”
- **Where:** The card of your own sighting (`.confirm-row`). Today Cancel falls onto a second line and is smaller.
- **What someone could lose:** Nothing.

### 3.3 Your own card: no line about voting

![3.3: before and after](pairs/3.3.webp)

- **Your decision:** approved
- **What changes (delete):** The sentence above “Delete this sighting” goes. The vote buttons aren't on your own card anyway.
- **Rule:** “Delete all text the user can act without. Don't over-explain, especially with sublabels.”
- **Where:** The card of your own sighting (`error.voteOwnPost`).
- **What someone could lose:** Someone who looks for the vote buttons there no longer reads why they're missing.

| Old text | New text |
|---|---|
| You posted this sighting, so you can't confirm or dispute it. | (deleted) |

## 4. Report form

### 4.1 Covering photos: only the buttons that lead somewhere

![4.1: before and after](pairs/4.1.webp)

- **Your decision:** approved, as changed
- **What changes (delete):** “Previous” goes when there's no photo before, and “Next” when there's none after. They stay small and equally wide, at the two ends of the row. On a phone, a dark fade reaches up to the buttons and then quickly disappears, on the last 12 pixels of a photo that comes close to them.
- **Rule:** “Be as minimal as reasonably possible. A page shouldn't feel busy or overwhelm the user.”
- **Where:** Every photo shown large, in the report form and on the alert card. While new photos are still to come, only the blue “Next photo” leads on.
- **What someone could lose:** Nothing. A license plate at the bottom stays readable. A sideways phone and a desktop have no fade.

### 4.2 Already reported nearby?: an arrow on each row

![4.2: before and after](pairs/4.2.webp)

- **Your decision:** approved
- **What changes (layout):** Each row gets the arrow that other rows already have, so people see they can tap it.
- **Rule:** “Make the full row clickable, with a cue that is visible before hover.”
- **Where:** The report form (`.nearby-row`).
- **What someone could lose:** Nothing. On a phone the distance now falls onto its own line.

### 4.3 Details: no text inside the box

![4.3: before and after](pairs/4.3.webp)

- **Your decision:** approved
- **What changes (delete):** The question inside the empty box goes. It repeats the form's first question.
- **Rule:** “HTML inputs only need 1 label. Don't add a sublabel except when displaying an error.” “Show each fact once per page.”
- **Where:** The report form (`report.detailsPlaceholder`).
- **What someone could lose:** Nothing. “What did you see?” is still the form's first question.

| Old text | New text |
|---|---|
| What did you see? | (deleted) |

### 4.4 Details: the counter is in the box

![4.4: before and after](pairs/4.4.webp)

- **Your decision:** approved, as changed
- **What changes (layout):** The counter sits inside the box, bottom right, and is larger on a phone. It shows from 40 characters left on.
- **Rule:** “Delete low-value data: unnecessary counts or timestamps, KPI tiles, and share bars, unless the user can act on them.”
- **Where:** The report form (`.counter`).
- **What someone could lose:** People see the limit later. Screen readers still hear when it's near.

## 5. Settings, all tabs

### 5.1 Alerts opens directly

![5.1: before and after](pairs/5.1.webp)

- **Your decision:** approved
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

- **Your decision:** approved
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

- **Your decision:** approved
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

### 5.4 Delete my account and Clear this device: hold the button

![5.4: before and after](pairs/5.4.webp)

- **Your decision:** approved, as changed
- **What changes (layout):** Delete my account is a row, like “Clear this device”. On the next page you hold the button for 10 seconds, and only then does it ask for your password. An account without a password gets a last question instead. Clear this device: hold for 5 seconds, then confirm. The warnings stay word for word.
- **Rule:** “Reuse the existing component, and apply each change to all sibling pages.”
- **Where:** Settings, Privacy.
- **What someone could lose:** Deleting takes longer, on purpose. Some people can't hold a button, for example with a keyboard or a screen reader. For them, a press starts the same countdown and a second press stops it. “I can't hold the button” does the same, and shows after letting go too soon.

| Old text | New text |
|---|---|
| (none) | Hold the button for 10 seconds. |
| (none) | Keep holding: 7 |
| (none) | You let go too soon. Hold the button for 10 seconds. |
| (none) | I can't hold the button |
| (none) | Stop: 7 |
| (none) | Counting down. Press again to stop. |
| (none) | Do you want to delete this account for good? |
| (none) | Do you want to delete your data from this device? |
| (none) | Delete my data |

### 5.5 Alerts: no line about 5 places

![5.5: before and after](pairs/5.5.webp)

- **Your decision:** approved
- **What changes (delete):** The line goes. The page still says it when you've chosen 5.
- **Rule:** “Delete all text the user can act without. Don't over-explain, especially with sublabels.”
- **Where:** Settings, Alerts, and the setup (`alerts.placesHint`).
- **What someone could lose:** People learn about the limit only when they reach it.

| Old text | New text |
|---|---|
| Choose up to 5 places to get alerts for. | (deleted) |

### 5.6 Places: “never sent anywhere” isn't the whole story

![5.6: before and after](pairs/5.6.webp)

- **Your decision:** approved
- **What changes (reword):** The text promises that nothing is sent. But when alerts are on, the server gets the map squares around the places you choose.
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

- **Your decision:** approved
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

- **Your decision:** rejected and taken out
- **What changes (layout, delete):** The rule shows under the box as soon as you go on to the next one with something that can't be right. The password rule stays visible, because 15 characters is unusual.
- **Rule:** “HTML inputs only need 1 label. Don't add a sublabel except when displaying an error.”
- **Where:** Save your account (`account.usernameRules`) and Reset your password (`account.recoveryKeyRules`).
- **What someone could lose:** People learn the username rule only after getting it wrong, and no longer read up front that dashes and spaces in the key don't matter. The web guidance in the repo advises keeping such rules visible, so this rule and that advice disagree.

| Old text | New text |
|---|---|
| 3 to 20 lowercase letters, numbers or underscores | Usernames are 3 to 20 lowercase letters, numbers or underscores. (existing error) |
| 8 groups of 4 letters and numbers. Dashes and spaces don't matter | Check your recovery key: it has 32 letters and numbers, in 8 groups of 4. (existing error) |

### 6.3 Recovery key: the tick box isn't stretched

![6.3: before and after](pairs/6.3.webp)

- **Your decision:** open, new
- **What changes (style):** On phones and tablets a rule meant for text boxes also stretched the tick box, so it looked like three boxes. It's one square box now. The live site has this fault too.
- **Rule:** “Align items exactly, and give sibling controls the same size.”
- **Where:** Your recovery key, after saving an account or making a new key (`.check-row`).
- **What someone could lose:** Nothing. The words beside it still tick it.

## 7. Terms screen and setup

### 7.1 No “Step 3 of 5” line, but screen readers read it

![7.1: before and after](pairs/7.1.webp)

- **Your decision:** approved, as changed
- **What changes (delete):** The bar shows the step. Screen readers read “Step 3 of 5: Location” before the heading of every step, and when the setup opens.
- **Rule:** “No eyebrow labels, zero-padded numbering ("01", "02"), or all caps.” “Show each fact once per page.”
- **Where:** Every step of the setup (`setup.progress`). On a desktop the list on the left shows the steps.
- **What someone could lose:** The step as a number, for the eye only.

| Old text | New text |
|---|---|
| Step 3 of 5: Location | (only for screen readers) |

### 7.2 Account: no text under the choices

![7.2: before and after](pairs/7.2.webp)

- **Your decision:** approved, as changed
- **What changes (delete):** All lines under the choices go. What they said is now in the text above.
- **Rule:** “Delete all text the user can act without. Don't over-explain, especially with sublabels.”
- **Where:** Setup, Account (`setup.accountKinds`).
- **What someone could lose:** Nothing. The warnings stay word for word.

| Old text | New text |
|---|---|
| The lines under the four choices | An anonymous account has no username, password, email or phone number, and lives on this device. An account you create has a username and password, so you can use it on another phone. |

### 7.3 No notes that the setup steps aside

![7.3: before and after](pairs/7.3.webp)

- **Your decision:** approved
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

![7.4: before and after](pairs/7.4.webp)

- **Your decision:** approved
- **What changes (reword):** The text under this heading says that alerts send map squares to the server, so “everything” is too much.
- **Rule:** “Write plain, literal copy. No slogans, cute headings, or "X, not Y" phrasing.”
- **Where:** Setup, Places (`setup.placesNoteTitle`).
- **What someone could lose:** No fact or warning is lost: the text under the heading stays word for word.

| Old text | New text |
|---|---|
| Everything stays on this device | Your places stay on this device |

### 7.5 Alerts: what to choose first, then every warning, then the button

![7.5: before and after](pairs/7.5.webp)

- **Your decision:** open, you asked for it
- **What changes (layout, reword):** Phone, three pages: the places to watch, how close a sighting should be, then the warnings with “Turn on alerts” at the end. That last page scrolls. Tablet and desktop, two pages: the places and the distance side by side, then the warnings. All six warnings come word for word and in the same order, in three boxes with short headings. Once alerts are on: a test and what alerts show, on two pages on a phone and one on desktop.
- **Rule:** “Be as minimal as reasonably possible. A page shouldn't feel busy or overwhelm the user.” “Align items exactly, and give sibling controls the same size.”
- **Where:** Setup, Alerts. Settings, Alerts stays one page.
- **What someone could lose:** Turning alerts on takes two more taps on a phone, one more on desktop. Whoever taps “Not now” on the first page of a phone doesn't see “Show sightings near me while ICEPik is open”, which stays on and is also in Settings. The dialog on tablets and desktop is a little larger than Settings.
- **Also:** The three small headings are new words next to safety text; the warnings themselves are unchanged.

| Old text | New text |
|---|---|
| ICEPik can send a notification when a sighting is reported near the places you saved. It's optional, and stays off until you turn it on. | It's optional, and stays off until you turn it on. (The next paragraph already says the rest.) |
| (none) | Read this first. “Turn on alerts” is at the end. |
| (none) | What the server keeps |
| (none) | What others can see |
| (none) | Turning or leaving alerts off |
| (none) | How close should a sighting be? |
| (none) | What alerts show |
| Step 5 of 5: Alerts (screen readers) | Step 5 of 5: Alerts, part 2 of 3 (screen readers) |

### 7.6 The other steps fit on the screen, on a phone and on desktop

![7.6: before and after](pairs/7.6.webp)

- **Your decision:** open, you asked for it
- **What changes (layout):** Account: on tablets and desktop you see the choices and, right under them, what can go wrong with the one you picked. On a phone that is the next page. The choices are full-width rows like the ones for light or dark and for places, with a small picture, one line of text and the dot. Each warning has a box of its own instead of one yellow block. Places: what is kept where and your places are one page on desktop, two on a phone. Location is one page, with its buttons side by side.
- **Rule:** “Be as minimal as reasonably possible. A page shouldn't feel busy or overwhelm the user.” “Align items exactly, and give sibling controls the same size.”
- **Where:** Setup. All warnings stay word for word.
- **What someone could lose:** One more tap each for Account and Places on a phone.
- **Also:** Nothing here scrolls with three saved places, from a 360 × 640 phone to desktop. With more places, larger text, zoom, or a phone on its side, a page can still scroll.

| Old text | New text |
|---|---|
| (none) | Choose your places |

## 8. Know Your Rights

### 8.1 Cards without an outline

![8.1: before and after](pairs/8.1.webp)

- **Your decision:** taken back by you, and taken out
- **What changes (style):** The thin outline of each resource card goes. Its grey fill still sets it apart.
- **Rule:** “Use the fewest borders possible, and never nest them.”
- **Where:** Know Your Rights, every topic (`.resource`). Some cards have a yellow box inside, so there was a box in a box.
- **What someone could lose:** Nothing. This is a small change that you see best in dark mode.

### 8.2 No slogan above the legal information

![8.2: before and after](pairs/8.2.webp)

- **Your decision:** approved
- **What changes (reword):** The first sentence is a slogan. The two sentences after it are the ones that matter, and they would stay word for word.
- **Rule:** “Write plain, literal copy. No slogans, cute headings, or "X, not Y" phrasing.”
- **Where:** Know Your Rights (`rights.lead`).
- **What someone could lose:** No fact or warning is lost.

| Old text | New text |
|---|---|
| Trusted resources to keep close at hand. You have rights regardless of your immigration status. This is general information, not legal advice. | You have rights regardless of your immigration status. This is general information, not legal advice. |

## 9. The same change on several screens

### 9.1 No more dots between words

![9.1: before and after](pairs/9.1.webp)

- **Your decision:** approved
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

- **Your decision:** approved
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
