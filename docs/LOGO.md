# DriveX brand — Paper Signal

The DriveX mark is **Paper Signal**: a carbon-ink chamfered slab carrying a paper sheet
stack with an acid-lime index tab, sitting on warm paper with a diagonal lime ink wedge.
It is the DriveX sibling of the MailX Paper Signal mark (same slab, wedge, palette and
paper material language, with a files glyph instead of an envelope). One geometry source
(`docs/icon-concepts/generate.py`, 108-unit adaptive space) produces every asset, so the
web mark, favicons, PWA icons, launcher icon, themed monochrome icon, status-bar glyph and
repo icon cannot drift.

## The mark

- **Paper:** `#F0EFE8` full-bleed background (web tile `rx 6` on 32; full-bleed PWA /
  apple-touch and Android adaptive layers).
- **Lime ink wedge:** lower-right half — `M108,0 V108 H0 Z` (diagonal x+y=108 through the
  icon centre); it peeks through the slab chamfers.
- **Slab:** 56×56 carbon-ink `#0A0B09` octagon with 13-unit chamfers on all four corners —
  `M40,26 H68 L82,40 V68 L68,82 H40 L26,68 V40 Z`; the whole glyph group is scaled ×0.93
  about (54,54) so it breathes inside the Android mask (slab core radius ≈ 29.1).
- **Back sheet:** paper-hi `#FBFAF4` outline rounded rect `(45, 35, 25×28, rx 1.4)`,
  stroke 2.4, opacity 0.85.
- **Lime index tab:** lime `#C8FF14` rounded rect `(57, 32, 10×8, rx 1)` with a 1.2 ink
  outline, drawn behind the front sheet so it protrudes above the top edge.
- **Front sheet:** solid paper-hi rounded rect `(39, 41, 25×29, rx 1.4)`.
- **Ink bars (master/adaptive only):** carbon ink bars `(44, 48, 15×2.4)` and
  `(44, 53, 10×2.2)` on the front sheet — omitted from the ≤32px web mark so favicon sizes
  stay crisp.
- **Safe circle:** 66dp safe circle (centre 54,54 r 33); generator 6× raster QA measures
  **29.11** max radius.

## Assets produced (re-run `python3 docs/icon-concepts/generate.py`)

| Asset | Path |
|---|---|
| Geometry generator + master | `docs/icon-concepts/generate.py`, `paper-signal-logo-master.svg`, `drivex-icon-512.png` |
| Concept sheet | `docs/icon-concepts/paper-signal/drivex-paper-signal-sheet.svg/.png` |
| Repo/README icon | `assets/icon.svg` (64px rounded master) |
| Web logo (React, 32 viewBox) | `apps/web/src/components/Logo.tsx` |
| Web favicon | `apps/web/public/favicon.svg`, `favicon-16x16.png`, `favicon-32x32.png` |
| Web PWA / iOS icons | `apps/web/public/icons/icon-192.png`, `icon-512.png`, `maskable-512.png`, `apple-touch-icon.png` (opaque full-bleed) |
| Android adaptive icon | `apps/android/app/src/main/res/drawable/ic_launcher_{background,foreground,monochrome}.xml` + `mipmap-anydpi-v26/ic_launcher{,_round}.xml` |
| Android status-bar icon | `apps/android/app/src/main/res/drawable/ic_stat_drivex.xml` |
| Android fallback colour | `values/colors.xml` `ic_launcher_background = #FFF0EFE8`, `drivex_window = #FFF0EFE8` |
| In-app Compose mark | `apps/android/app/src/main/java/dev/xeroneon/drivex/ui/components/Glyphs.kt` `LogoMark` |

## Android icon rules (applied)

- 108×108 adaptive viewport; background vector is full-bleed paper + lime wedge; foreground
  vector carries the ink slab/sheets/tab/ink bars in a `<group>` scaled 0.93 about (54,54);
  monochrome layer is slab + sheet outlines + filled tab (single alpha mask) wired in both
  mipmap XMLs.
- `values/themes.xml` uses `Theme.DriveX` (window/status/nav bars = paper via
  `drivex_window`); `MainActivity` uses light transparent system bars (dark icons).
- Status-bar icon is a separate 24dp mask (outlined back sheet, filled tab + front sheet).
- Palette comes from Paper Signal tokens — no indigo, no blue.

## Web notes

- `apps/web/src/routes/__root.tsx` links SVG + 32/16 PNG favicons, manifest,
  apple-touch-icon and loads `styles/paper-signal.css` after `app.css`; preloads Archivo,
  Anton and Plex Mono; theme-color `#f0efe8`.
- Manifest colours are `#f0efe8`; `sw.js` cache is `drivex-shell-v5` (precaches the new
  fonts + favicons), registered as `sw.js?v=4`.
- `public/offline.html` and the `/offline` route use the Paper Signal palette and the new
  mark.
