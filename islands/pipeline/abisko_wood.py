"""Abisko's birch wood from OpenStreetMap, as a mask the island's shore wood (site/src/islands/abisko/shore-wood.ts) reads.

The grown cuts (grow, grow640, grow800) run out from the 66 m cut over Tornetrask's south shore. The land there lies in
the mountain-birch wood relation 9617583 (natural=wood, genus=Betula, deciduous broadleaved), whose outer ring shares
the shore way 691943548 with the lake; the islet in the slab's far corner is the wood way 41083035 (broadleaved,
deciduous). Both are fetched whole from the OSM API (the Overpass cache of round four has only four of the relation's
22 member ways) and cached under pipeline/terrain_cache/osm/abisko-grow/.

Written: site/src/islands/abisko/data/wood.json, a 1 m mask in the 60 m cut's frame (CutDoc.origin: a slab point of
any cut = that frame's point + origin), over the largest grown cut's extent, run-length coded by rows: inside the
outer rings and outside the inner ones. Which of it is land is the island's (the DEM's shore, terrain.shoreAt), as
the 66 m cut keeps the DEM's line.

    pipeline/.venv/bin/python pipeline/abisko_wood.py
"""
import json
import math
import urllib.request
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / "pipeline/terrain_cache/osm/abisko-grow"
OUT = ROOT / "site/src/islands/abisko/data/wood.json"
# the 60 m cut's frame (pipeline/island_abisko.py SITE, BACK_DEG, to_geo)
SITE = (68.35440, 18.84007)
BACK_DEG = 165.0
KLAT = 110950.0
KLON = 111320.0 * math.cos(math.radians(SITE[0]))
# the mask's extent in that frame: grow800's slab (900 m, origin (320, -420)) with a cell over
X0, Z0, NX, NZ = -771.0, -31.0, 903, 903
SOURCES = {"relation": [9617583], "way": [41083035]}


def fetch(kind: str, oid: int) -> dict:
    f = CACHE / f"osm-{kind}-{oid}.json"
    if not f.exists():
        req = urllib.request.Request(f"https://api.openstreetmap.org/api/0.6/{kind}/{oid}/full.json", headers={"User-Agent": "personal-site-pipeline/1.0"})
        with urllib.request.urlopen(req, timeout=90) as r:
            f.parent.mkdir(parents=True, exist_ok=True)
            f.write_bytes(r.read())
    return json.loads(f.read_text())


def local(lat: float, lon: float) -> tuple[float, float]:
    bx, bz = math.radians(BACK_DEG + 90.0), math.radians(BACK_DEG + 180.0)
    e = (lon - SITE[1]) * KLON
    n = (lat - SITE[0]) * KLAT
    return e * math.sin(bx) + n * math.cos(bx), e * math.sin(bz) + n * math.cos(bz)


def rings(ways: list[list[int]]) -> list[list[int]]:
    """Member ways joined end to end into closed rings (a multipolygon's outer or inner members)."""
    left = [list(w) for w in ways]
    out = []
    while left:
        ring = left.pop(0)
        grown = True
        while ring[0] != ring[-1] and grown:
            grown = False
            for i, w in enumerate(left):
                if w[0] == ring[-1]: ring += w[1:]
                elif w[-1] == ring[-1]: ring += w[::-1][1:]
                elif w[-1] == ring[0]: ring = w[:-1] + ring
                elif w[0] == ring[0]: ring = w[::-1][:-1] + ring
                else: continue
                left.pop(i)
                grown = True
                break
        if ring[0] == ring[-1]: out.append(ring)
        else: print(f"  an open ring of {len(ring)} nodes left out")
    return out


def main() -> None:
    mask = np.zeros((NZ, NX), np.uint8)
    holes = np.zeros((NZ, NX), np.uint8)
    polys = {"outer": [], "inner": []}
    for kind, ids in SOURCES.items():
        for oid in ids:
            d = fetch(kind, oid)
            nodes = {e["id"]: (e["lat"], e["lon"]) for e in d["elements"] if e["type"] == "node"}
            ways = {e["id"]: e["nodes"] for e in d["elements"] if e["type"] == "way"}
            if kind == "way":
                polys["outer"].append(ways[oid])
                continue
            rel = next(e for e in d["elements"] if e["type"] == "relation")
            for role in ("outer", "inner"):
                rr = rings([ways[m["ref"]] for m in rel["members"] if m["type"] == "way" and m["role"] == role])
                polys[role] += rr
                print(f"{kind} {oid}: {len(rr)} {role} rings")

    def px(ring: list[int], nodes_all: dict) -> np.ndarray:
        pts = [local(*nodes_all[n]) for n in ring]
        # cv2 fills by pixel centres; 16x sub-pixel shift for a 1 m mask that keeps a ring's place to 6 cm
        return np.round((np.array(pts) - [X0, Z0]) * 16).astype(np.int32)

    nodes_all = {}
    for kind, ids in SOURCES.items():
        for oid in ids:
            for e in fetch(kind, oid)["elements"]:
                if e["type"] == "node": nodes_all[e["id"]] = (e["lat"], e["lon"])
    for ring in polys["outer"]: cv2.fillPoly(mask, [px(ring, nodes_all)], 1, shift=4)
    for ring in polys["inner"]: cv2.fillPoly(holes, [px(ring, nodes_all)], 1, shift=4)
    mask &= 1 - holes
    runs = []
    for row in mask:
        d = np.diff(np.concatenate([[0], row.astype(np.int8), [0]]))
        s, e = np.flatnonzero(d == 1), np.flatnonzero(d == -1)
        runs.append([int(v) for pair in zip(s, e - s) for v in pair])
    doc = {
        "$comment": "Written by pipeline/abisko_wood.py; do not edit by hand.",
        "source": "OpenStreetMap (c) OpenStreetMap contributors, ODbL: wood relation 9617583 (natural=wood, genus=Betula) and the islet's wood way 41083035 (broadleaved, deciduous)",
        "frame": "the 60 m cut's (a slab point of any cut = this frame's point + the cut's origin)",
        "cell": 1.0, "x0": X0, "z0": Z0, "nx": NX, "nz": NZ,
        "layout": "runs[row] = [start, length, ...] of cells inside the wood, row 0 at z0, column 0 at x0, cell centres at x0 + i * cell",
        "runs": runs,
    }
    OUT.write_text(json.dumps(doc, separators=(",", ":")))
    print(f"wood: {int(mask.sum())} m2 of {NX * NZ} in the mask; {OUT.relative_to(ROOT)} {OUT.stat().st_size} bytes")
    # a picture to check it by, beside the script's caches
    cv2.imwrite(str(CACHE / "wood-mask.png"), mask[::-1] * 255)


if __name__ == "__main__":
    main()
