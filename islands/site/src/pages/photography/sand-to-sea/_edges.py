"""The colours down the left edge of every Sand to sea photograph, for the room's living ground (_ground.ts).

Run from the repo root:  PYTHONPATH=. pipeline/.venv/bin/python site/src/pages/photography/sand-to-sea/_edges.py
Reads each photograph's 480 px rendition with pipeline/edge_colours.py's own edge() (a fifth of the width at the
left side, averaged across, blurred down the height, twelve OKLCH stops) for the room's four trips, and writes
_edges.json beside this file. Derived from the photographs' pixels, not a measurement; regenerate when an edit lands.
"""
import json
from PIL import Image

from pipeline import paths
from pipeline.edge_colours import STOPS, STRIP, edge

TRIPS = {"morocco", "barcelona", "mallorca", "cinque-terre"}
out = paths.REPO_ROOT / "site" / "src" / "pages" / "photography" / "sand-to-sea" / "_edges.json"
content = json.loads((paths.REPO_ROOT / "content" / "photography" / "content.json").read_text(encoding="utf-8"))
photos = {}
for p in content["photos"]:
    if p["trip"] not in TRIPS:
        continue
    small = sorted(p["renditions"]["sizes"], key=lambda s: s["w"])[0]
    f = paths.DEFAULT_RENDITIONS_DIR / small["webp"].removeprefix("/photos/")
    if not f.is_file():
        continue
    photos[p["id"]] = {"left": edge(Image.open(f), "left")}
doc = {"$comment": "Written by _edges.py from the 480 px renditions; do not edit by hand.", "stops": STOPS, "strip": STRIP,
       "units": "OKLCH [L, C, h], stops evenly spaced from the top", "photos": photos}
out.write_text(json.dumps(doc, separators=(",", ":")) + "\n", encoding="utf-8")
print(f"edges: {len(photos)} photographs -> {out.relative_to(paths.REPO_ROOT)}")
