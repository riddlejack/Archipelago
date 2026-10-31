"""The coastline north of 54 degrees for the Abisko room's polar dial. CLI only:

    PIPELINE_MODULE=pipeline.coast pipeline/run.sh fetch    network: Natural Earth 1:50m coastline (GeoJSON)
    PIPELINE_MODULE=pipeline.coast pipeline/run.sh build    offline: clips, thins and writes the JSON

Natural Earth is in the public domain. The file is the project's own GeoJSON export on GitHub
(nvkelso/natural-earth-vector, a pinned tag), cached with its URL, fetch time and sha256 in
terrain_cache/coast/. `build` keeps the parts of each line north of the cut, drops points closer than
0.45 degrees of arc to the last kept one (the dial is a few hundred pixels across), and drops pieces
shorter than four points. Coordinates are rounded to 0.01 degree.
"""

import argparse
import json
import math
import sys
from datetime import datetime, timezone

from . import paths, terrain

TAG = "v5.1.2"
URL = f"https://raw.githubusercontent.com/nvkelso/natural-earth-vector/{TAG}/geojson/ne_50m_coastline.geojson"
CACHE = paths.PIPELINE_DIR / "terrain_cache" / "coast"
OUT = paths.REPO_ROOT / "site" / "src" / "atmosphere" / "records" / "generated" / "abisko" / "coast.json"
CUT_LAT = 54.0
MIN_STEP_DEG = 0.45


def fetch(log=print):
    body, headers = terrain._http(URL)
    CACHE.mkdir(parents=True, exist_ok=True)
    terrain._atomic_write_bytes(CACHE / "ne_50m_coastline.geojson", body)
    meta = {"url": URL, "bytes": len(body), "sha256": terrain.sha256_bytes(body),
            "fetched_at": datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")}
    (CACHE / "manifest.json").write_text(json.dumps(meta, indent=2) + "\n", encoding="utf-8")
    log(f"coast fetch: {URL} ({len(body)} bytes)")


def _arc(a, b):
    p1, p2 = math.radians(a[1]), math.radians(b[1])
    h = math.sin((p2 - p1) / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(math.radians(b[0] - a[0]) / 2) ** 2
    return math.degrees(2 * math.asin(min(1.0, math.sqrt(h))))


def build(log=print):
    meta = json.loads((CACHE / "manifest.json").read_text(encoding="utf-8"))
    src = CACHE / "ne_50m_coastline.geojson"
    if terrain.sha256_file(src) != meta["sha256"]:
        raise SystemExit("coast: cached GeoJSON does not hash to its manifest")
    gj = json.loads(src.read_text(encoding="utf-8"))
    lines = []
    for f in gj["features"]:
        g = f["geometry"]
        parts = g["coordinates"] if g["type"] == "MultiLineString" else [g["coordinates"]]
        for part in parts:
            cur = []
            for lon, lat in part:
                if lat < CUT_LAT:
                    if len(cur) >= 4:
                        lines.append(cur)
                    cur = []
                    continue
                if cur and _arc(cur[-1], (lon, lat)) < MIN_STEP_DEG:
                    continue
                cur.append((lon, lat))
            if len(cur) >= 4:
                lines.append(cur)
    out = [[[round(lon, 2), round(lat, 2)] for lon, lat in ln] for ln in lines]
    doc = {
        "$comment": "Written by pipeline/coast.py from the cached Natural Earth file; do not edit by hand.",
        "dataset": {"name": "Natural Earth 1:50m coastline", "version": TAG, "url": meta["url"], "sha256": meta["sha256"],
                    "fetched_at": meta["fetched_at"], "licence": "public domain",
                    "licence_url": "https://www.naturalearthdata.com/about/terms-of-use/",
                    "notice": "Made with Natural Earth. Free vector and raster map data @ naturalearthdata.com."},
        "cut_lat": CUT_LAT,
        "min_step_deg": MIN_STEP_DEG,
        "lines": out,
    }
    # Compact: one line per coastline piece (the file is bundled into the page's script).
    body = json.dumps({k: v for k, v in doc.items() if k != "lines"}, indent=2, ensure_ascii=False)[:-2]
    body += ',\n  "lines": [\n' + ",\n".join("    " + json.dumps(ln, separators=(",", ":")) for ln in out) + "\n  ]\n}\n"
    if not OUT.is_file() or OUT.read_text(encoding="utf-8") != body:
        OUT.write_text(body, encoding="utf-8")
        log(f"coast: {OUT.relative_to(paths.REPO_ROOT)} written ({len(out)} lines, {sum(map(len, out))} points)")
    else:
        log("coast: unchanged")


def main(argv=None):
    ap = argparse.ArgumentParser(prog="pipeline.coast")
    ap.add_argument("command", choices=["fetch", "build"])
    a = ap.parse_args(argv)
    (fetch if a.command == "fetch" else build)()
    return 0


if __name__ == "__main__":
    sys.exit(main())
