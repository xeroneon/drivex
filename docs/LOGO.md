# DriveX brand — cloud mark rules

The DriveX mark is a single white cloud on the accent-gradient rounded plate. One
geometry source (`docs/icon-concepts/generate.py`, 108-unit adaptive-icon space) produces
every asset, so the web logo, favicon, launcher icon, themed icon and status-bar glyph
cannot drift.

## The mark

- **Plate:** rounded square, inset 1/32 on the web mark (rx 9/32); full-bleed on the
  Android adaptive background. Gradient from the Design tokens: `#A5ABFB → #6366F1 → #4F46E5`
  (tokens.css accent ramp, 135°), plus a soft top-left radial glow (`#FFFFFF` 20% → 0).
- **Glyph:** one cloud silhouette — rounded base pill (x 30, y 48, 48×20, r 10 on the
  108 grid) plus two circles (big lobe at 61,46 r 15; left lobe at 43.5,51 r 10.5). Fill is
  a subtle white→`#E2E5FF` vertical gradient on the plate; solid white when used as a mask.
- **Web tile scale:** the cloud spans 22/32 units (69% of the plate) centred at (16,16) —
  matching what a launcher mask shows of a 108 canvas (centre 72 units).
- **Safe circle:** adaptive-icon ink stays inside the 66dp safe circle (centre 54,54,
  r 33); measured cloud max radius is 25.62.
- **Monochrome layer:** the same three shapes as a single-colour white silhouette
  (`ic_launcher_monochrome.xml`); the launcher tints it, so no gradients/alpha there.
- **Status-bar / notification icon:** `ic_stat_drivex.xml`, 24dp solid-white alpha mask
  (same 3 shapes at 0.4 scale, ~2.4dp inset, no partial alpha). The system tints it.
- **No other colours, no letter monogram, no paper/folder-grid clichés.** Don't place the
  glyph off-centre or recompose the cloud lobes by hand — edit `generate.py` and re-run.

## Assets produced (re-run `python3 docs/icon-concepts/generate.py`)

| Asset | Path |
|---|---|
| Geometry generator + preview sheet | `docs/icon-concepts/generate.py`, `cloud-logo-preview.png`, `cloud-logo-master.svg` |
| Web logo (React, 32 viewBox) | `apps/web/src/components/Logo.tsx` |
| Favicon | `apps/web/public/favicon.svg` |
| Repo/README icon | `assets/icon.svg` |
| Android adaptive icon | `apps/android/app/src/main/res/drawable/ic_launcher_{background,foreground,monochrome}.xml` + `mipmap-anydpi-v26/ic_launcher{,_round}.xml` |
| Android status-bar icon | `apps/android/app/src/main/res/drawable/ic_stat_drivex.xml` |

## Android icon rules (applied)

- 108×108 adaptive viewport, full-bleed gradient background vector, foreground glyph
  inside the 66dp safe circle, monochrome layer wired in both mipmap XMLs.
- `values/colors.xml` holds only the `ic_launcher_background` fallback colour and the
  dark window background (`#09090D`).
- `values/themes.xml` uses `Theme.DriveX` (window/status/nav bars = `drivex_window`).
- Status-bar icon is a separate 24dp mask (never reuse the colored launcher foreground).
- Palette comes from DriveX tokens — no AOSP blue.

## Chat preview (status-bar mockup centring)

`cloud-logo-preview.png` includes the status-bar/notification mockups; the glyph is drawn
at the same centre as the tinted circle (24-unit icon at 1:1 inside a 40-unit circle, both
centred), matching how Android 12+ renders `setSmallIcon` in the shade header.
