"""The colours along the edges of each cover photograph, for the grounds of the photography homepage's first screen.

    PIPELINE_MODULE=pipeline.home_cover_edges pipeline/run.sh [--out PATH]

For every photograph of the content set that has a 3200 px rendition (the rule for a cover: homepage.md), from its
480 px WebP rendition, two readings, each written as OKLCH:

- `bottom`: a strip along the bottom edge, STRIP of the height, averaged down it in linear light, blurred heavily
  across (a Gaussian of a twelfth of the width) and read at STOPS evenly spaced positions from the left. The ground
  under a cover wider than its slot.
- `left`: the left LEFT_COLS * LEFT_COL of the width as LEFT_COLS columns, each LEFT_COL of the width. Every column
  is averaged across in linear light, blurred heavily down its height (a Gaussian of a twelfth of the height) and
  read at LEFT_STOPS evenly spaced heights from the top. The living ground behind the first screen: the colours of
  the photograph's left side at the height they occur. Columns, not one strip, because a cover that fills its slot
  is cropped, and where its visible left edge falls is the page's choice (COVER_FIT in _stage-covers.ts): the page
  averages the columns its own band covers. A band several columns wide and the blur keep one bright sliver at the
  edge (surf, a patch of sky) from making a stop jump.

The page maps both to its dark ground (photography/_home/_stage-covers.ts), so the mapping can be tuned without
re-reading pixels.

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
LEFT_COLS = 8
LEFT_COL = 0.05  # each column a twentieth of the width; eight of them reach past the widest crop's band
LEFT_STOPS = 16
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


def left(img: Image.Image):
    w, h = img.size
    raw = img.convert("RGB").tobytes()
    lut = [_lin(v) for v in range(256)]
    sigma = h / 12
    out = []
    for c in range(LEFT_COLS):
        x0 = round(c * LEFT_COL * w)
        x1 = max(x0 + 1, round((c + 1) * LEFT_COL * w))
        rows = []
        for y in range(h):
            row = raw[(y * w + x0) * 3:(y * w + x1) * 3]
            rows.append([sum(lut[v] for v in row[k::3]) / (x1 - x0) for k in range(3)])
        stops = []
        for i in range(LEFT_STOPS):
            yc = (i + 0.5) / LEFT_STOPS * h
            acc = [0.0, 0.0, 0.0]
            wsum = 0.0
            for y in range(h):
                wt = math.exp(-0.5 * ((y + 0.5 - yc) / sigma) ** 2)
                wsum += wt
                for k in range(3):
                    acc[k] += wt * rows[y][k]
            stops.append(_oklch(*(a / wsum for a in acc)))
        out.append(stops)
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
        img = Image.open(f)
        photos[p["id"]] = {"bottom": bottom(img), "left": left(img)}
    doc = {"$comment": "Written by pipeline/home_cover_edges.py from the 480 px renditions; do not edit by hand.",
           "stops": STOPS, "strip": STRIP, "blur": "Gaussian, sigma one twelfth of the width, in linear light",
           "units": "OKLCH [L, C, h], stops evenly spaced from the left",
           "left": {"cols": LEFT_COLS, "col": LEFT_COL, "stops": LEFT_STOPS,
                    "blur": "Gaussian, sigma one twelfth of the height, in linear light",
                    "units": "OKLCH [L, C, h]; columns from the left edge, each `col` of the width; stops evenly spaced from the top"},
           "photos": photos}
    out = Path(a.out)
    out.write_text(json.dumps(doc, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"cover edges: {len(photos)} photographs -> {out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
