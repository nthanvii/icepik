# 4 Huddle: notes

Big friendly keys you can press without looking. Stage one: home, on every size, and the foundations.

## Palette
| | Dark | Light |
|---|---|---|
| Page | #1b1c22 | #ffffff |
| Card, field | #282a33 | #eff0f4 |
| Text, quiet text | #ffffff, #b7bac8 | #181a24, #555a6b |
| Links | #a9b8ff | #2743d6 |
| Chosen key: face, side | #3e5bf0, #22338f | #2743d6, #162a8f |
| Key: face, side | #535a72, #333849 | #ffffff, #a3abc4 |
| Submit a report: side | #8c0710 | #8c0710 |
| Glass key: tint, side | rgb(27 28 36 / .74), rgb(80 87 110 / .97) | rgb(255 255 255 / .72), rgb(140 149 178 / .97) |
| Status caps: red, yellow, grey | #e30f1a, #ffc800, #c5c9d4 | #cc0c17, #ffc800, #666d7c |
| Profile figure | #8698ff | #4a62e6 |

Type: Nunito, 600 for text, 700 to 900 for labels and headings.

## Decisions
- One key for everything pressed to go somewhere: 1.125rem corners, a .5rem side, light from the top left. Pressed, it sinks .3125rem at once and springs back in .28 s. A chosen key stays down, in cobalt.
- Phone: separate keys straight on the map, Submit a report in the middle, a third taller. "Know Your Rights" is a wide key, so the middle stays the middle. The map buttons moved from the top right to above the keys: in reach of a thumb, and it frees the row for the search hint. With an alert card or "Tap the map" open they go up under the search box, and the red key comes down to the row's height instead of disappearing.
- Submit a report is now one of the keys in the navigation. While a spot is chosen it stays down and is disabled (before: it vanished).
- Desktop: a shelf of keys, one gap (.875rem) everywhere. The search box runs from the last left key to the map's edge (CSS anchor; older browsers get a fixed place). The two right keys are exactly as wide as the list under them.
- Tablet: keys down the left on its side, a shelf at the bottom upright, both with the raised red key.
- Lists: plain rows with a line between them. The status is a small solid cap with a side of its own, which goes down with its row. The Reports list ends above the keys on phones, so no text lies under them.
- Glass only on the map buttons and, over the map, on the search box. Solid with reduced transparency, more contrast or forced colours.
- Icons: one line weight (2.4), rounded; they fill when chosen. `app/morph.css` changed a little: the inner lines fade when an icon is full, so no speck shows through.
- `scripts/glass-contrast.mjs` now also checks the glass keys, the solid keys and the status caps. 580 of 580 pass.

## Rounds
1. Weakest: the keys looked like ordinary rounded buttons in dark mode, and the grey face looked blank. Lighter faces, first a .375rem side, a figure in blue with real eyes.
2. Weakest (with the lead's notes): the side was still shy, the desktop row had uneven gaps, the status tiles were pale. .5rem side in a clearly different tone, one gap along the shelf, search from edge to edge, solid status caps, larger pupils and a small smile.
3. Found by the checks: the Reports list ran on under the keys and didn't scroll, and the sheet was blank on phones on their side. Both fixed; the search box got an edge of 3:1 or more on any map.

## The eight moments
1. Pressing a button: the key sinks at once, its side gets shorter, and it springs back. Done.
2. Focusing the search bar: a cobalt edge, and the profile picture looks at it. Done.
3. Switching tabs: the old key comes up as the new one goes down and its icon fills. Done.
4. Alert card: the red key steps down to make room and back up. The card's own opening: next stage.
5. Voting: next stage (Yes and No become two keys; the chosen one stays down).
6. Choosing a report type: next stage (keys that stay down).
7. A message appearing: still the app's own easing; next stage.
8. Dark and light: next stage (a wall switch).

Signature: the profile picture looks towards what is touched or reached by keyboard, then straight ahead after 1.4 s (`lib/gaze.ts`). It stays still with reduced motion, and keys then only change colour.

## Texts that didn't fit
| Key | Screen, size | Before | Fix |
|---|---|---|---|
| `map.search.placeholder` | Home, 390 and 360 px, English | End of the hint cut off | Map buttons left the row, tighter paddings. 17px at 390 (needs 212 px, has 238 or more), 16px at 360 (needs 199, has 224 or more), and it also fits at 320 |
| `nav.*` | Home, 390 px, en-XA | Page scrolled sideways by 14 px | Keys share the width and labels wrap inside them. No sideways scroll |

In en-XA the search hint itself is still cut off at 390 px (the test text is much longer), and four labels take more lines.

## For the next stage
- Reports tabs, alert card, votes, forms, Settings, consent and Know Your Rights only have the new colours, type and icons.
- The alert card on a phone on its side shows only the tops of Yes and No until it is scrolled.
- The other screens were not checked beyond the quick set (home, reports, alert and the states it covers, at 390 px).
- `scripts/render-icons.mjs` still has the old dark colour #1a1e22 for the app icons.
