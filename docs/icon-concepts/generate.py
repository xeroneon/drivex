#!/usr/bin/env python3
"""
DriveX cloud logo — single geometry source for the web mark, the adaptive-icon
foreground/background/monochrome layers, the 24dp status-bar glyph and the
preview sheets.

Coordinate space: the adaptive-icon 108x108 viewport. The cloud is three
overlapping shapes (rounded base pill + two circles). Every other asset scales
or translates those numbers, so the preview sheets and the shipped vector
drawables cannot drift.

Run: python3 docs/icon-concepts/generate.py
"""
from __future__ import annotations

import os
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
HERE = Path(__file__).resolve().parent
ANDROID_RES = ROOT / "apps" / "android" / "app" / "src" / "main" / "res"
WEB_PUBLIC = ROOT / "apps" / "web" / "public"
ASSETS = ROOT / "assets"

# ── Cloud geometry (108 viewport) ────────────────────────────────────────────
BASE = (30.0, 48.0, 48.0, 20.0, 10.0)  # x, y, w, h, r
LOBE_BIG = (61.0, 46.0, 15.0)  # cx, cy, r
LOBE_LEFT = (43.5, 51.0, 10.5)  # cx, cy, r
CLOUD_CENTER = (54.0, 49.5)  # bounding-box centre of the union (30..78, 31..68)
CENTER = (54.0, 54.0)

# ── Palette (DriveX accent ramp, packages/ui/src/tokens.css) ────────────────
GRAD_START = "#A5ABFB"
GRAD_MID = "#6366F1"
GRAD_END = "#4F46E5"
CLOUD_TOP = "#FFFFFF"
CLOUD_BOTTOM = "#E2E5FF"

# Adaptive safe circle = centre r=33; the cloud bounding circle is r≈24.
SAFE_RADIUS = 33.0


def f(v: float) -> str:
    s = f"{round(v, 2):g}"
    return "0" if s == "-0" else s


def rrect_path(x: float, y: float, w: float, h: float, r: float) -> str:
    return (
        f"M{f(x + r)},{f(y)} h{f(w - 2 * r)} "
        f"a{f(r)},{f(r)} 0 0 1 {f(r)},{f(r)} v{f(h - 2 * r)} "
        f"a{f(r)},{f(r)} 0 0 1 {f(-r)},{f(r)} h{f(-(w - 2 * r))} "
        f"a{f(r)},{f(r)} 0 0 1 {f(-r)},{f(-r)} v{f(-(h - 2 * r))} "
        f"a{f(r)},{f(r)} 0 0 1 {f(r)},{f(-r)} z"
    )


def circle_path(cx: float, cy: float, r: float) -> str:
    return (
        f"M{f(cx - r)},{f(cy)} a{f(r)},{f(r)} 0 1 0 {f(2 * r)},0 "
        f"a{f(r)},{f(r)} 0 1 0 {f(-2 * r)},0 z"
    )


def cloud_shapes(scale: float = 1.0, offset: tuple[float, float] = (0.0, 0.0),
                 center: tuple[float, float] = CENTER) -> dict[str, str]:
    """Return the cloud's three pathData strings transformed into a target frame."""
    ox, oy = offset
    cx, cy = center

    def tx(x: float, y: float) -> tuple[float, float]:
        return (
            ox + (x - cx) * scale + cx,
            oy + (y - cy) * scale + cy,
        )

    bx, by, bw, bh, br = BASE
    sx, sy = tx(bx, by)
    base = rrect_path(sx, sy, bw * scale, bh * scale, br * scale)
    bigx, bigy = tx(LOBE_BIG[0], LOBE_BIG[1])
    leftx, lefty = tx(LOBE_LEFT[0], LOBE_LEFT[1])
    return {
        "base": base,
        "lobe_big": circle_path(bigx, bigy, LOBE_BIG[2] * scale),
        "lobe_left": circle_path(leftx, lefty, LOBE_LEFT[2] * scale),
    }


def web_cloud_paths() -> dict[str, str]:
    """Cloud mapped into the 32x32 web plate (same visual scale as a masked launcher tile).

    A launcher mask shows the centre 72 units of the 108 canvas; the web plate
    is the full 32px tile, so the cloud is scaled 32/72 * (48/48) and centred.
    """
    scale = 22.0 / 48.0  # cloud width 48 → 22px in a 32px plate (69%)
    cx, cy = 16.0, 16.0
    bx, by, bw, bh, br = BASE
    base = rrect_path(
        cx + (bx - CLOUD_CENTER[0]) * scale,
        cy + (by - CLOUD_CENTER[1]) * scale,
        bw * scale,
        bh * scale,
        br * scale,
    )
    big = circle_path(
        cx + (LOBE_BIG[0] - CLOUD_CENTER[0]) * scale,
        cy + (LOBE_BIG[1] - CLOUD_CENTER[1]) * scale,
        LOBE_BIG[2] * scale,
    )
    left = circle_path(
        cx + (LOBE_LEFT[0] - CLOUD_CENTER[0]) * scale,
        cy + (LOBE_LEFT[1] - CLOUD_CENTER[1]) * scale,
        LOBE_LEFT[2] * scale,
    )
    return {"base": base, "lobe_big": big, "lobe_left": left}


def status_paths() -> dict[str, str]:
    """24dp status-bar alpha mask (solid white, ~2.4dp inset)."""
    scale = 0.4
    cx, cy = 12.0, 12.0
    bx, by, bw, bh, br = BASE
    base = rrect_path(
        cx + (bx - CLOUD_CENTER[0]) * scale,
        cy + (by - CLOUD_CENTER[1]) * scale,
        bw * scale,
        bh * scale,
        br * scale,
    )
    big = circle_path(
        cx + (LOBE_BIG[0] - CLOUD_CENTER[0]) * scale,
        cy + (LOBE_BIG[1] - CLOUD_CENTER[1]) * scale,
        LOBE_BIG[2] * scale,
    )
    left = circle_path(
        cx + (LOBE_LEFT[0] - CLOUD_CENTER[0]) * scale,
        cy + (LOBE_LEFT[1] - CLOUD_CENTER[1]) * scale,
        LOBE_LEFT[2] * scale,
    )
    return {"base": base, "lobe_big": big, "lobe_left": left}


def svg_cloud(paths: dict[str, str], fill: str = "url(#cloudFill)") -> str:
    return "\n".join(
        f'  <path d="{d}" fill="{fill}"/>' for d in (paths["base"], paths["lobe_big"], paths["lobe_left"])
    )


def web_logo_svg(size: int = 32, rounded: bool = True, press_plate_border: bool = True) -> str:
    paths = web_cloud_paths()
    rx = 9 if rounded else 0
    border = (
        f'  <rect x="1.6" y="1.6" width="28.8" height="28.8" rx="8.4" '
        f'stroke="rgba(255,255,255,0.28)" stroke-width="1.2" fill="none"/>\n'
        if press_plate_border
        else ""
    )
    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="{size}" height="{size}" viewBox="0 0 32 32" fill="none">
  <defs>
    <linearGradient id="plate" x1="3" y1="2" x2="29" y2="31" gradientUnits="userSpaceOnUse">
      <stop stop-color="{GRAD_START}"/>
      <stop offset=".55" stop-color="{GRAD_MID}"/>
      <stop offset="1" stop-color="{GRAD_END}"/>
    </linearGradient>
    <linearGradient id="cloudFill" x1="16" y1="7" x2="16" y2="25" gradientUnits="userSpaceOnUse">
      <stop stop-color="{CLOUD_TOP}"/>
      <stop offset="1" stop-color="{CLOUD_BOTTOM}"/>
    </linearGradient>
  </defs>
  <rect x="1" y="1" width="30" height="30" rx="{rx}" fill="url(#plate)"/>
{border}{svg_cloud(paths)}
</svg>
'''


def cloud_master_svg(px: int = 512) -> str:
    """Rounded-tile master: full-canvas gradient plate + masked-launcher-scale cloud."""
    paths = cloud_shapes(scale=0.9)  # 108-space: cloud 48 → 43.2, matches masked centre-72 look
    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="{px}" height="{px}" viewBox="0 0 108 108">
  <defs>
    <linearGradient id="plate" x1="10" y1="8" x2="98" y2="100" gradientUnits="userSpaceOnUse">
      <stop stop-color="{GRAD_START}"/>
      <stop offset=".55" stop-color="{GRAD_MID}"/>
      <stop offset="1" stop-color="{GRAD_END}"/>
    </linearGradient>
    <radialGradient id="glow" cx="30" cy="24" r="70" gradientUnits="userSpaceOnUse">
      <stop stop-color="#FFFFFF" stop-opacity=".20"/>
      <stop offset="1" stop-color="#FFFFFF" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="cloudFill" x1="54" y1="30" x2="54" y2="72" gradientUnits="userSpaceOnUse">
      <stop stop-color="{CLOUD_TOP}"/>
      <stop offset="1" stop-color="{CLOUD_BOTTOM}"/>
    </linearGradient>
  </defs>
  <rect x="0" y="0" width="108" height="108" rx="27" fill="url(#plate)"/>
  <rect x="0" y="0" width="108" height="108" rx="27" fill="url(#glow)"/>
  <g transform="translate(54 54) scale(0.9) translate(-54 -54)">
{svg_cloud(paths)}
  </g>
</svg>
'''


# ── Preview sheet ────────────────────────────────────────────────────────────

def tile(x: int, y: int, size: int, mask: str, art_scale: float = 1.0,
         plate: str = "url(#plate)", rounded_rx: float | None = None) -> str:
    """A launcher-style tile rendering the art's centre 72 units (viewBox 18 18 72 72)."""
    inner = f'viewBox="18 18 72 72" width="{size}" height="{size}"'
    cloud = cloud_shapes(scale=art_scale)
    cloud_svg = svg_cloud(cloud)
    if mask == "circle":
        clip = f'clip-path="url(#clipCircle)"'
    else:
        clip = f'clip-path="url(#clipRound{rounded_rx})"'
    return f'''
  <g transform="translate({x} {y})">
    <svg width="{size}" height="{size}" viewBox="0 0 {size} {size}" overflow="visible">
      <rect x="0" y="0" width="{size}" height="{size}" fill="{plate}" {clip}/>
      <svg x="0" y="0" {inner} overflow="visible">
        {cloud_svg.replace("url(#cloudFill)", "url(#cloudFillTile)")}
      </svg>
    </svg>
  </g>'''


def preview_sheet() -> str:
    W, H = 1440, 980
    parts: list[str] = []
    parts.append(f'''<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">
  <defs>
    <linearGradient id="plate" x1="10" y1="8" x2="98" y2="100" gradientUnits="userSpaceOnUse">
      <stop stop-color="{GRAD_START}"/><stop offset=".55" stop-color="{GRAD_MID}"/><stop offset="1" stop-color="{GRAD_END}"/>
    </linearGradient>
    <radialGradient id="plateGlow" cx="30" cy="24" r="70" gradientUnits="userSpaceOnUse">
      <stop stop-color="#FFFFFF" stop-opacity=".20"/><stop offset="1" stop-color="#FFFFFF" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="cloudFillTile" x1="54" y1="30" x2="54" y2="72" gradientUnits="userSpaceOnUse">
      <stop stop-color="{CLOUD_TOP}"/><stop offset="1" stop-color="{CLOUD_BOTTOM}"/>
    </linearGradient>
    <clipPath id="clipCircle"><circle cx="54" cy="54" r="36"/></clipPath>
    <clipPath id="clipRound18"><rect x="18" y="18" width="72" height="72" rx="18"/></clipPath>
    <clipPath id="clipRound12"><rect x="18" y="18" width="72" height="72" rx="12"/></clipPath>
    <linearGradient id="wallDark" x1="0" y1="0" x2="0" y2="1">
      <stop stop-color="#0B0B14"/><stop offset="1" stop-color="#1B1B2E"/>
    </linearGradient>
    <linearGradient id="wallLight" x1="0" y1="0" x2="0" y2="1">
      <stop stop-color="#EEF0FA"/><stop offset="1" stop-color="#D9DCEF"/>
    </linearGradient>
  </defs>
  <rect width="{W}" height="{H}" fill="#0C0C12"/>
  <text x="48" y="58" font-family="system-ui, -apple-system, 'Segoe UI', sans-serif" font-size="30" font-weight="680" fill="#F4F4F6">DriveX cloud mark</text>
  <text x="48" y="86" font-family="system-ui, -apple-system, 'Segoe UI', sans-serif" font-size="15" fill="#8B8B9A">One gradient plate, one white cloud. Same geometry in the web logo, favicon, Android adaptive icon and notification mask.</text>
''')

    # Hero tile (rounded mask, 108-space plate + glow + cloud)
    hero_paths = cloud_shapes(scale=0.94)
    parts.append(f'''  <g transform="translate(70 130) scale({230 / 108:.4f})">
    <rect x="0" y="0" width="108" height="108" rx="25" fill="url(#plate)"/>
    <rect x="0" y="0" width="108" height="108" rx="25" fill="url(#plateGlow)"/>
    {svg_cloud(hero_paths)}
  </g>''')
    parts.append('<text x="70" y="392" font-family="system-ui, sans-serif" font-size="14" font-weight="600" fill="#A5A5B4">Hero tile (rounded mask)</text>')

    # Circle mask on dark wallpaper
    parts.append('<rect x="360" y="130" width="230" height="230" rx="40" fill="url(#wallDark)"/>')
    parts.append(tile(380, 150, 190, "circle"))
    parts.append('<text x="360" y="392" font-family="system-ui, sans-serif" font-size="14" font-weight="600" fill="#A5A5B4">Circle mask · dark home</text>')

    # Squircle on light wallpaper
    parts.append('<rect x="650" y="130" width="230" height="230" rx="40" fill="url(#wallLight)"/>')
    parts.append(tile(670, 150, 190, "round", rounded_rx=18))
    parts.append('<text x="650" y="392" font-family="system-ui, sans-serif" font-size="14" font-weight="600" fill="#A5A5B4">Squircle mask · light home</text>')

    # Size ladder
    parts.append('<text x="940" y="154" font-family="system-ui, sans-serif" font-size="14" font-weight="600" fill="#A5A5B4">96 · 72 · 54 · 40 · 32 px</text>')
    lx, ly = 940, 180
    for sz in (96, 72, 54, 40, 32):
        parts.append(tile(lx, ly, sz, "round", rounded_rx=18))
        lx += sz + 22
    parts.append('<text x="940" y="320" font-family="system-ui, sans-serif" font-size="14" font-weight="600" fill="#A5A5B4">Web mark 48 px + favicon 16 px</text>')
    # Web logo (32-space) rendered at 48 and 16
    web_paths = web_cloud_paths()
    for (wx, ws) in ((940, 72), (1034, 32), (1090, 16)):
        parts.append(f'''  <svg x="{wx}" y="340" width="{ws}" height="{ws}" viewBox="0 0 32 32">
    <rect x="1" y="1" width="30" height="30" rx="9" fill="url(#plate)"/>
    <rect x="1.6" y="1.6" width="28.8" height="28.8" rx="8.4" stroke="rgba(255,255,255,0.28)" stroke-width="1.2" fill="none"/>
{svg_cloud(web_paths)}
  </svg>''')

    # Monochrome themed icons
    mono_paths = cloud_shapes()
    mono = "\n".join(
        f'<path d="{mono_paths[k]}" fill="#000000"/>' for k in ("base", "lobe_big", "lobe_left")
    )
    parts.append('<text x="70" y="470" font-family="system-ui, sans-serif" font-size="14" font-weight="600" fill="#A5A5B4">Monochrome (themed icons)</text>')
    # themed dark
    parts.append(f'''  <g transform="translate(70 492)">
    <rect width="170" height="120" rx="26" fill="#24263A"/>
    <g transform="translate(25 12) scale(1.1)">
      <g transform="translate(0 0)">
        <svg width="108" height="108" viewBox="0 0 108 108">
          {mono.replace("#000000", "#C7CDFF")}
        </svg>
      </g>
    </g>
  </g>''')
    parts.append(f'''  <g transform="translate(260 492)">
    <rect width="170" height="120" rx="26" fill="#E6E8F6"/>
    <g transform="translate(25 12) scale(1.1)">
      <svg width="108" height="108" viewBox="0 0 108 108">
        {mono.replace("#000000", "#4F46E5")}
      </svg>
    </g>
  </g>''')

    # Status bar icon mockup
    sp = status_paths()
    stat = "\n".join(
        f'<path d="{sp[k]}" fill="#FFFFFF"/>' for k in ("base", "lobe_big", "lobe_left")
    )
    stat_dark = "\n".join(
        f'<path d="{sp[k]}" fill="#1A1A22"/>' for k in ("base", "lobe_big", "lobe_left")
    )
    parts.append('<text x="70" y="660" font-family="system-ui, sans-serif" font-size="14" font-weight="600" fill="#A5A5B4">Status-bar notification icon (24dp alpha mask, always white fill)</text>')
    # dark status bar mock
    parts.append(f'''  <g transform="translate(70 680)">
    <rect width="420" height="46" rx="17" fill="#12122A"/>
    <g transform="translate(390 11) scale(1)">{stat}</g>
    <text x="16" y="29" font-family="system-ui, sans-serif" font-size="14" font-weight="600" fill="#FFFFFF">9:41</text>
  </g>''')
    # light status bar mock (system tints mask dark)
    parts.append(f'''  <g transform="translate(520 680)">
    <rect width="420" height="46" rx="17" fill="#E9EBF5"/>
    <g transform="translate(390 11) scale(1)">{stat_dark}</g>
    <text x="16" y="29" font-family="system-ui, sans-serif" font-size="14" font-weight="600" fill="#14141C">9:41</text>
  </g>''')
    # notification row mock: circle tinted bg, centred glyph (24u icon at 12u centre)
    parts.append(f'''  <g transform="translate(70 746)">
    <rect width="420" height="72" rx="20" fill="#181822"/>
    <circle cx="38" cy="36" r="20" fill="#2E3148"/>
    <g transform="translate(26 24) scale(1)">{stat}</g>
    <text x="76" y="32" font-family="system-ui, sans-serif" font-size="14" font-weight="650" fill="#F4F4F6">DriveX</text>
    <text x="76" y="52" font-family="system-ui, sans-serif" font-size="13" fill="#A5A5B4">Uploading photo.jpg · 64%</text>
  </g>''')
    parts.append(f'''  <g transform="translate(520 746)">
    <rect width="420" height="72" rx="20" fill="#FFFFFF"/>
    <circle cx="38" cy="36" r="20" fill="#E6E8FA"/>
    <g transform="translate(26 24) scale(1)">{stat_dark}</g>
    <text x="76" y="32" font-family="system-ui, sans-serif" font-size="14" font-weight="650" fill="#13131A">DriveX</text>
    <text x="76" y="52" font-family="system-ui, sans-serif" font-size="13" fill="#55555F">Uploading photo.jpg · 64%</text>
  </g>''')

    parts.append('''  <text x="70" y="876" font-family="system-ui, sans-serif" font-size="13" fill="#8B8B9A">Safe circle r=33 on the 108 viewport: cloud ink stays inside r≈24. Monochrome + status icon are solid single-colour silhouettes (no gradients, no partial alpha).</text>
  <text x="70" y="900" font-family="system-ui, sans-serif" font-size="13" fill="#8B8B9A">Status glyph is drawn centred in its tinted circle (24-unit icon at 1:1 in a 40-unit circle) — Android 12+ centres small icons in the shade header.</text>
</svg>''')
    return "\n".join(parts)


def write_android_resources() -> None:
    drawable = ANDROID_RES / "drawable"
    mipmap = ANDROID_RES / "mipmap-anydpi-v26"
    values = ANDROID_RES / "values"
    for d in (drawable, mipmap, values):
        d.mkdir(parents=True, exist_ok=True)

    # Background: full-bleed gradient + soft top-left glow.
    (drawable / "ic_launcher_background.xml").write_text(f'''<?xml version="1.0" encoding="utf-8"?>
<!-- DriveX adaptive-icon background plate: full-bleed accent gradient + soft glow.
     Colors come from the DriveX token ramp in packages/ui/src/tokens.css. -->
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    xmlns:aapt="http://schemas.android.com/aapt"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="108"
    android:viewportHeight="108">
    <path android:pathData="M0,0h108v108h-108z">
        <aapt:attr name="android:fillColor">
            <gradient
                android:type="linear"
                android:startX="10" android:startY="8"
                android:endX="98" android:endY="100"
                android:startColor="#FF{GRAD_START[1:]}"
                android:centerColor="#FF{GRAD_MID[1:]}"
                android:endColor="#FF{GRAD_END[1:]}" />
        </aapt:attr>
    </path>
    <path android:pathData="{circle_path(30, 24, 70)}">
        <aapt:attr name="android:fillColor">
            <gradient
                android:type="radial"
                android:centerX="30" android:centerY="24"
                android:gradientRadius="70"
                android:startColor="#33FFFFFF"
                android:endColor="#00FFFFFF" />
        </aapt:attr>
    </path>
</vector>
''')

    shapes = cloud_shapes()
    cloud_body = "\n".join(
        f'''    <path android:pathData="{shapes[k]}">
        <aapt:attr name="android:fillColor">
            <gradient
                android:type="linear"
                android:startX="54" android:startY="30"
                android:endX="54" android:endY="72"
                android:startColor="#FF{CLOUD_TOP[1:]}"
                android:endColor="#FF{CLOUD_BOTTOM[1:]}" />
        </aapt:attr>
    </path>''' for k in ("base", "lobe_big", "lobe_left")
    )
    (drawable / "ic_launcher_foreground.xml").write_text(f'''<?xml version="1.0" encoding="utf-8"?>
<!-- DriveX launcher icon foreground: the cloud mark on the 108dp adaptive grid.
     All ink sits inside the 66dp safe circle (centre 54,54 r=33). -->
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    xmlns:aapt="http://schemas.android.com/aapt"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="108"
    android:viewportHeight="108">
{cloud_body}
</vector>
''')

    mono_body = "\n".join(
        f'    <path android:fillColor="#FFFFFFFF" android:pathData="{shapes[k]}" />'
        for k in ("base", "lobe_big", "lobe_left")
    )
    (drawable / "ic_launcher_monochrome.xml").write_text(f'''<?xml version="1.0" encoding="utf-8"?>
<!-- DriveX themed-icon layer: single-colour cloud silhouette (the launcher tints it). -->
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="108"
    android:viewportHeight="108">
{mono_body}
</vector>
''')

    sp = status_paths()
    status_body = "\n".join(
        f'    <path android:fillColor="#FFFFFFFF" android:pathData="{sp[k]}" />'
        for k in ("base", "lobe_big", "lobe_left")
    )
    (drawable / "ic_stat_drivex.xml").write_text(f'''<?xml version="1.0" encoding="utf-8"?>
<!-- DriveX status-bar / notification small icon: 24dp monochrome alpha mask.
     Solid white shapes only (no partial alpha), ~2.4dp inset; Android tints it. -->
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="24dp"
    android:height="24dp"
    android:viewportWidth="24"
    android:viewportHeight="24">
{status_body}
</vector>
''')

    for name in ("ic_launcher.xml", "ic_launcher_round.xml"):
        (mipmap / name).write_text('''<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@drawable/ic_launcher_background" />
    <foreground android:drawable="@drawable/ic_launcher_foreground" />
    <monochrome android:drawable="@drawable/ic_launcher_monochrome" />
</adaptive-icon>
''')

    (values / "colors.xml").write_text('''<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="drivex_window">#FF09090D</color>
    <color name="ic_launcher_background">#FF4F46E5</color>
</resources>
''')

    (values / "themes.xml").write_text('''<?xml version="1.0" encoding="utf-8"?>
<resources>
    <style name="Theme.DriveX" parent="@android:style/Theme.Material.NoActionBar">
        <item name="android:windowBackground">@color/drivex_window</item>
        <item name="android:statusBarColor">@color/drivex_window</item>
        <item name="android:navigationBarColor">@color/drivex_window</item>
    </style>
</resources>
''')


def main() -> None:
    write_android_resources()

    master = cloud_master_svg()
    (HERE / "cloud-logo-master.svg").write_text(master)

    web_paths = web_cloud_paths()
    # Web logo snippets (the React component mirrors this 32x32 SVG).
    (HERE / "web-logo-32.svg").write_text(web_logo_svg(32))

    favicon = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" fill="none">
  <defs>
    <linearGradient id="plate" x1="3" y1="2" x2="29" y2="31" gradientUnits="userSpaceOnUse">
      <stop stop-color="{GRAD_START}"/>
      <stop offset=".55" stop-color="{GRAD_MID}"/>
      <stop offset="1" stop-color="{GRAD_END}"/>
    </linearGradient>
    <linearGradient id="cloudFill" x1="16" y1="7" x2="16" y2="25" gradientUnits="userSpaceOnUse">
      <stop stop-color="{CLOUD_TOP}"/>
      <stop offset="1" stop-color="{CLOUD_BOTTOM}"/>
    </linearGradient>
  </defs>
  <rect x="1" y="1" width="30" height="30" rx="9" fill="url(#plate)"/>
  <rect x="1.6" y="1.6" width="28.8" height="28.8" rx="8.4" stroke="rgba(255,255,255,0.28)" stroke-width="1.2"/>
{svg_cloud(web_paths)}
</svg>
'''
    WEB_PUBLIC.mkdir(parents=True, exist_ok=True)
    (WEB_PUBLIC / "favicon.svg").write_text(favicon)

    # Repo asset (64px master)
    icon = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none">
  <defs>
    <linearGradient id="plate" x1="6" y1="4" x2="58" y2="62" gradientUnits="userSpaceOnUse">
      <stop stop-color="{GRAD_START}"/>
      <stop offset=".55" stop-color="{GRAD_MID}"/>
      <stop offset="1" stop-color="{GRAD_END}"/>
    </linearGradient>
    <linearGradient id="cloudFill" x1="32" y1="14" x2="32" y2="50" gradientUnits="userSpaceOnUse">
      <stop stop-color="{CLOUD_TOP}"/>
      <stop offset="1" stop-color="{CLOUD_BOTTOM}"/>
    </linearGradient>
  </defs>
  <rect x="2" y="2" width="60" height="60" rx="18" fill="url(#plate)"/>
  <rect x="3.2" y="3.2" width="57.6" height="57.6" rx="16.8" stroke="rgba(255,255,255,0.28)" stroke-width="2.4"/>
  <g transform="scale(2) translate(0 0)">
    <g transform="translate(0 0)">
{svg_cloud(web_paths)}
    </g>
  </g>
</svg>
'''
    ASSETS.mkdir(parents=True, exist_ok=True)
    (ASSETS / "icon.svg").write_text(icon)

    # Preview sheet → SVG + PNG
    sheet_svg = preview_sheet()
    sheet_path = HERE / "cloud-logo-preview.svg"
    sheet_path.write_text(sheet_svg)
    png = HERE / "cloud-logo-preview.png"
    subprocess.run(["rsvg-convert", "-o", str(png), str(sheet_path)], check=True)

    # Also export the master as a PNG
    subprocess.run(
        ["rsvg-convert", "-o", str(HERE / "cloud-logo-master.png"), str(HERE / "cloud-logo-master.svg")],
        check=True,
    )

    # Structural verification: safe-circle radius of the cloud geometry.
    pts = []
    bx, by, bw, bh, br = BASE
    for cx, cy, r in ((bx + br, by + br, br), (bx + bw - br, by + bh - br, br), (LOBE_BIG[0], LOBE_BIG[1], LOBE_BIG[2]), (LOBE_LEFT[0], LOBE_LEFT[1], LOBE_LEFT[2])):
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1), (0.7071, 0.7071), (-0.7071, 0.7071), (0.7071, -0.7071), (-0.7071, -0.7071)):
            pts.append((cx + dx * r, cy + dy * r))
    max_r = max(((x - 54) ** 2 + (y - 54) ** 2) ** 0.5 for x, y in pts)
    assert max_r < SAFE_RADIUS, f"cloud exceeds safe circle: {max_r:.2f} > {SAFE_RADIUS}"
    print(f"cloud max radius from centre: {max_r:.2f} (safe {SAFE_RADIUS})")
    print("wrote android res, web favicon, assets/icon.svg, master + previews")


if __name__ == "__main__":
    main()
