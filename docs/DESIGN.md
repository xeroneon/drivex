# DriveX design — Paper Signal

**Paper Signal** is DriveX's visual identity: the same Graphic Realism system MailX uses,
applied to a file drive. Warm paper, carbon ink, acid-lime seal, die-cut slabs, frosted
glass, Swiss grotesk + Anton + mono metadata. (An earlier pass proposed a separate
"Blue Line" cyanotype identity; the user chose to share the MailX theme family instead.)

## Palette

| Token | Hex / value | Role |
|---|---|---|
| paper | `#F0EFE8` | full-bleed canvas, all screens |
| paper hi | `#FBFAF4` | cards, sheets, inputs, frosted panels |
| paper dim | `#E6E3D7` | raised/striped surfaces, active nav hover |
| carbon ink | `#0A0B09` | text, rules, ink slabs, primary buttons |
| acid lime | `#C8FF14` | wedge, active/seal, primary button text, folder wash |
| alert | `#FF5A1F` / `#B93A12` | danger text and soft washes |

Two schemes, user-selectable (**System** default, **Paper** light, **Carbon** dark): the web
resolves `data-theme="light|dark"` on `<html>` in `apps/web/src/lib/theme.ts` (pre-paint inline
script, persisted in `localStorage` under `drivex-theme`, follows `prefers-color-scheme` when
System); Android resolves `ThemeMode` (`SYSTEM/LIGHT/DARK`, persisted in `AppPrefs`) via
`isSystemInDarkTheme()`. Paper text contrast: ink on paper ≈ 17:1, muted ≈ 8:1, subtle ≈ 5.5:1;
lime on ink ≈ 15:1.

### Carbon (dark)

Carbon is the night shift of Paper Signal — **warm carbon paper, not blue-grey**:

| Token | Hex / value | Role |
|---|---|---|
| field | `#11120E` | full-bleed carbon canvas |
| sheet | `#1A1C16` | cards, sheets, inputs-focus, panels |
| hover | `#22251C` | card/surface hover |
| raised / dim | `#20231B` / `#24271E` | secondary surfaces, table heads |
| plate | `#181A14` | opaque dark plates behind controls that can sit over the wedge (search, secondary buttons, filter tabs, theme switch, icon buttons) |
| warm paper ink | `#F2F0E7` | primary text, paper linework (muted 78%, subtle 64%) |
| acid lime | `#C8FF14` | **constant** corner wedge + inverted active/primary slabs with `#0A0B09` ink |
| alert | `#FF6A3D` / `#FF8A7D` | danger washes/text |

- The lime wedge keeps full strength in both themes (never dimmed). Controls that can overlap
  it sit on opaque dark plates so warm-paper text never lands directly on lime.
- Active sidebar, primary buttons and active filter tabs invert: lime slab + carbon ink text
  (the mirror of Paper's ink slab + lime text). Selected cards/rows use a lime hairline and
  lime-tinted plate instead of a solid lime fill.
- Grain switches to soft-light; shadows deepen to black; cards keep a 1px warm-paper border
  (rgba(242,240,231,0.3)); glyphs use dark category washes with tinted/paper ink; folders stay
  acid-lime plates with ink glyph.
- Android: `DxCarbon` in `ui/theme/Tokens.kt`; `dxField` keeps the full lime wedge but clips
  it below the top bar/actions in dark (and suppresses it in the drawer and splash) so
  warm-paper chrome never sits on lime; system bars switch to light icons; Settings →
  Appearance offers System / Paper / Carbon. Web: `[data-theme="dark"]` token block in
  `tokens.css` + `apps/web/src/styles/paper-signal-dark.css`; `ThemeToggle` (Auto / Paper /
  Carbon) in the topbar and on the login screen with a toast confirmation; offline pages read
  the same preference.

## Type

- **Archivo variable (100–900):** all UI and display headings; page titles, auth/modal/
  empty titles and wordmark are 900 uppercase with tight negative tracking.
- **Anton:** big numerals (e.g. storage hero usage).
- **IBM Plex Mono (400/500/600):** metadata, labels, buttons (uppercase), chips, inputs
  labels, breadcrumb ancestors, code, timestamps.

Both web (`apps/web/public/fonts/*.woff2`, OFL licenses included) and Android
(`res/font/archivo.ttf`, `anton.ttf`, `plex_mono_*.ttf`) self-host the fonts.

## Layout & motifs

- **Paper + lime wedge + grain:** `body::before` draws the acid-lime ink wedge bleeding off
  the top-right (`clip-path` polygon); `body::after` applies a multiplied fractal-noise
  grain over the whole app. Android `dxField` draws the paper + same wedge polygon.
- **Ink slabs & die-cut corners:** active sidebar items, primary buttons, avatars, empty
  icons and selected states are ink shapes with lime text/icons and cut top-right corners
  (`clip-path` chamfer / Compose `CutCornerShape`). Controls default to square corners.
- **Cards & lists:** paper-hi sheets with 1px ink borders, 3px offset ink shadows that shift
  on hover, lime selection wash, ink-bordered thumbnail wells (`card` + `list`).
- **Frosted glass:** auth card, modals, settings/empty states use translucent paper-hi
  gradients with white borders, blur + saturate, and deep soft shadows.
- **Folder wash:** folder glyphs/tiles sit on acid-lime plates; other file categories use
  muted ink-on-paper washes so folders read as the primary object.

## Where it lives

- **Tokens:** `packages/ui/src/tokens.css` (single source for web colours, zero radii, type;
  `--dx-paper`, `--dx-ink`, `--dx-lime`, `--dx-number`; `:root[data-theme="dark"]` Carbon
  block). `apps/web/src/styles/paper-signal-dark.css` holds component dark overrides.
- **Web:** `apps/web/src/styles/paper-signal.css` loaded after `app.css`; `Logo.tsx`,
  favicon/PWA icons, manifest colours (`#f0efe8`), `offline.html` + `/offline`, service
  worker cache `drivex-shell-v6` (`sw.js?v=5`); `ThemeToggle` + `lib/theme.ts`; offline pages
  theme-aware.
- **Android:** `ui/theme/Tokens.kt` (Paper Signal palette, Archivo/Anton/Plex Mono,
  `DxCut`/`DxCutSmall`, light scheme), `ui/theme/Blueprint.kt` (`dxField` paper + lime
  wedge), `ui/components/Glyphs.kt` (Paper Signal `LogoMark`, category washes, cut buttons/
  pills/avatars), drawer ink active slab, square/chamfer control mapping, light transparent
  system bars. Theme picker removed from Settings; Paper Signal is fixed.
- **Icon / brand rules:** `docs/LOGO.md` and `docs/icon-concepts/generate.py`.
