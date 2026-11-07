"""High places' streets inside the town inlay (November 7, Jack's night review E2 and E3: "There aren't roads or streets
connecting the houses", "these streets aren't real streets. They're just kind of bland patches of gravel"): every OSM way
levelled across its width and smoothed along it, stairs where it is too steep to walk, walls at its edges, and a
material raster beside roads.png. Design: Portfolio/builds/hallstatt-real-files/streets-design.md.

    called by pipeline/island_high_places_fabric.py (bake), before the seat pass (island_high_places_seat.py)

What it gives the seat pass (`grade`'s dict): `ground` the graded heights; `street` (float32, h x w, 0..1) the streets'
surfaces at their widths, stairs and squares included, never under a roof; `level` (float32, h x w) the street's own
surface height where `street` > 0, NaN elsewhere. The seat pass never moves ground where street > 0.5 and takes a
house's floor on its street side from `level`.
"""
import math

import cv2
import numpy as np

from . import island_high_places as hp

#: the ways that are streets (OSM highway); everything else in reach (platforms, proposed ways) is left alone
CLASSES = ("secondary", "tertiary", "primary", "unclassified", "residential", "living_street", "pedestrian", "service",
           "track", "footway", "path", "steps", "cycleway")
#: which way's height a junction takes: the higher rank (squares first, then the roads, the lanes, footways, stairs)
RANK = {"pedestrian": 9, "primary": 8, "secondary": 8, "tertiary": 7, "unclassified": 6, "residential": 6,
        "living_street": 5, "service": 4, "track": 3, "cycleway": 3, "footway": 2, "path": 1, "steps": 0}
#: the street raster is worked at 1/SUB of a cell
SUB = 4


def _width(t):
    """A way's width in metres: OSM `width`, else the class's (the survey bake's ROAD_M, which roads.png draws too)."""
    try:
        return float(str(t.get("width", "")).replace(",", ".").split()[0])
    except (ValueError, IndexError):
        return hp.ROAD_M.get(t.get("highway"), 0.0)


def _ways(s):
    """The streets in reach as dicts: p (pixel polyline, col = north, row = east), tags, cls, width, area (a square's
    polygon), held (a bridge, a tunnel, a passage under a house, a way on a raised layer: drawn but never graded),
    drawn (in the street raster at all)."""
    out = []
    for el, p in s.ways:
        t = el.get("tags", {})
        cls = t.get("highway")
        if cls not in CLASSES or len(p) < 2:
            continue
        tunnel = t.get("tunnel") in ("yes", "building_passage", "avalanche_protector")
        try:
            layer = float(t.get("layer", 0))
        except ValueError:
            layer = 0.0
        area = t.get("area") == "yes" and len(p) >= 4
        out.append(dict(p=np.asarray(p, np.float64), tags=t, cls=cls, width=_width(t), area=area,
                        held=bool(tunnel) or t.get("bridge") not in (None, "no") or layer > 0,
                        drawn=not tunnel, id=el.get("id")))
    return out


def _street(s, ways):
    """The streets' coverage on the inlay's grid (0..1, at their widths, supersampled), and per cell the way that owns
    it (index into `ways`, -1 none: the highest rank where two overlap)."""
    h, w = s.h, s.w
    owner = np.full((h, w), -1, np.int32)
    rank = np.full((h, w), -1, np.int32)
    cover = np.zeros((h, w), np.float32)
    for i, wy in enumerate(ways):
        if not wy["drawn"] or (wy["width"] <= 0 and not wy["area"]):
            continue
        p = wy["p"]
        lo = np.floor(p.min(0) - wy["width"] - 2).astype(int)
        hi = np.ceil(p.max(0) + wy["width"] + 2).astype(int)
        c0, r0 = max(lo[0], 0), max(lo[1], 0)
        c1, r1 = min(hi[0], w - 1), min(hi[1], h - 1)
        if c1 < c0 or r1 < r0:
            continue
        bw, bh = c1 - c0 + 1, r1 - r0 + 1
        fine = np.zeros((bh * SUB, bw * SUB), np.uint8)
        # (fine pixel i's centre is cell (i - 1.5) / SUB: each cell's SUB x SUB block is centred on its sample)
        q = np.round(((p - [c0, r0]) * SUB + 1.5) * 16).astype(np.int32)[None]
        if wy["area"]:
            cv2.fillPoly(fine, q, 255, shift=4)
        else:
            cv2.polylines(fine, q, False, 255, max(1, int(round(wy["width"] / s.cell * SUB))), lineType=cv2.LINE_8, shift=4)
        cov = fine.reshape(bh, SUB, bw, SUB).mean((1, 3)).astype(np.float32) / 255
        win = (slice(r0, r1 + 1), slice(c0, c1 + 1))
        cover[win] = np.maximum(cover[win], cov)
        k = (cov > 0.5) & (RANK[wy["cls"]] > rank[win])
        owner[win][k] = i
        rank[win][k] = RANK[wy["cls"]]
    # (a lane runs from house wall to house wall: never under a roof, never in the lake)
    off = (s.built > 0) | (s.ground < 0.05)
    cover[off] = 0
    owner[off] = -1
    return cover, owner


def grade(s):
    """The streets levelled into the inlay's ground. `s` (fabric.bake's SimpleNamespace): ground (the stair's carve of
    the survey, metres over the lake, h x w, row r map east e0 + r * cell, column c map north n0 + c * cell), survey (the
    survey uncarved), built (uint8, 255 under a building), cell, e0, n0, w, h, d (the inlay's folder), meta (its
    heights.json, to add `layers` to), ways [(OSM element, pixel polyline (col, row))], houses [(OSM element, pixel
    polygon)], stair (stair.json's doc), log. Returns a dict: `ground` the graded heights (never above the survey where a
    house stands; unchanged within the water stair's reach), `street` (float32 0..1, the streets' surfaces at their
    widths) and `level` (float32, the street's surface height where street > 0, NaN elsewhere) for the seat pass."""
    ways = _ways(s)
    street, owner = _street(s, ways)
    ground = s.ground
    level = np.where(street > 0, ground, np.nan).astype(np.float32)
    s.log(f"streets: {len(ways)} ways, {(street > 0.5).sum()} m2 of street surface (contract only: not yet levelled)")
    return {"ground": ground, "street": street, "level": level, "owner": owner}
