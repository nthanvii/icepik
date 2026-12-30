# ICEPik logo source files

Cleaned-up SVG versions of the ICEPik logo, kept here for future work. This folder is outside `public/`, so the site doesn't serve these files.

Each logo has these versions:

- `-faithful.svg`: smoothed, and closest to the original artwork. This is the preferred version.
- `-geometric.svg`: straightened edges and square pixel corners.
- `-faithful-dark-text.svg` and `-geometric-dark-text.svg`: dark lettering (#1e1e2e) for white or light backgrounds. Logos without text (the icon, cube and camera) have none.
- `-white-backing.svg` (added to any of the above): the same logo with a white fill behind the ice cube, cut to the cube's outline, so the see-through ice reads as ice on dark backgrounds. Only the cube gets the backing, not the text. Every logo with the cube has these (`icepik_01` to `icepik_10`, `icepik_icon` and `ice_cube_clean`); the wordmarks, ICE, PIK and the camera on its own don't.

`summary.md` explains the cleanup, the colour choices and the checks behind it.

## White-backing versions

`node scripts/white-backing.mjs` makes every `-white-backing.svg` from the file next to it, and `node scripts/white-backing.mjs --check` fails if any is missing or out of date. Run it again after changing a logo with the cube. The backing is a copy of the first path in the cube's luminance mask (`ice-alpha`, or `alpha` in `ice_cube_clean`), which is the cube's outline: a plain white path, no filter, so design tools show it too. It is drawn just before the camera and the cube, so it sits exactly under them. Checked by render: every solid pixel of the cube and camera is on the backing; only anti-aliased edge pixels fall outside it.

## Outline icon (notification badge)

`icepik_icon/icepik_icon-outline.svg` is a white, one-colour version of the icon for small sizes such as Android's status bar. Only the cube's outline is kept, thickened so it holds up at 24 px; the see-through faces are gone. The camera is fully solid, with its lens and light details cut out so it still reads as a camera.

It was made from `icepik_icon-faithful.svg`:

- **The outline** is the cube's blue shape (`#04a5e5`) with the other cube shapes (the faces) cut out of it. It is thickened by 22 units with an SVG `feMorphology` dilate filter.
- **The camera** is the camera group at its original size and place, as a mask: colours darker than 50% luminance are kept and lighter ones are cut out.
- **The view box** is widened by 40 units on each side to make room for the thicker outline.

Design tools that ignore SVG filters show the outline at its original thickness.

## Used by the app

| File in the app | Made from |
| --- | --- |
| `public/brand/icepik-logo.svg` | `icepik_01_stacked_text-right/icepik_01_stacked_text-right-faithful.svg` |
| `public/brand/icepik-logo-dark-text.svg` | `icepik_01_stacked_text-right/icepik_01_stacked_text-right-faithful-dark-text.svg` |
| `public/brand/icepik-logo-tall.svg` | `icepik_07_inline_text-bottom/icepik_07_inline_text-bottom-faithful.svg` |
| `public/brand/icepik-logo-tall-dark-text.svg` | `icepik_07_inline_text-bottom/icepik_07_inline_text-bottom-faithful-dark-text.svg` |
| `app/icon.png` (the browser tab) | `icepik_icon/icepik_icon-faithful.svg`, drawn at 96 px with 256 colours |
| `public/icons/*.png` (install icons) and `app/apple-icon.png` | `icepik_icon/icepik_icon-faithful-white-backing.svg`, drawn on #1a1e22 by `scripts/render-icons.mjs` |
| `public/icons/badge-96.png` (Android's notification badge) | `icepik_icon/icepik_icon-outline.svg`, white on transparent, by `scripts/render-icons.mjs --badge` |

The four files in `public/brand/` hold the same drawing in half the size and in whole numbers, which takes less than half the download: 24 KB compressed instead of 53 KB. The logo is shown at most 240 px wide, where a point moves by at most a tenth of a pixel. Each path's rounding is worked out from its exact place, so shapes don't drift. This was done once, with a script that isn't in the repository. If a logo changes here, a plain copy into `public/brand/` works too, only larger.

`app/_components/brand-logo.tsx` shows the dark-text logo in light mode and the light-text logo in dark mode. In high contrast mode it follows the device instead.

`app/favicon.ico` (16, 32 and 48 px) was rendered from `icepik_icon/icepik_icon-faithful.svg`. `app/apple-icon.png` (180 px, on #1a1e22) and the install icons in `public/icons/` are drawn by `scripts/render-icons.mjs` from the white backing version.

## Notes

- The `icepik_icon (1)` folder and its files were renamed to `icepik_icon`. The notes in `summary.md` still use the old name.
- The comparison PNGs from the original pack (about 8 MB) are not included.
- Every SVG here was checked before it was added: no scripts, event handlers, external links or embedded images.
