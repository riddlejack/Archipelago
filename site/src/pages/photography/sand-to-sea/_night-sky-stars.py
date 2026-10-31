"""The night sky's deep catalogue (_night-sky.ts): the HYG stars north of declination 25.5 to V 10, packed for the page.

    python3 site/src/pages/photography/sand-to-sea/_night-sky-stars.py

Reads the HYG v4.4 database the sky pipeline already fetched (pipeline/sky_cache/source/hyg_v44.csv.gz; its URL,
sha256, licence and fetch date are in pipeline/sky_cache/manifest.json) and writes, beside this file,
_night-sky-stars.bin and _night-sky-stars.json (the source, licence, fetch date, count and layout). Offline.

The binary: 6 bytes a star, brightest first, little-endian:
  u16 right ascension, J2000 (360 degrees / 65536)       u16 declination, J2000 (DEC_MIN + (90 - DEC_MIN) * v / 65535)
  u8  V magnitude ((mag - MAG0) / 0.05)                   u8  B-V ((bv + 0.5) / 0.01; 255 when the catalogue has none)
Positions as published (proper motion not applied), as the site's own subset (pipeline/sky.py).
"""
import csv, gzip, hashlib, io, json, struct
from datetime import datetime, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[4]
CACHE = REPO / "pipeline" / "sky_cache"
MAG_LIMIT = 10.0
DEC_MIN = 25.5
MAG0 = -1.5

manifest = json.loads((CACHE / "manifest.json").read_text())["sources"]["hyg"]
raw = (CACHE / "source" / manifest["file"]).read_bytes()
assert hashlib.sha256(raw).hexdigest() == manifest["sha256"], "the cached HYG file is not the one the manifest names"
rows = []
for r in csv.DictReader(io.StringIO(gzip.decompress(raw).decode("utf-8"))):
    if r["proper"] == "Sol":
        continue
    try:
        ra, dec, mag = float(r["ra"]) * 15.0, float(r["dec"]), float(r["mag"])
    except ValueError:
        continue
    if dec < DEC_MIN or mag > MAG_LIMIT:
        continue
    try:
        bv = max(0, min(254, round((float(r["ci"]) + 0.5) / 0.01)))
    except ValueError:
        bv = 255
    rows.append((mag, ra, dec, bv))
rows.sort()
out = bytearray()
for mag, ra, dec, bv in rows:
    out += struct.pack(
        "<HHBB",
        min(65535, round(ra / 360.0 * 65536) % 65536),
        min(65535, round((dec - DEC_MIN) / (90.0 - DEC_MIN) * 65535)),
        max(0, min(255, round((mag - MAG0) / 0.05))),
        bv,
    )
(HERE / "_night-sky-stars.bin").write_bytes(out)
meta = {
    "what": "HYG v4.4 stars north of declination %.1f to V %.1f, J2000 positions as published, V magnitude, B-V" % (DEC_MIN, MAG_LIMIT),
    "count": len(rows),
    "mag_limit": MAG_LIMIT,
    "dec_min": DEC_MIN,
    "mag0": MAG0,
    "bytes_per_star": 6,
    "bytes": len(out),
    "sha256": hashlib.sha256(out).hexdigest(),
    "source": {k: manifest[k] for k in ("name", "url", "repo", "sha256", "licence", "licence_url", "notice", "fetched_at")},
    "licence": "CC BY-SA 4.0 (a subset of the HYG database, shared alike)",
    "derived_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
    "by": "site/src/pages/photography/sand-to-sea/_night-sky-stars.py",
}
(HERE / "_night-sky-stars.json").write_text(json.dumps(meta, indent=2) + "\n")
print(len(rows), "stars,", len(out), "bytes")
