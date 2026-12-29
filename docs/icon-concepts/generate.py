#!/usr/bin/env python3
"""
DriveX icon — “Paper Signal” (Graphic Realism, same family as MailX).

One geometry source for the web mark, PWA icons, Android adaptive layers,
status-bar glyph and repo icon: a warm-paper tile with the acid-lime ink wedge
and a carbon-ink chamfered slab carrying a paper sheet stack with a lime index
tab.

Coordinate space: 108x108 (adaptive-icon canvas); the slab glyph is scaled
x0.93 about the centre and stays inside the 66dp safe circle (r=33). Raster QA
checks the rendered pixels.

Run: python3 docs/icon-concepts/generate.py
"""
from __future__ import annotations

import shutil
import struct
import subprocess
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
HERE = Path(__file__).resolve().parent
ANDROID_RES = ROOT / "apps" / "android" / "app" / "src" / "main" / "res"
WEB_PUBLIC = ROOT / "apps" / "web" / "public"
ASSETS = ROOT / "assets"
SHEET_DIR = HERE / "paper-signal"

# ── Palette (matches packages/ui/src/tokens.css) ───────────────────────────
PAPER = "#F0EFE8"
PAPER_HI = "#FBFAF4"
INK = "#0A0B09"
LIME = "#C8FF14"

# ── Geometry (108 viewport) ─────────────────────────────────────────────────
LIME_WEDGE = "M108,0 V108 H0 Z"
SLAB = "M40,26 H68 L82,40 V68 L68,82 H40 L26,68 V40 Z"
SHEETS = [
    # x, y, w, h, rx, stroke opacity (back sheet, outline only)
    (45.0, 35.0, 25.0, 28.0, 1.4, 0.85),
    # front sheet: solid paper
    (39.0, 41.0, 25.0, 29.0, 1.4, 1.0),
]
SHEET_STROKE = 2.4
TAB = (57.0, 32.0, 10.0, 8.0)  # lime index tab protruding above the front sheet
TAB_RADIUS = 1.0
LINES = [
    (44.0, 48.0, 15.0, 2.4, 0.95),
    (44.0, 53.0, 10.0, 2.2, 0.7),
]
CENTER = (54.0, 54.0)
GLYPH_SCALE = 0.93
SAFE_RADIUS = 33.0


def f(v: float) -> str:
    s = f"{round(v, 2):g}"
    return "0" if s == "-0" else s


def rrect_path(x: float, y: float, w: float, h: float, r: float) -> str:
    r = min(r, w / 2, h / 2)
    return (
        f"M{f(x + r)},{f(y)} h{f(w - 2 * r)} "
        f"a{f(r)},{f(r)} 0 0 1 {f(r)},{f(r)} v{f(h - 2 * r)} "
        f"a{f(r)},{f(r)} 0 0 1 {f(-r)},{f(r)} h{f(-(w - 2 * r))} "
        f"a{f(r)},{f(r)} 0 0 1 {f(-r)},{f(-r)} v{f(-(h - 2 * r))} "
        f"a{f(r)},{f(r)} 0 0 1 {f(r)},{f(-r)} z"
    )


def rect_path(x: float, y: float, w: float, h: float) -> str:
    return f"M{f(x)},{f(y)} H{f(x + w)} V{f(y + h)} H{f(x)} Z"


def mark_svg(scale: float = GLYPH_SCALE, include_lines: bool = True) -> str:
    """Foreground mark in 108-space, scaled about the centre (SVG fragment)."""
    out: list[str] = [f'  <g transform="translate(54 54) scale({f(scale)}) translate(-54 -54)">']
    # Carbon-ink chamfered slab.
    out.append(f'    <path d="{SLAB}" fill="{INK}"/>')
    # Back sheet (outline).
    bx, by, bw, bh, brx, bop = SHEETS[0]
    out.append(
        f'    <path d="{rrect_path(bx, by, bw, bh, brx)}" fill="none" stroke="{PAPER_HI}" '
        f'stroke-opacity="{bop}" stroke-width="{f(SHEET_STROKE)}"/>'
    )
    # Lime index tab, tucked behind the front sheet's top edge.
    tx0, ty0, tw, th = TAB
    out.append(f'    <path d="{rrect_path(tx0, ty0, tw, th, TAB_RADIUS)}" fill="{LIME}" stroke="{INK}" stroke-width="1.2"/>')
    # Front sheet (solid paper).
    fx, fy, fw, fh, frx, _ = SHEETS[1]
    out.append(f'    <path d="{rrect_path(fx, fy, fw, fh, frx)}" fill="{PAPER_HI}"/>')
    for lx, ly, lw, lh, op in (LINES if include_lines else []):
        out.append(
            f'    <path d="{rect_path(lx, ly, lw, lh)}" fill="{INK}" fill-opacity="{op}"/>'
        )
    out.append('  </g>')
    return "\n".join(out)


def background_svg(wedge: bool = True) -> str:
    wedge_svg = f'\n  <path d="{LIME_WEDGE}" fill="{LIME}"/>' if wedge else ""
    return f'  <path d="M0,0 H108 V108 H0 Z" fill="{PAPER}"/>{wedge_svg}'


def svg_master(px: int = 512) -> str:
    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="{px}" height="{px}" viewBox="0 0 108 108" fill="none">
  <defs>
    <clipPath id="tile"><path d="{rrect_path(0, 0, 108, 108, 24)}"/></clipPath>
  </defs>
  <g clip-path="url(#tile)">
{background_svg(True)}
{mark_svg()}
  </g>
</svg>
'''


def svg_full_bleed(px: int = 512) -> str:
    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="{px}" height="{px}" viewBox="0 0 108 108" fill="none">
{background_svg(True)}
{mark_svg()}
</svg>
'''


def svg_web_inner(include_lines: bool = False) -> str:
    """32-space artwork: full 108 canvas scaled to the 32px rounded tile."""
    k = 32.0 / 108.0
    return f'''  <defs>
    <clipPath id="w-tile"><path d="{rrect_path(0, 0, 32, 32, 6)}"/></clipPath>
  </defs>
  <g clip-path="url(#w-tile)">
    <g transform="scale({k:.4f})">
{background_svg(True)}
{mark_svg(GLYPH_SCALE, include_lines)}
    </g>
  </g>'''


def svg_web(size: int = 32) -> str:
    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="{size}" height="{size}" viewBox="0 0 32 32" fill="none">
{svg_web_inner()}
</svg>
'''


# ── Raster QA helpers (pure stdlib) ─────────────────────────────────────────

def decode_png(data: bytes) -> tuple[int, int, bytearray]:
    assert data[:8] == b"\x89PNG\r\n\x1a\n", "not a PNG"
    pos, w, h, bpp, idat = 8, 0, 0, 4, bytearray()
    while pos < len(data):
        ln, ctype = struct.unpack(">I4s", data[pos:pos + 8])
        chunk = data[pos + 8:pos + 8 + ln]
        pos += 12 + ln
        if ctype == b"IHDR":
            w, h, depth, color, _c, _flt, interlace = struct.unpack(">IIBBBBB", chunk)
            assert depth == 8 and interlace == 0, "unsupported PNG"
            bpp = {0: 1, 2: 3, 4: 2, 6: 4}[color]
        elif ctype == b"IDAT":
            idat += chunk
        elif ctype == b"IEND":
            break
    raw = zlib.decompress(bytes(idat))
    stride = w * bpp
    out = bytearray(h * stride)
    prev = bytearray(stride)
    p = 0
    for yy in range(h):
        ft = raw[p]; p += 1
        row = bytearray(raw[p:p + stride]); p += stride
        if ft == 1:
            for i in range(bpp, stride):
                row[i] = (row[i] + row[i - bpp]) & 0xFF
        elif ft == 2:
            for i in range(stride):
                row[i] = (row[i] + prev[i]) & 0xFF
        elif ft == 3:
            for i in range(stride):
                a = row[i - bpp] if i >= bpp else 0
                row[i] = (row[i] + ((a + prev[i]) >> 1)) & 0xFF
        elif ft == 4:
            for i in range(stride):
                a = row[i - bpp] if i >= bpp else 0
                b = prev[i]; c = prev[i - bpp] if i >= bpp else 0
                pa, pb, pc = abs(b - c), abs(a - c), abs(a + b - 2 * c)
                pr = a if (pa <= pb and pa <= pc) else (b if pb <= pc else c)
                row[i] = (row[i] + pr) & 0xFF
        out[yy * stride:(yy + 1) * stride] = row
        prev = row
    return w, h, out


def png_alpha_min(png_path: Path) -> int:
    w, h, px = decode_png(png_path.read_bytes())
    bpp = len(px) // (w * h)
    if bpp != 4:
        return 255
    return min(px[i] for i in range(3, len(px), 4))


def png_foreground_radius(png_path: Path, bg=(240, 239, 232), tol: int = 18) -> float:
    w, h, px = decode_png(png_path.read_bytes())
    bpp = len(px) // (w * h)
    cx, cy = (w - 1) / 2, (h - 1) / 2
    scale = w / 108.0
    max_r = 0.0
    for yy in range(h):
        for xx in range(w):
            i = (yy * w + xx) * bpp
            r, g, b = px[i], px[i + 1], px[i + 2]
            if abs(r - bg[0]) <= tol and abs(g - bg[1]) <= tol and abs(b - bg[2]) <= tol:
                continue
            dist = ((xx - cx) ** 2 + (yy - cy) ** 2) ** 0.5 / scale
            if dist > max_r:
                max_r = dist
    return max_r


# ── Preview sheet ────────────────────────────────────────────────────────────

def preview_sheet() -> str:
    W, H = 1440, 860
    parts: list[str] = [f'''<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}" fill="none">
  <defs>
    <clipPath id="heroClip"><path d="{rrect_path(0, 0, 108, 108, 24)}"/></clipPath>
    <clipPath id="circleClip"><circle cx="118" cy="118" r="118"/></clipPath>
    <clipPath id="roundClip"><rect width="236" height="236" rx="44"/></clipPath>
  </defs>
  <rect width="{W}" height="{H}" fill="#E7E4D8"/>
  <text x="48" y="62" font-family="'Archivo', sans-serif" font-size="42" font-weight="900" letter-spacing="-1.5" fill="{INK}">DRIVEX — PAPER SIGNAL</text>
  <text x="48" y="92" font-family="'IBM Plex Mono', monospace" font-size="13" fill="rgba(10,11,9,.65)">GRAPHIC REALISM · WARM PAPER · CARBON-INK CHAMFERED SLAB · LIME INDEX TAB</text>
''']
    # Hero tile
    parts.append('<g transform="translate(64 126) scale(2.185)"><g clip-path="url(#heroClip)">'
                 f'{background_svg(True)}{mark_svg()}</g></g>')
    parts.append(f'<text x="64" y="392" font-family="monospace" font-size="12" fill="rgba(10,11,9,.62)">HERO TILE · 108 SAFE CIRCLE r=33</text>')
    parts.append(f'<g transform="translate(344 126)"><g clip-path="url(#circleClip)"><g transform="scale(2.185)">{background_svg(True)}{mark_svg()}</g></g></g>')
    parts.append(f'<text x="344" y="392" font-family="monospace" font-size="12" fill="rgba(10,11,9,.62)">CIRCLE MASK</text>')
    parts.append(f'<g transform="translate(624 126)"><g clip-path="url(#roundClip)"><g transform="scale(2.185)">{background_svg(True)}{mark_svg()}</g></g></g>')
    parts.append(f'<text x="624" y="392" font-family="monospace" font-size="12" fill="rgba(10,11,9,.62)">ROUNDED MASK</text>')
    # Ladder
    parts.append(f'<text x="928" y="150" font-family="monospace" font-size="12" fill="rgba(10,11,9,.62)">LADDER 96 / 72 / 54 / 40 / 32 / 24</text>')
    lx = 928
    for sz in (96, 72, 54, 40, 32, 24):
        k = sz / 108.0
        parts.append(f'<g transform="translate({lx} 168) scale({k:.5f})">{background_svg(True)}{mark_svg()}</g>')
        lx += sz + 12
    parts.append(f'<text x="928" y="314" font-family="monospace" font-size="12" fill="rgba(10,11,9,.62)">WEB MARK 64 / 40 / 24 / 16</text>')
    for (wx, ws) in ((928, 64), (1010, 40), (1070, 24), (1112, 16)):
        parts.append(f'<svg x="{wx}" y="334" width="{ws}" height="{ws}" viewBox="0 0 32 32">{svg_web_inner(False)}</svg>')
    # Monochrome
    mono = f'''    <path d="{SLAB}" fill="none" stroke="#FFFFFF" stroke-width="2.6"/>
    <path d="{rrect_path(*SHEETS[0][:4], SHEETS[0][4])}" fill="none" stroke="#FFFFFF" stroke-width="2.2"/>
    <path d="{rrect_path(*TAB[:3], TAB[3], TAB_RADIUS)}" fill="#FFFFFF"/>
    <path d="{rrect_path(*SHEETS[1][:4], SHEETS[1][4])}" fill="none" stroke="#FFFFFF" stroke-width="2.4"/>'''
    parts.append(f'<text x="64" y="470" font-family="monospace" font-size="12" fill="rgba(10,11,9,.62)">MONOCHROME (THEMED ICON LAYER)</text>')
    parts.append(f'<g transform="translate(64 492)"><rect width="200" height="150" rx="8" fill="#24263A"/><g transform="translate(46 21) scale(0.93)">{mono}</g></g>')
    parts.append(f'<g transform="translate(284 492)"><rect width="200" height="150" rx="8" fill="{PAPER_HI}"/><g transform="translate(46 21) scale(0.93)">{mono.replace("#FFFFFF", "#0A0B09")}</g></g>')
    # Status
    stat_white = (
        f'<path d="{rrect_path(6.8, 6.8, 8.4, 9.6, 0.9)}" fill="none" stroke="#FFFFFF" stroke-width="1.3" opacity="0.8"/>'
        f'<path d="{rrect_path(11.2, 6.0, 4.6, 3.6, 0.5)}" fill="#FFFFFF"/>'
        f'<path d="{rrect_path(9.4, 8.2, 9.0, 10.4, 0.9)}" fill="#FFFFFF"/>'
    )
    stat_dark = stat_white.replace("#FFFFFF", "#0A0B09")
    parts.append('<text x="560" y="470" font-family="monospace" font-size="12" fill="rgba(10,11,9,.62)">STATUS-BAR ICON 24dp</text>')
    parts.append(f'<g transform="translate(560 492)"><rect width="420" height="58" rx="10" fill="#0A0B09"/><g transform="translate(378 17)">{stat_white}</g><text x="18" y="36" font-family="monospace" font-size="14" fill="#C8FF14">9:41</text></g>')
    parts.append(f'<g transform="translate(560 560)"><rect width="420" height="58" rx="10" fill="{PAPER_HI}"/><g transform="translate(378 17)">{stat_dark}</g><text x="18" y="36" font-family="monospace" font-size="14" fill="#0A0B09">9:41</text></g>')
    # Swatches
    parts.append('<text x="64" y="700" font-family="monospace" font-size="12" fill="rgba(10,11,9,.62)">PALETTE</text>')
    sx = 64
    for label, col in [("PAPER #F0EFE8", PAPER), ("PAPER HI #FBFAF4", PAPER_HI), ("INK #0A0B09", INK), ("LIME #C8FF14", LIME)]:
        parts.append(f'<rect x="{sx}" y="720" width="120" height="64" rx="4" fill="{col}" stroke="{INK}" stroke-opacity=".35"/>')
        parts.append(f'<text x="{sx}" y="806" font-family="monospace" font-size="11" fill="{INK}">{label}</text>')
        sx += 150
    parts.append(f'<text x="64" y="846" font-family="monospace" font-size="11" fill="rgba(10,11,9,.62)">ONE GEOMETRY SOURCE: docs/icon-concepts/generate.py → WEB FAVICON/PWA, ANDROID ADAPTIVE + STATUS, COMPOSE LogoMark.</text>')
    parts.append('</svg>')
    return "\n".join(parts)


# ── Android resource writers ────────────────────────────────────────────────

def android_vectors() -> dict[str, str]:
    bg = f'''<?xml version="1.0" encoding="utf-8"?>
<!-- DriveX adaptive-icon background: warm paper + acid-lime ink wedge (Paper Signal).
     Colors come from the tokens in packages/ui/src/tokens.css. -->
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="108"
    android:viewportHeight="108">
    <path android:pathData="M0,0h108v108h-108z" android:fillColor="#FF{PAPER[1:]}"/>
    <path android:pathData="{LIME_WEDGE}" android:fillColor="#FF{LIME[1:]}"/>
</vector>
'''
    bx, by, bw, bh, brx, bop = SHEETS[0]
    tx0, ty0, tw, th = TAB
    fx, fy, fw, fh, frx, _ = SHEETS[1]
    fg_paths = [
        f'        <path android:pathData="{SLAB}" android:fillColor="#FF{INK[1:]}"/>',
        f'        <path android:pathData="{rrect_path(bx, by, bw, bh, brx)}" android:fillColor="#00000000" '
        f'android:strokeColor="#{int(bop * 255):02X}{PAPER_HI[1:]}" android:strokeWidth="{f(SHEET_STROKE)}"/>',
        f'        <path android:pathData="{rrect_path(tx0, ty0, tw, th, TAB_RADIUS)}" android:fillColor="#FF{LIME[1:]}" android:strokeColor="#FF{INK[1:]}" android:strokeWidth="1.2"/>',
        f'        <path android:pathData="{rrect_path(fx, fy, fw, fh, frx)}" android:fillColor="#FF{PAPER_HI[1:]}"/>',
    ]
    for lx, ly, lw, lh, op in LINES:
        fg_paths.append(
            f'        <path android:pathData="{rect_path(lx, ly, lw, lh)}" '
            f'android:fillColor="#{int(op * 255):02X}{INK[1:]}"/>'
        )
    fg = f'''<?xml version="1.0" encoding="utf-8"?>
<!-- DriveX adaptive-icon foreground: carbon-ink chamfered slab with paper sheets
     and lime index tab. Scaled x0.93 about the centre; inside safe circle r=33. -->
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="108"
    android:viewportHeight="108">
    <group android:pivotX="54" android:pivotY="54" android:scaleX="{f(GLYPH_SCALE)}" android:scaleY="{f(GLYPH_SCALE)}">
{chr(10).join(fg_paths)}
    </group>
</vector>
'''
    mono = f'''<?xml version="1.0" encoding="utf-8"?>
<!-- DriveX monochrome layer: slab + sheet stack outline + filled tab (single alpha mask). -->
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="108"
    android:viewportHeight="108">
    <group android:pivotX="54" android:pivotY="54" android:scaleX="{f(GLYPH_SCALE)}" android:scaleY="{f(GLYPH_SCALE)}">
        <path android:pathData="{SLAB}" android:fillColor="#00000000" android:strokeColor="#FFFFFFFF" android:strokeWidth="2.6"/>
        <path android:pathData="{rrect_path(bx, by, bw, bh, brx)}" android:fillColor="#00000000" android:strokeColor="#FFFFFFFF" android:strokeWidth="2.2"/>
        <path android:pathData="{rrect_path(tx0, ty0, tw, th, TAB_RADIUS)}" android:fillColor="#FFFFFFFF"/>
        <path android:pathData="{rrect_path(fx, fy, fw, fh, frx)}" android:fillColor="#00000000" android:strokeColor="#FFFFFFFF" android:strokeWidth="2.4"/>
    </group>
</vector>
'''
    status = f'''<?xml version="1.0" encoding="utf-8"?>
<!-- DriveX status-bar / notification small icon: 24dp monochrome alpha mask. -->
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="24dp"
    android:height="24dp"
    android:viewportWidth="24"
    android:viewportHeight="24">
    <path android:strokeColor="#FFFFFFFF" android:strokeWidth="1.3" android:fillColor="#00000000"
        android:pathData="{rrect_path(6.8, 6.8, 8.4, 9.6, 0.9)}"/>
    <path android:fillColor="#FFFFFFFF" android:pathData="{rrect_path(11.2, 6.0, 4.6, 3.6, 0.5)}"/>
    <path android:fillColor="#FFFFFFFF" android:pathData="{rrect_path(9.4, 8.2, 9.0, 10.4, 0.9)}"/>
</vector>
'''
    return {
        "ic_launcher_background.xml": bg,
        "ic_launcher_foreground.xml": fg,
        "ic_launcher_monochrome.xml": mono,
        "ic_stat_drivex.xml": status,
    }


def main() -> None:
    SHEET_DIR.mkdir(parents=True, exist_ok=True)
    WEB_PUBLIC.mkdir(parents=True, exist_ok=True)
    (WEB_PUBLIC / "icons").mkdir(parents=True, exist_ok=True)
    ASSETS.mkdir(parents=True, exist_ok=True)

    (HERE / "paper-signal-logo-master.svg").write_text(svg_master(512))
    (ASSETS / "icon.svg").write_text(svg_master(64))
    (SHEET_DIR / "drivex-paper-signal-sheet.svg").write_text(preview_sheet())
    (WEB_PUBLIC / "favicon.svg").write_text(svg_web(32))
    web_png = svg_full_bleed(512)

    drawable = ANDROID_RES / "drawable"
    drawable.mkdir(parents=True, exist_ok=True)
    for name, xml in android_vectors().items():
        (drawable / name).write_text(xml)
    (ANDROID_RES / "values" / "colors.xml").write_text(f'''<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="drivex_window">#FF{PAPER[1:]}</color>
    <color name="ic_launcher_background">#FF{PAPER[1:]}</color>
</resources>
''')

    if shutil.which("rsvg-convert"):
        tmp_svg = HERE / "_tmp_full.svg"
        tmp_svg.write_text(web_png)
        for out, size in [
            (WEB_PUBLIC / "icons" / "icon-192.png", 192),
            (WEB_PUBLIC / "icons" / "icon-512.png", 512),
            (WEB_PUBLIC / "icons" / "maskable-512.png", 512),
            (WEB_PUBLIC / "icons" / "apple-touch-icon.png", 180),
            (WEB_PUBLIC / "favicon-16x16.png", 16),
            (WEB_PUBLIC / "favicon-32x32.png", 32),
        ]:
            subprocess.run(["rsvg-convert", "-w", str(size), "-h", str(size), str(tmp_svg), "-o", str(out)], check=True)
        tmp_svg.unlink()
        subprocess.run(["rsvg-convert", "-w", "1440", "-h", "860",
                        str(SHEET_DIR / "drivex-paper-signal-sheet.svg"),
                        "-o", str(SHEET_DIR / "drivex-paper-signal-sheet.png")], check=True)
        subprocess.run(["rsvg-convert", "-w", "512", "-h", "512",
                        str(HERE / "paper-signal-logo-master.svg"),
                        "-o", str(HERE / "drivex-icon-512.png")], check=True)
        qa_svg = HERE / "_qa.svg"
        qa_svg.write_text(f'''<svg xmlns="http://www.w3.org/2000/svg" width="648" height="648" viewBox="0 0 108 108">
{background_svg(False)}
{mark_svg()}
</svg>''')
        qa_png = HERE / "_qa.png"
        subprocess.run(["rsvg-convert", "-w", "648", "-h", "648", str(qa_svg), "-o", str(qa_png)], check=True)
        radius = png_foreground_radius(qa_png)
        qa_svg.unlink(); qa_png.unlink()
        if radius > SAFE_RADIUS:
            raise SystemExit(f"mark escapes adaptive safe circle: {radius:.2f} > {SAFE_RADIUS}")
        for png in [WEB_PUBLIC / "icons" / "icon-192.png", WEB_PUBLIC / "icons" / "icon-512.png",
                    WEB_PUBLIC / "icons" / "apple-touch-icon.png", WEB_PUBLIC / "icons" / "maskable-512.png"]:
            assert png_alpha_min(png) == 255, f"{png.name} must be opaque"
        print(f"DriveX Paper Signal logo generated. Mark max radius {radius:.2f} <= safe circle {SAFE_RADIUS}")
    else:
        print("DriveX Paper Signal logo vectors generated (rsvg-convert missing — skipped PNGs)")


if __name__ == "__main__":
    main()
