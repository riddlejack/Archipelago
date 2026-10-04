"""The colours along the bottom edge of each cover photograph, for the ground under a wide cover on the photography homepage.

    PIPELINE_MODULE=pipeline.home_cover_edges pipeline/run.sh [--out PATH]

For every photograph of the content set that has a 3200 px rendition (the rule for a cover: homepage.md), from its
480 px WebP rendition: a strip along the bottom edge, STRIP of the height, averaged down it in linear light, blurred
heavily across (a Gaussian of a twelfth of the width) and read at STOPS evenly spaced positions from the left. Each
stop is written as OKLCH. The page maps them to its dark ground through the room's own ambient maths
(photography/_home/_stage-covers.ts), so the mapping can be tuned without re-reading pixels.

After pipeline/edge_colours.py, which reads the left and right edges the same way for the Australia room. It reads
content.json and the renditions and writes one file, site/src/pages/photography/_home/_cover-edges.json (committed;
derived from the photographs' pixels, not a measurement); it does not touch content.json, so it needs no pipeline lock.
"""

import argparse
import json
import math
import sys
from pathlib import Path

from PIL import Image

from . import paths
from .edge_colours import _lin, _oklch

STOPS = 12
STRIP = 0.08  # the bottom twelfth or so of the height: the colours the photograph ends on
COVER_WIDTH = 3200
DEFAULT_OUT = paths.REPO_ROOT / "site" / "src" / "pages" / "photography" / "_home" / "_cover-edges.json"


def bottom(img: Image.Image):
    w, h = img.size
    sh = max(2, round(h * STRIP))
    raw = img.crop((0, h - sh, w, h)).convert("RGB").tobytes()
    lut = [_lin(v) for v in range(256)]
    cols = []
    for x in range(w):
        col = raw[x * 3::w * 3], raw[x * 3 + 1::w * 3], raw[x * 3 + 2::w * 3]
        cols.append([sum(lut[v] for v in ch) / sh for ch in col])
    sigma = w / 12
    out = []
    for i in range(STOPS):
        xc = (i + 0.5) / STOPS * w
        acc = [0.0, 0.0, 0.0]
        wsum = 0.0
        for x in range(w):
            wt = math.exp(-0.5 * ((x + 0.5 - xc) / sigma) ** 2)
            wsum += wt
            for k in range(3):
                acc[k] += wt * cols[x][k]
        out.append(_oklch(*(a / wsum for a in acc)))
    return out


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--out", default=str(DEFAULT_OUT))
    a = ap.parse_args(argv)
    content = json.loads(paths.DEFAULT_CONTENT_OUT.read_text(encoding="utf-8"))
    photos = {}
    for p in content["photos"]:
        sizes = sorted(p["renditions"]["sizes"], key=lambda s: s["w"])
        if sizes[-1]["w"] < COVER_WIDTH:
            continue
        f = paths.DEFAULT_RENDITIONS_DIR / sizes[0]["webp"].removeprefix("/photos/")
        photos[p["id"]] = {"bottom": bottom(Image.open(f))}
    doc = {"$comment": "Written by pipeline/home_cover_edges.py from the 480 px renditions; do not edit by hand.",
           "stops": STOPS, "strip": STRIP, "blur": "Gaussian, sigma one twelfth of the width, in linear light",
           "units": "OKLCH [L, C, h], stops evenly spaced from the left", "photos": photos}
    out = Path(a.out)
    out.write_text(json.dumps(doc, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"cover edges: {len(photos)} photographs -> {out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
