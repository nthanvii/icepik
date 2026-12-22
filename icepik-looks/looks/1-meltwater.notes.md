# Look 1, Meltwater: notes

Branch `look/meltwater`. Stage one is done: foundations, icons and home. The other screens carry the new
colours, type and corners, and work, but are not designed yet.

## Palette

| Token | Dark | Light |
|---|---|---|
| `--surface` (page, `THEME_COLOR`) | #12202a | #ffffff |
| `--card` | #1b2d39 | #edf4f7 |
| `--text` | #f2f8fb | #10222d |
| `--muted` | #a9bdc8 | #475c69 |
| `--link` | #7cc7ea | #0b6a94 |
| `--blue` / `--blue-strong` | #5cb5de / #1f6d92 | #0b6a94 |
| `--control-line` | #7a93a1 | #5c717d |
| `--drop` / `--drop-ink` (what is chosen) | #7cc7ea / near black | #0b6a94 / white |
| `--float-tint` (floating glass) | rgb(30 59 75 / 0.8) | rgb(240 248 252 / 0.62) |

Status colours, pins and map styles are unchanged. Red is also on Submit a report, "No" and delete, nowhere else.

## Type

Wix Madefor Display for headings and buttons, Wix Madefor Text for the rest, both from `next/font/google`.

## Main decisions

- Only the search, the navigation and the map buttons are floating glass (`--float-*`), and only they are
  capsules. Submit a report is a solid block with an 18px corner (a squircle in browsers with `corner-shape`);
  the main buttons have 14px. Cards are 28, 20 and 12px, one inside the other.
- The glass is layers, no light-bending: tint, reflection along the top, glints at the top left and bottom right
  (`--float-glint`), a thin line inside the edge, and a rim that is brightest at the top left (`::after`).
- Phone: one bar with three tabs above the map credits. `--tabbar` is its top edge: anything at the bottom of a
  phone screen sits above it. The profile button is in the left end of the search, the magnifier in the right.
- Desktop: a glass rail and one solid reports panel. On its side a phone gets the rail too; tablets keep the
  docked pane.
- List rows have a small white pin like the ones on the map, so a row and its pin match.
- One icon family (`icons.tsx`, `map-pins.ts`): 2px lines, round ends, and each fills when chosen.
- `scripts/glass-contrast.mjs` counts the floating glass, the solid reports panel and the small pins. The old
  surfaces "Search block" and "Panel cards" are gone because those are no longer card glass.

## Improvement rounds

1. Weakest: the list's status marks were dull drops of dark colour, the picture in the search was a square in a
   round end, and on desktop the long list pushed "Know Your Rights" and "This area" out of view.
   Change: white pins with the status on the edge, a round picture, and a list that scrolls in its own part.
2. Weakest (also the coordinator's notes): dark glass looked like flat teal plastic, the capsule was on
   everything, and the list ended in a cut row. Change: rim, inner line, reflection, glints and more of the map's
   colour through the blur; Submit a report became a block and the chosen tab a drop; the list fades out.
3. Weakest: on the phone's reports page, pieces of rows showed round the bar, and a stray rim ran round the
   whole page. Change: rows melt away under the bar, and the rim is off there. The audit also found the hint at
   3.16:1 over a white map: the tint is denser and the light keeps clear of the words.

## The eight moments

- Pressing a button: it gives a little (scale) and springs back like water.
- Focusing search: the page's colour fills the glass from the end the search starts at; a blue ring appears.
- Switching tabs: the bright drop stretches to the new tab, front first, then its end follows.
- Opening or closing the alert card: a plain short entrance for now. Pouring out of the pin is for stage two.
- Voting: only the press so far. Stage two.
- Choosing a report type: as before, in the new colours. Stage two.
- A message appearing: as before, in the new colours. Stage two.
- Changing theme: as before; the theme icon's halves swap. Stage two.

With reduced motion the drop doesn't travel: it fades from one tab to the other.

## Texts that didn't fit

| Key | Screen, size | Before | Fix (layout only) |
|---|---|---|---|
| `map.search.placeholder` | Home, 390x844 and 360x667, English, 16px | the end of the hint was cut | The magnifier moved to the right end and the field runs the full width. The hint needs 200px; it has 256 and 226. |
| `nav.home`, `nav.reports`, `nav.rights` | Home, 390x844, en-XA | the bar made the page scroll sideways | Each tab has a fixed share of the bar and long names wrap. The page is 390px wide in en-XA (also 360 and 320). |

Still open: at 320px the hint needs 200px and has 186. In en-XA the hint is cut at 390px (it needs 331px).

## For the next person

- The small icon on the phone's home screen still has the old background (`scripts/render-icons.mjs` was not run).
- At 360x667 the alert card scrolls inside, and its fold cuts "Are they still there?" in half.
- The alert card in dark mode is still nearly black, next to the blue glass.
- No picture was taken in WebKit: it did not start here. Look at the glass on a real iPhone.
- Contrast on the glass is tight in dark mode. After any change to `--float-*`, run `glass-contrast.mjs` and
  `a11y-audit.mjs --states home,reports-nearby,alert` at 390x844, 360x667, 844x390, 820x1180 and 1280x800.
