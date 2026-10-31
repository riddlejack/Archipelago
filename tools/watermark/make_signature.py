"""Freeze the signature bitmap the mark draws (TW x TH chips, 60x20) into pipeline/config/watermark-signature.json.

    python tools/watermark/make_signature.py                 # his typed name in a script face
    python tools/watermark/make_signature.py scan.png        # his real signature, dark ink on light paper

The bitmap is part of the mark's definition: photographs marked with one bitmap are read with that
bitmap, so changing it after publishing means a new VERSION in pipeline/watermark.py.
"""

import hashlib
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageOps

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from pipeline import watermark as wm  # noqa: E402

FONT = "/System/Library/Fonts/Supplemental/SnellRoundhand.ttc"


def typed(text=wm.NAME, scale=8):
    """His typed name in a script face, fitted to the tile (the stand-in until his signature came)."""
    lines = text.split(" ", 1) if wm.TW <= 2 * wm.TH else [text]
    f = ImageFont.truetype(FONT, 400, index=2)  # Black
    stroke = 10
    layers = []
    for ln in lines:
        l, t, r, b = f.getbbox(ln, stroke_width=stroke)
        im = Image.new("L", (r - l + 4, b - t + 4), 0)
        ImageDraw.Draw(im).text((2 - l, 2 - t), ln, fill=255, font=f, stroke_width=stroke, stroke_fill=255)
        layers.append(im)
    gap = 20
    w = max(i.width for i in layers) + layers[-1].width // 6
    h = sum(i.height for i in layers) + gap
    big = Image.new("L", (w, h), 0)
    big.paste(layers[0], (0, 0))
    if len(layers) > 1:
        big.paste(layers[1], (w - layers[1].width, layers[0].height + gap - 60))
    big = big.crop(big.getbbox())
    W, H = wm.TW * scale, wm.TH * scale
    r = min(W * 0.92 / big.width, H * 0.92 / big.height)
    big = big.resize((round(big.width * r), round(big.height * r)), Image.Resampling.LANCZOS)
    out = Image.new("L", (W, H), 0)
    out.paste(big, ((W - big.width) // 2, (H - big.height) // 2))
    return out


def scanned(path, scale=8, stroke_px=1.0):
    """A scan or photo of his signature, dark ink on light paper (transparency counts as paper).
    Thin pen strokes are thickened to about stroke_px tile cells so they survive the tile grid."""
    src = ImageOps.exif_transpose(Image.open(path))
    if src.mode in ("RGBA", "LA", "P"):
        src = src.convert("RGBA")
        paper = Image.new("RGBA", src.size, (255, 255, 255, 255))
        src = Image.alpha_composite(paper, src)
    im = ImageOps.invert(src.convert("L"))  # ink bright
    a = np.asarray(im, np.float32)
    a = np.clip((a - np.percentile(a, 60)) / max(np.percentile(a, 99.5) - np.percentile(a, 60), 1), 0, 1)
    im = Image.fromarray((a * 255).astype(np.uint8))
    im = im.crop(im.getbbox())
    W, H = wm.TW * scale, wm.TH * scale
    r = min(W * 0.96 / im.width, H * 0.9 / im.height)
    im = im.resize((max(1, round(im.width * r)), max(1, round(im.height * r))), Image.Resampling.LANCZOS)
    k = max(3, int(round(stroke_px * scale * 0.5)) * 2 + 1)
    im = im.point(lambda v: 255 if v > 60 else 0).filter(ImageFilter.MaxFilter(k))
    out = Image.new("L", (W, H), 0)
    out.paste(im, ((W - im.width) // 2, (H - im.height) // 2))
    return out


def to_bits(big):
    small = np.asarray(big.resize((wm.TW, wm.TH), Image.Resampling.BOX), np.float32) / 255
    bits = (small > 0.3).astype(np.uint8)
    return bits


def main():
    big = scanned(sys.argv[1]) if len(sys.argv) > 1 else typed()
    bits = to_bits(big)
    hexbits = np.packbits(bits.ravel()).tobytes().hex()
    doc = {
        "_note": "The bitmap the watermark's public layer draws (TW x TH chips). Made by tools/watermark/make_signature.py; "
                 "changing it after photographs are published needs a new watermark VERSION.",
        "version": wm.VERSION,
        "source": Path(sys.argv[1]).name if len(sys.argv) > 1 else f"typed: {wm.NAME} (Snell Roundhand Black, two lines)",
        "width": wm.TW,
        "height": wm.TH,
        "ink_fraction": round(float(bits.mean()), 3),
        "bits": hexbits,
        "sha256": hashlib.sha256(bytes.fromhex(hexbits)).hexdigest(),
    }
    wm.SIGNATURE_FILE.write_text(json.dumps(doc, indent=1) + "\n")
    for row in bits:
        print("".join("#" if b else "." for b in row))
    print(f"ink {bits.mean():.2f} -> {wm.SIGNATURE_FILE}")


if __name__ == "__main__":
    main()
