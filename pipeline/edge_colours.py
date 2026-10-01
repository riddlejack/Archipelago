"""The colours down each photograph's edges, for a room's living ground (the Australia room, October 1, 2026).

CLI: `PIPELINE_MODULE=pipeline.edge_colours pipeline/run.sh [--trip australia]`.

For every photograph of the trip, from its 480 px WebP rendition: a strip at the left edge (and one at the right),
STRIP of the width, averaged across, then blurred heavily down its height (a Gaussian of a twelfth of the height,
in linear light) and read at STOPS evenly spaced heights. Each stop is written as OKLCH. The page maps them to
pale tints of its own ground (the mapping lives in the page, so it can be tuned without re-reading pixels).
Output: site/src/atmosphere/records/generated/<trip>/edges.json (committed; derived from the photographs' pixels,
not a measurement).
"""

import argparse
import json
import math
import sys
from pathlib import Path

from PIL import Image

from . import paths

STOPS = 12
STRIP = 0.2  # a fifth of the width: the colours near that side, not just its last column


def _lin(c):
    c /= 255
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def _oklch(r, g, b):
    l_ = 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b
    m_ = 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b
    s_ = 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b
    l, m, s = (x ** (1 / 3) for x in (l_, m_, s_))
    L = 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s
    a = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s
    bb = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s
    C = math.hypot(a, bb)
    h = (math.degrees(math.atan2(bb, a)) + 360) % 360
    return [round(L, 4), round(C, 4), round(h, 1)]


def edge(img: Image.Image, side: str):
    w, h = img.size
    sw = max(2, round(w * STRIP))
    box = (0, 0, sw, h) if side == "left" else (w - sw, 0, w, h)
    px = img.crop(box).convert("RGB")
    raw = px.tobytes()
    lut = [_lin(v) for v in range(256)]
    rows = []
    for y in range(h):
        row = raw[y * sw * 3:(y + 1) * sw * 3]
        rows.append([sum(lut[v] for v in row[k::3]) / sw for k in range(3)])
    sigma = h / 12
    out = []
    for i in range(STOPS):
        yc = (i + 0.5) / STOPS * h
        acc = [0.0, 0.0, 0.0]
        wsum = 0.0
        for y in range(h):
            wt = math.exp(-0.5 * ((y + 0.5 - yc) / sigma) ** 2)
            wsum += wt
            for k in range(3):
                acc[k] += wt * rows[y][k]
        out.append(_oklch(*(a / wsum for a in acc)))
    return out


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--trip", default="australia")
    a = ap.parse_args(argv)
    content = json.loads((paths.REPO_ROOT / "content" / "photography" / "content.json").read_text(encoding="utf-8"))
    photos = {}
    for p in content["photos"]:
        if p["trip"] != a.trip:
            continue
        small = sorted(p["renditions"]["sizes"], key=lambda s: s["w"])[0]
        f = paths.DEFAULT_RENDITIONS_DIR / small["webp"].removeprefix("/photos/")
        img = Image.open(f)
        photos[p["id"]] = {"left": edge(img, "left"), "right": edge(img, "right")}
    out = paths.REPO_ROOT / "site" / "src" / "atmosphere" / "records" / "generated" / a.trip / "edges.json"
    doc = {"$comment": "Written by pipeline/edge_colours.py from the 480 px renditions; do not edit by hand.",
           "stops": STOPS, "strip": STRIP, "blur": "Gaussian, sigma one twelfth of the height, in linear light",
           "units": "OKLCH [L, C, h], stops evenly spaced from the top", "photos": photos}
    out.write_text(json.dumps(doc, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"edge colours: {len(photos)} photographs -> {out.relative_to(paths.REPO_ROOT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
