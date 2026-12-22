# Look 2, Crosswalk: notes

Branch `look/crosswalk`. Stage 1: home and the foundations. The shape of the look is in `app/crosswalk.css` (loaded last), its colours in the two token blocks of `app/globals.css`.

## Palette

| | Dark | Light |
|---|---|---|
| Page (asphalt, concrete) | #17191a | #e6e9e8 |
| Plate | #25292a | #ffffff |
| Text, quiet text | #ffffff, #b6bdbb | #121615, #4a5452 |
| Guide sign (search and tabs) | #12402f, white letters | #0d5b43, white letters |
| Search field on the sign | #081f17, edge #8fb3a5 | #ffffff |
| Filled green, links | #1f7a5c, #86d3b3 | #0d5b43, #0d5b43 |
| Plate edge, line inside | #000000, #7f8886 | #121615, #7d8885 |

Corners 6 px (3 px inside). No soft shadows, no capsules. Status colours, pins and the blue location dot are as they were.

## Type

Overpass (made from US road-sign lettering), 400 to 800, through next/font. Its middle dot has no width in Google's file, so "Patrol · 2 agents" lost a space: that one character comes from the device's sans serif (`@font-face "Middle Dot"`).

## Decisions

- Phone: one green sign across the bottom, search over the three tabs. Desktop: the same sign at the top of the left column, with Settings in it, then the list. Side-on phones: the sign stands down the left. Tablet keeps its plain bar and column.
- Search in use on a phone: the box hangs across the top, away from the keyboard, with the results under it, and the bottom sign shrinks to its tabs. With reduced motion both only fade.
- Glass: only the map buttons and the profile button. Everything with words is solid.
- Signature: the little crosswalk (`report-age.tsx`) on every report row and the alert card. Its stripes wear and grey with age, fastest at first; gone when the report leaves the map. A drawing only, hidden from screen readers: the words beside it say the age.
- Icons: all 40 redrawn, 2.2 line, flat ends, square corners.
- `scripts/glass-contrast.mjs`: surfaces that are now solid are checked on their own colours, and the sign is new there. Every old text and icon is still checked.

## Rounds (both modes)

1. Weakest: grey bar at the bottom, no character, nothing like a street sign. Now a green guide sign with a white line.
2. Weakest: desktop had nothing in common with the phone; light tabs vanished. The sign went into the column.
3. Weakest: an empty green hole when the search box moved up; stripes of new and one-hour-old reports looked the same. The sign shrinks; fewer and wider stripes, faster wear, greyer paint.
4. Weakest: the chosen tab stuck out past the search box, crosswalks missed the heading's right edge, a framed picture among flat symbols. All on one edge now, the person is a plain symbol.

## Eight moments

1. Pressing a button: the line inside the sign closes up to its edge.
2. Search focus: the sign swings down from the top edge, the lower one shrinks.
3. Changing tab: the white plate turns over on its long axis.
4. Opening a report: the card swings in.
5. Voting: not done yet.
6. Report type: not done yet.
7. A message: calm fade, beside the profile button.
8. Light or dark: not done yet.

## Text fixes (layout only, words unchanged)

- `map.search.placeholder`, home, phones 390 and 360, English: the end was cut. The field now has the sign's full width: the hint needs 195 px at 16 px, and has over 230 px even at 320.
- `nav.home`, `nav.reports`, `nav.rights`, home, 390, en-XA: 14 px too wide, so the page scrolled sideways. The tabs share the width by the length of their words and long ones wrap. No sideways scroll at 390 or 360. (The en-XA hint itself is still cut: it is far longer than any real one.)

## For the next stage

- The other six screens only have the tokens, plates and buttons: dialogs, forms, setup, login and settings need their own pass. The profile menu still has tinted icon chips.
- Alert card: Yes and No have no line inside yet.
- `data-landed` (sighting-card.tsx) and `data-ring` (settings-dialog.tsx) have no animation any more: use them for moments 5 and 6, or remove them.
- The shared stand-in reports are all nearly new, so the shared pictures hardly show the wear. Spreading `created_at` from 4 to 214 minutes ago shows it.
- The keyboard was not tested on a real phone: only the box's place at the top and the height left for the results.
