#!/usr/bin/env python3
"""
Icon generator for Antigravity CLI Studio (v2 Set 2 — Official White Four-Color Gemini Spark + >).
Generates:
  - assets/icon-1024.png (1024x1024 RGBA with transparent corners & Apple HIG 824px squircle + soft shadow)
  - assets/AppIcon.icns (via sips + iconutil)
  - assets/trayTemplate.png (18x18 pure-black monochrome template on transparent)
  - assets/trayTemplate@2x.png (36x36 pure-black monochrome template on transparent)
"""

import os
import shutil
import subprocess
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.path.join(ROOT, "assets")
SOURCE_ICON = os.path.join(ASSETS, "icon-source.png")
os.makedirs(ASSETS, exist_ok=True)


def make_squircle_mask(size: int, radius: int, scale: int = 4) -> Image.Image:
    big = Image.new("L", (size * scale, size * scale), 0)
    draw = ImageDraw.Draw(big)
    draw.rounded_rectangle(
        [0, 0, size * scale - 1, size * scale - 1],
        radius=radius * scale,
        fill=255,
    )
    return big.resize((size, size), Image.Resampling.LANCZOS)


def build_app_icon() -> str:
    if not os.path.exists(SOURCE_ICON):
        raise FileNotFoundError(f"Missing master icon artwork: {SOURCE_ICON}")

    src = Image.open(SOURCE_ICON).convert("RGBA")
    # Tightly crop inside the measured white squircle bounds (298, 294, 1750, 1746)
    cropped = src.crop((298, 294, 1750, 1746))

    canvas_size = 1024
    inner_size = 824
    radius = 185  # ~22.45% Apple HIG macOS icon corner radius
    offset = (canvas_size - inner_size) // 2

    resized = cropped.resize((inner_size, inner_size), Image.Resampling.LANCZOS)
    mask = make_squircle_mask(inner_size, radius, scale=4)
    resized.putalpha(mask)

    # Subtle natural macOS Dock drop shadow on transparent canvas
    canvas = Image.new("RGBA", (canvas_size, canvas_size), (0, 0, 0, 0))
    shadow_alpha = mask.point(lambda a: int(a * 0.20))
    shadow_layer = Image.new("RGBA", (canvas_size, canvas_size), (0, 0, 0, 0))
    shadow_block = Image.new("RGBA", (inner_size, inner_size), (12, 16, 24, 255))
    shadow_block.putalpha(shadow_alpha)
    shadow_layer.paste(shadow_block, (offset, offset + 12))
    shadow_layer = shadow_layer.filter(ImageFilter.GaussianBlur(radius=16))
    canvas.alpha_composite(shadow_layer)

    # Composite white squircle + razor-thin subtle edge rim
    canvas.paste(resized, (offset, offset), resized)

    rim_big = Image.new("RGBA", (canvas_size * 2, canvas_size * 2), (0, 0, 0, 0))
    rim_draw = ImageDraw.Draw(rim_big)
    rim_draw.rounded_rectangle(
        [
            offset * 2,
            offset * 2,
            (offset + inner_size) * 2 - 1,
            (offset + inner_size) * 2 - 1,
        ],
        radius=radius * 2,
        outline=(0, 0, 0, 22),
        width=2,
    )
    rim = rim_big.resize((canvas_size, canvas_size), Image.Resampling.LANCZOS)
    canvas.alpha_composite(rim)

    out_1024 = os.path.join(ASSETS, "icon-1024.png")
    canvas.save(out_1024, format="PNG")
    return out_1024


def render_tray_icon(out_path: str, size: int) -> None:
    """
    4x supersampled crisp pure-black macOS menu bar template icon matching v2 Set 2:
    4-point concave Gemini star + small crisp '>' chevron in lower-right.
    """
    scale = 4
    s = size * scale
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    # 4-point concave Gemini star centered slightly upper-left to leave room for '>'
    cx = s * 0.45
    cy = s * 0.47
    arm = s * 0.36
    # Quadratic Bezier approximation sampled cleanly as a dense polygon
    # Arms: top (cx, cy-arm), right (cx+arm, cy), bottom (cx, cy+arm), left (cx-arm, cy)
    # Control point pulls inward to (cx +- arm*0.14, cy +- arm*0.14)
    k = 0.14
    ctrl_off = arm * k
    pts = []
    segments = [
        ((cx, cy - arm), (cx + ctrl_off, cy - ctrl_off), (cx + arm, cy)),
        ((cx + arm, cy), (cx + ctrl_off, cy + ctrl_off), (cx, cy + arm)),
        ((cx, cy + arm), (cx - ctrl_off, cy + ctrl_off), (cx - arm, cy)),
        ((cx - arm, cy), (cx - ctrl_off, cy - ctrl_off), (cx, cy - arm)),
    ]
    steps = 24
    for p0, p1, p2 in segments:
        for i in range(steps):
            t = i / steps
            mt = 1.0 - t
            x = mt * mt * p0[0] + 2 * mt * t * p1[0] + t * t * p2[0]
            y = mt * mt * p0[1] + 2 * mt * t * p1[1] + t * t * p2[1]
            pts.append((x, y))

    draw.polygon(pts, fill=(0, 0, 0, 245))

    # Crisp '>' chevron in lower-right
    gx = s * 0.72
    gy = s * 0.78
    gw = s * 0.12
    gh = s * 0.12
    stroke = max(4, round(s * 0.082))
    draw.line(
        [(gx - gw * 0.4, gy - gh), (gx + gw * 0.6, gy), (gx - gw * 0.4, gy + gh)],
        fill=(0, 0, 0, 245),
        width=stroke,
        joint="curve",
    )
    # Round line caps manually
    r_cap = stroke / 2.0
    for px, py in [(gx - gw * 0.4, gy - gh), (gx + gw * 0.6, gy), (gx - gw * 0.4, gy + gh)]:
        draw.ellipse([px - r_cap, py - r_cap, px + r_cap, py + r_cap], fill=(0, 0, 0, 245))

    final = img.resize((size, size), Image.Resampling.LANCZOS)
    final.save(out_path, format="PNG")


def main() -> None:
    icon_1024 = build_app_icon()

    render_tray_icon(os.path.join(ASSETS, "trayTemplate.png"), 18)
    render_tray_icon(os.path.join(ASSETS, "trayTemplate@2x.png"), 36)

    iconset_dir = os.path.join(ASSETS, "AppIcon.iconset")
    if os.path.exists(iconset_dir):
        shutil.rmtree(iconset_dir)
    os.makedirs(iconset_dir, exist_ok=True)

    sizes = [
        ("icon_16x16.png", 16),
        ("icon_16x16@2x.png", 32),
        ("icon_32x32.png", 32),
        ("icon_32x32@2x.png", 64),
        ("icon_128x128.png", 128),
        ("icon_128x128@2x.png", 256),
        ("icon_256x256.png", 256),
        ("icon_256x256@2x.png", 512),
        ("icon_512x512.png", 512),
        ("icon_512x512@2x.png", 1024),
    ]
    for filename, px in sizes:
        subprocess.run(
            ["sips", "-z", str(px), str(px), icon_1024, "--out", os.path.join(iconset_dir, filename)],
            check=True,
            stdout=subprocess.DEVNULL,
        )

    icns_path = os.path.join(ASSETS, "AppIcon.icns")
    subprocess.run(["iconutil", "-c", "icns", iconset_dir, "-o", icns_path], check=True)
    shutil.rmtree(iconset_dir)
    print(f"Generated icons in {ASSETS}")


if __name__ == "__main__":
    main()
