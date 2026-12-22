"""The colours down every Wyoming photograph, for the room's living ground (_ground-field.ts).

Run from the repo root:  PYTHONPATH=. pipeline/.venv/bin/python site/src/pages/photography/wyoming/_edges.py
Reads each photograph's 480 px rendition with pipeline/edge_colours.py's own edge() and writes _edges.json beside
this file. Unlike the Australia and Sand to sea rooms (a fifth of the width at the left side), the strip here is the
whole width: in this room the ground shows beside and between photographs set two to four to a row, so a row's
colour at each height is the mean of all its frames there. Twelve OKLCH stops down the height, blurred heavily.
Derived from the photographs' pixels, not a measurement; regenerate when an edit or a new export lands.
"""
import json
import re

from PIL import Image

from pipeline import edge_colours, paths

edge_colours.STRIP = 1.0  # the whole width (edge() reads the module's STRIP when called)

here = paths.REPO_ROOT / "site" / "src" / "pages" / "photography" / "wyoming"
room = (here / "_room.ts").read_text(encoding="utf-8")
block = room[room.index("export const PHOTO = {"):]
block = block[: block.index("} as const;")]
ids = set(re.findall(r"'(wyoming-\d{8}-\d{3})'", block))
content = json.loads((paths.REPO_ROOT / "content" / "photography" / "content.json").read_text(encoding="utf-8"))
photos = {}
for p in content["photos"]:
    if p["id"] not in ids:
        continue
    small = sorted(p["renditions"]["sizes"], key=lambda s: s["w"])[0]
    f = paths.DEFAULT_RENDITIONS_DIR / small["webp"].removeprefix("/photos/")
    if not f.is_file():
        continue
    photos[p["id"]] = {"all": edge_colours.edge(Image.open(f), "left")}
missing = sorted(ids - set(photos))
if missing:
    raise SystemExit(f"edges: no rendition for {', '.join(missing)}")
doc = {"$comment": "Written by _edges.py from the 480 px renditions; do not edit by hand.", "stops": edge_colours.STOPS,
       "strip": edge_colours.STRIP, "units": "OKLCH [L, C, h], stops evenly spaced from the top, across the whole width",
       "photos": dict(sorted(photos.items()))}
(here / "_edges.json").write_text(json.dumps(doc, separators=(",", ":")) + "\n", encoding="utf-8")
print(f"edges: {len(photos)} photographs -> {(here / '_edges.json').relative_to(paths.REPO_ROOT)}")
