"""Dominant colours per photograph.

T0 baseline: Pillow median-cut quantisation to five colours on a copy whose long
side is 200 px, weights by pixel share. T2 replaces the clustering with k-means
in OKLab and keeps the interface: extract_palette(sRGB PIL image) -> list of
{hex, oklch, weight} sorted by weight, weights summing to 1, 3 to 6 entries.
"""

import math

from PIL import Image

K = 5
SAMPLE_LONG_SIDE = 200


class PaletteError(Exception):
    pass


def _lin(c):
    c = c / 255.0
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def srgb_to_oklch(r, g, b):
    rl, gl, bl = _lin(r), _lin(g), _lin(b)
    l = 0.4122214708 * rl + 0.5363325363 * gl + 0.0514459929 * bl
    m = 0.2119034982 * rl + 0.6806995451 * gl + 0.1073969566 * bl
    s = 0.0883024619 * rl + 0.2817188376 * gl + 0.6299787005 * bl
    l_, m_, s_ = (math.copysign(abs(v) ** (1 / 3), v) for v in (l, m, s))
    L = 0.2104542553 * l_ + 0.7936177850 * m_ - 0.0040720468 * s_
    a = 1.9779984951 * l_ - 2.4285922050 * m_ + 0.4505937099 * s_
    bb = 0.0259040371 * l_ + 0.7827717662 * m_ - 0.8086757660 * s_
    C = math.hypot(a, bb)
    h = math.degrees(math.atan2(bb, a)) % 360 if C > 1e-6 else 0.0
    return [round(L, 4), round(C, 4), round(h, 2)]


def extract_palette(img: Image.Image) -> list:
    small = img.convert("RGB")
    small.thumbnail((SAMPLE_LONG_SIDE, SAMPLE_LONG_SIDE), Image.Resampling.LANCZOS)
    q = small.quantize(colors=K, method=Image.Quantize.MEDIANCUT)
    pal = q.getpalette()
    counts = q.getcolors(maxcolors=256) or []
    merged = {}
    for count, idx in counts:
        rgb = tuple(pal[idx * 3 : idx * 3 + 3])
        merged[rgb] = merged.get(rgb, 0) + count
    if len(merged) < 3:
        raise PaletteError(f"only {len(merged)} distinct colour(s); the schema needs at least 3 swatches")
    items = sorted(merged.items(), key=lambda kv: (-kv[1], kv[0]))[:6]
    kept_total = sum(c for _, c in items)
    swatches = []
    for rgb, count in items:
        swatches.append(
            {
                "hex": "#{:02x}{:02x}{:02x}".format(*rgb),
                "oklch": srgb_to_oklch(*rgb),
                "weight": round(count / kept_total, 4),
            }
        )
    # Rounding can leave the sum a hair off 1; put the remainder on the heaviest swatch.
    drift = round(1 - sum(s["weight"] for s in swatches), 4)
    swatches[0]["weight"] = round(swatches[0]["weight"] + drift, 4)
    return swatches
