"""The Wyoming island's new slab: the sage flat by Spread Creek, Grand Teton National Park, baked from the open survey.

CLI (offline except `water`, which fetches two USGS daily-value series once and caches them):

    pipeline/.venv/bin/python -m pipeline.wyoming_creek extent    the two cuts, their scores, the extent frame
    pipeline/.venv/bin/python -m pipeline.wyoming_creek heights   ground.bin (+ .json): the 1 m DEM at 0.5 m
    pipeline/.venv/bin/python -m pipeline.wyoming_creek masks     sage, tracks, grass, gravel, wet, willow (+ frame)
    pipeline/.venv/bin/python -m pipeline.wyoming_creek trees     trees.bin: every crown over 1.5 m from the lidar
    pipeline/.venv/bin/python -m pipeline.wyoming_creek water     bed.bin, surface0.bin, channel-bed.bin, flow.png,
                                                                  and the modelled discharge
    pipeline/.venv/bin/python -m pipeline.wyoming_creek all       the five in order
    pipeline/.venv/bin/python -m pipeline.wyoming_creek check     reads everything back and repeats the checks

Needs numpy, scipy, Pillow, pyproj, rasterio, laspy (lazrs) and scikit-image (pipeline/.venv has them; scikit-image
was added to the venv for this module and is not in requirements.txt). Reads only what pipeline/wyoming_survey.py
made (pipeline/terrain_cache/source/wyoming-survey/: dem-1m.tif, chm-0.5m.tif, naip.tif, raw/lpc/*.laz, each
raster with the .enu.json affine into the island's frame) and site/src/islands/wyoming/data/{record,poses}.json.

THE FRAME. East, north, up metres from the ranch gate (record.json `frame`, wyoming_island.Frame): up has the
Earth's curvature in it, as every other Wyoming sheet does, so no reader adds a curvature term. The DEM's
NAVD88 heights are taken as ellipsoidal and NAD83 as WGS84, as wyoming_island and wyoming_survey do.

THE WORLD (the engine's, and flat.ts's through remap.ts): metres, y up, the slab centred on the origin, the far
edge facing west:   x = north - n0,   y = up (the gate's ground is 0),   z = east - e0,
with (e0, n0) the CUT's centre. +x is north (the right edge), -z west (the far edge), +z east (the near edge).
Each cut has its own (e0, n0); creek.json gives both, with every rectangle in gate and world terms.

THE PLACE. Spread Creek leaves the hills as a braided gravel fan running west-north-west to the Snake; the
sage flat Jack rode on 11 August 2025 (16:34 to 16:47) lies south-west of it. The creek crosses any
north-up rectangle at about 28 degrees, so it cannot run the whole length of a north edge. Second assembly
(E4b): the cut stands on the open sage south of the fan, so the opening view (from the east-south-east) has the
brush in front; the dry fan's bars run along the north half toward the range; the tallest clump on 010's line
of sight and a strip of the conifer forest's edge stand on the west (range) side; Spread Creek's main braid
crosses the north-east corner (in through the east edge, out through the north edge).

    WIDE    east 1220 to 1640, north -730 to -330     420 m east-west (deep) x 400 m north-south (across)
    TIGHT   east 1300 to 1560, north -680 to -420     260 x 260 m: the sage round 010's eye, the trail, no water
    (the first assembly's wide cut, east 1000 to 1420, north -600 to -200, read as a park: WIDE_FIRST)

THE LATTICE. Every sheet is on one lattice, in the engine's heightfield layout (pipeline/island_heights.py):
the wide cut plus a 20 m margin (east 1200 to 1660, north -750 to -310), 0.5 m, samples ON the border:
881 columns x 921 rows. Row j is east = 1200 + 0.5 j (row 0 the far, west edge); column i is north = -750 + 0.5 i
(column 0 the left, south edge). A cut is a window of it: the wide cut rows 40..880, columns 40..840; the tight
cut rows 200..720, columns 140..660 (both inclusive; creek.json `cuts`). PNG sheets are W = 881 px wide and
H = 921 px tall in the same layout (row 0 west, column 0 south), 8-bit grey, no colour chunks.

    site/public/_islands/wyoming/creek/        (bins and PNGs gitignored by ../.gitignore; the .json metas are not)
    ground.bin/.json   heights: the 1 m DEM bicubic (an interpolating cubic spline) at the lattice, `up`; engine
                       format: uint16 little-endian over min_m..max_m, sea_level_m 0 (world y = up)
    sage.png ...       the masks (see `masks`)
    trees.bin          the crowns (see `trees`)
    bed.bin/.json, surface0.bin/.json, channel-bed.bin/.json, flow.png   the water (see `water`)
    site/src/islands/wyoming/data/creek.json   the cuts, the lattice, every sheet, the trees' layout and counts,
                       the water record, the checks; written whole each time (read, update its own section,
                       write to a temporary file, rename)

TREES. Every crown of 1.5 m or more over the lattice and 150 m west of it, from the lidar's 0.5 m height model (tops by a
height-dependent window, watershed crowns, the base from the point cloud), classed conifer, deciduous, willow or shrub
from NAIP and the crown's shape (`classify`). NAIP is not a true orthophoto: a crown stands in it about 0.24 m east
and 0.05 m north of the lidar's for every metre of height (`naip_lean`, fitted; 4 m for a 16 m tree), so NAIP is
read where it shows each part of a crown, and the masks treat crowns where NAIP shows them.

WATER. The threads are NAIP's wet cells of 19 July 2022 (40 m2 or more); the still surface is the lowest ground within
2 m among them, smoothed; the depth is MODELLED (0.1 to 0.5 m at a thread's centre from its width); the bed is the
surface less the depth (bed.bin, the island's heightfield). Spread Creek's flow on 11 August 2025 is MODELLED from
USGS 13012500 (its only Augusts, 1917 and 1918) and Pacific Creek (13011500), 40.8 cfs that day: the two creeks'
ratio in the same Augusts times Pacific's flow (`discharge_record`; the briefed form, over Pacific's long-term August
mean, is kept beside it with why it reads high). The threads are July 2022's: on that day the same rule gives Spread
about 88 cfs against 26 on his, so the modelled depths over July's widths carry far more than the August inflow
(creek.json water.depth.manning_check); the water's solver should expect to settle lower or narrower.

Frames: docs/photography-run/islands/frames/wyoming-creek-2026-10-08b-extent.jpg (NAIP with both cuts, the tree
crowns, the solved eyes and their wedges) and wyoming-creek-2026-10-08b-masks.jpg (the masks); the first assembly's
frames (wyoming-creek-extent-2026-10-08.jpg, -masks-) show the first cut.
"""

import argparse
import hashlib
import io
import json
import math
import os
import sys
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

from . import paths
from . import wyoming_survey as ws

REPO = paths.REPO_ROOT
SURVEY = ws.OUT
CACHE = paths.PIPELINE_DIR / "terrain_cache" / "source" / "wyoming-creek"
OUT = REPO / "site" / "public" / "_islands" / "wyoming" / "creek"
URL_BASE = "/_islands/wyoming/creek/"
DOC = REPO / "site" / "src" / "islands" / "wyoming" / "data" / "creek.json"
RECORD = REPO / "site" / "src" / "islands" / "wyoming" / "data" / "record.json"
POSES = REPO / "site" / "src" / "islands" / "wyoming" / "data" / "poses.json"
FRAMES = REPO / "docs" / "photography-run" / "islands" / "frames"
EXTENT_JPG = FRAMES / "wyoming-creek-2026-10-08b-extent.jpg"
MASKS_JPG = FRAMES / "wyoming-creek-2026-10-08b-masks.jpg"

WIDE = {"west": 1220.0, "east": 1640.0, "south": -730.0, "north": -330.0}
TIGHT = {"west": 1300.0, "east": 1560.0, "south": -680.0, "north": -420.0}
# the first assembly's wide cut (October 8, 16:50 to E4b), kept for the extent's scores and frame
WIDE_FIRST = {"west": 1000.0, "east": 1420.0, "south": -600.0, "north": -200.0}
MARGIN = 20.0
CELL = 0.5
GRID = {"west": WIDE["west"] - MARGIN, "east": WIDE["east"] + MARGIN,
        "south": WIDE["south"] - MARGIN, "north": WIDE["north"] + MARGIN}
TREES_WEST = 150.0  # the crowns run this far west of the lattice as well (the grove the far edge looks into)
UP_BEARING = 270.0

# The eyes the extent answers to: the brief's two, and poses.json's four on the flat (11 August 2025).
BRIEF_EYES = {"flat (brief)": (1050.0, -500.0), "trail": (900.0, -600.0)}
FLAT_SLUGS = ("flat", "moran", "treeline", "trail")


class CreekError(Exception):
    pass


# ---------------------------------------------------------------- the frame, the lattice, the outputs

def frame():
    return ws.frame()


class Lattice:
    """The engine's layout over a rectangle of the gate's frame: sample (i, j) at north = south + i * cell (column
    i, x) and east = west + j * cell (row j, z); row 0 the west (far) edge, column 0 the south (left) edge."""

    def __init__(self, rect, cell=CELL):
        self.rect, self.cell = dict(rect), float(cell)
        self.W = int(round((rect["north"] - rect["south"]) / cell)) + 1
        self.H = int(round((rect["east"] - rect["west"]) / cell)) + 1

    def en(self):
        j, i = np.mgrid[0:self.H, 0:self.W]
        return self.rect["west"] + j * self.cell, self.rect["south"] + i * self.cell

    def ij(self, e, n):
        """Fractional (column, row) of a point."""
        return (np.asarray(n) - self.rect["south"]) / self.cell, (np.asarray(e) - self.rect["west"]) / self.cell

    def window(self, rect):
        """(row0, row1, col0, col1), inclusive, of a rectangle whose edges fall on the lattice."""
        r0, r1 = (rect["west"] - self.rect["west"]) / self.cell, (rect["east"] - self.rect["west"]) / self.cell
        c0, c1 = (rect["south"] - self.rect["south"]) / self.cell, (rect["north"] - self.rect["south"]) / self.cell
        for v in (r0, r1, c0, c1):
            if abs(v - round(v)) > 1e-6:
                raise CreekError(f"{rect} does not fall on the lattice")
        return int(round(r0)), int(round(r1)), int(round(c0)), int(round(c1))

    def geo(self):
        """A GDAL geotransform (pixel corner origin) of a picture of this lattice, pixel (col, row) = sample (i, j):
        east = g0 + col g1 + row g2, north = g3 + col g4 + row g5 (sage/place.ts reads fields this way)."""
        h = self.cell / 2
        return [self.rect["west"] - h, 0.0, self.cell, self.rect["south"] - h, self.cell, 0.0]

    def doc(self):
        return {"rect_en": self.rect, "cell_m": self.cell, "width": self.W, "height": self.H, "geo": self.geo(),
                "geo_what": self.geo.__doc__.replace("\n        ", " "),
                "layout": "row j: east = rect.west + cell * j (row 0 the far, west edge); column i: north = "
                          "rect.south + cell * i (column 0 the left, south edge); samples on the border"}


LAT = Lattice(GRID)


def centre(rect):
    return (rect["west"] + rect["east"]) / 2, (rect["south"] + rect["north"]) / 2


def world_rect(rect, cut):
    """A rectangle of the gate's frame in a cut's world: [x0, z0, x1, z1]."""
    e0, n0 = centre(cut)
    return [rect["south"] - n0, rect["west"] - e0, rect["north"] - n0, rect["east"] - e0]


def survey_doc(name):
    return json.loads((SURVEY / (name + ".enu.json")).read_text())


def up_of(h, e, n, d):
    """Height NAVD88 at (e, n) to `up` in the gate's frame: the .enu.json readme's terms."""
    return (h - d["origin_h_m"]) - n ** 2 / (2 * d["r_north_m"]) - e ** 2 / (2 * d["r_east_m"])


def _write(path: Path, data: bytes, log=print):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".tmp")
    tmp.write_bytes(data)
    os.replace(tmp, path)
    log(f"creek: wrote {path.relative_to(REPO)} ({len(data):,} bytes)")


def png_bytes(a):
    """An 8-bit grey (2-D) or RGB (3-D) PNG, no colour chunks."""
    buf = io.BytesIO()
    Image.fromarray(np.ascontiguousarray(a)).save(buf, format="PNG", optimize=True, compress_level=9)
    return buf.getvalue()


def write_png(name, a, what, log=print):
    data = png_bytes(a)
    _write(OUT / name, data, log)
    return {"file": name, "url": URL_BASE + name, "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest(),
            "width": int(a.shape[1]), "height": int(a.shape[0]), "channels": 1 if a.ndim == 2 else int(a.shape[2]),
            "what": what}


def write_heights(name, up, lat: Lattice, says, sources, stand_ins, extra=None, log=print):
    """The engine's heightfield format (island_heights.py's docstring): <name>.bin + <name>.json."""
    if up.shape != (lat.H, lat.W) or not np.all(np.isfinite(up)):
        raise CreekError(f"{name}: shape {up.shape} or non-finite values")
    lo, hi = float(up.min()), float(up.max())
    q = np.round((up - lo) / (hi - lo) * 65535).astype("<u2")
    data = q.tobytes()
    _write(OUT / f"{name}.bin", data, log)
    fr = frame()
    e0, n0 = centre(lat.rect)
    lat_c, lon_c, _ = fr.geodetic(np.array([e0]), np.array([n0]), np.array([float(np.median(up))]))
    meta = {
        "$comment": "Written by pipeline/wyoming_creek.py; do not edit by hand.",
        "name": f"wyoming/creek/{name}", "says": says,
        "width": lat.W, "height": lat.H,
        "size_m": [lat.rect["north"] - lat.rect["south"], lat.rect["east"] - lat.rect["west"]],
        "cell_m": [lat.cell, lat.cell],
        "encoding": "uint16-le", "min_m": round(lo, 4), "max_m": round(hi, 4),
        "step_m": (hi - lo) / 65535,
        "sea_level_m": 0,
        "datum": "up in the island's frame (record.json `frame`): the ranch gate's ground is 0; the Earth's curvature "
                 "is in it (ground 1.4 km east of the gate stands 0.15 m lower than its height above the gate)",
        "up_bearing_deg": UP_BEARING,
        "centre": {"lat": round(float(lat_c[0]), 7), "lon": round(float(lon_c[0]), 7)},
        "centre_en_m": [e0, n0],
        "rect_en_m": lat.rect,
        "layout": "row 0 is the far edge (-z, facing up_bearing_deg: west); column 0 is the left edge (-x: south); "
                  "samples on the border. Row j is east = rect.west + cell * j, column i is north = rect.south + cell * i",
        "bin": f"{name}.bin", "bin_url": URL_BASE + f"{name}.bin", "bin_bytes": len(data),
        "bin_sha256": hashlib.sha256(data).hexdigest(),
        "sources": sources, "stand_ins": stand_ins,
    }
    if extra:
        meta.update(extra)
    _write(OUT / f"{name}.json", (json.dumps(meta, indent=2) + "\n").encode(), log)
    return meta, q


def read_heights(name):
    meta = json.loads((OUT / f"{name}.json").read_text())
    q = np.frombuffer((OUT / meta["bin"]).read_bytes(), dtype="<u2").reshape(meta["height"], meta["width"])
    return meta, meta["min_m"] + q.astype(np.float64) / 65535 * (meta["max_m"] - meta["min_m"])


def read_png(name):
    with Image.open(OUT / name) as im:
        return np.asarray(im).copy()


def load_doc():
    return json.loads(DOC.read_text()) if DOC.exists() else {}


def save_doc(doc, log=print):
    """creek.json whole, in one write (a temporary file renamed over it)."""
    doc = {"$comment": "Written by pipeline/wyoming_creek.py (its docstring is the manual); do not edit by hand.",
           **{k: v for k, v in doc.items() if k != "$comment"}}
    _write(DOC, (json.dumps(doc, indent=1, ensure_ascii=False) + "\n").encode(), log)


def cut_doc(name, rect):
    e0, n0 = centre(rect)
    r0, r1, c0, c1 = LAT.window(rect)
    return {"rect_en": rect, "size_m": [rect["north"] - rect["south"], rect["east"] - rect["west"]],
            "size_what": "[across (x, north-south), deep (z, east-west)]",
            "centre_en": [e0, n0], "lattice_rows": [r0, r1], "lattice_cols": [c0, c1],
            "world_from_en": f"x = north - ({n0:g}), y = up, z = east - ({e0:g})"}


# ---------------------------------------------------------------- reading the survey onto points

class Survey:
    """The survey's rasters sampled at points of the gate's frame (wyoming_survey.Raster: a window, map_coordinates)."""

    def __init__(self):
        self._r = {}

    def raster(self, name, reduce=1):
        k = (name, reduce)
        if k not in self._r:
            self._r[k] = ws.Raster(name, reduce=reduce)
        return self._r[k]

    def ground_h(self, e, n, order=3):
        """NAVD88 height of the bare earth at (e, n): the DEM's native place found for ground at its own height."""
        dem = self.raster("dem-1m.tif")
        h = dem.sample(e, n, None, order=order)[0]
        h = dem.sample(e, n, np.where(np.isfinite(h), h, dem.doc["origin_h_m"]), order=order)[0]
        return h

    def naip(self, e, n, h=None):
        return self.raster("naip.tif").sample(e, n, h, order=1)[:4]

    def chm(self, e, n, h=None, order=0):
        return self.raster("chm-0.5m.tif").sample(e, n, h, order=order)[0]


# ---------------------------------------------------------------- 1. extent

def _rect_dist(e, n, r):
    dx = max(r["west"] - e, 0.0, e - r["east"])
    dy = max(r["south"] - n, 0.0, n - r["north"])
    return float(math.hypot(dx, dy))


def crude_cover(sv: Survey, rect, mpp=1.0):
    """A quick land cover at 1 m over a rectangle, for scoring placements: wet, gravel, tree, sage (booleans)."""
    from scipy import ndimage as ndi
    v = ws.View(rect["west"], rect["north"], mpp, int((rect["east"] - rect["west"]) / mpp),
                int((rect["north"] - rect["south"]) / mpp))
    E, N = v.grid()
    R, G, B, NIR = sv.naip(E.ravel(), N.ravel()).reshape(4, v.h, v.w)
    ch = np.nan_to_num(sv.raster("chm-0.5m.tif", reduce=2).sample(E.ravel(), N.ravel(), order=1)[0].reshape(v.h, v.w))
    vis = (R + G + B) / 3
    ndwi = (G - NIR) / (G + NIR + 1e-6)
    ndvi = (NIR - R) / (NIR + R + 1e-6)
    wet = ndi.binary_opening((ndwi > 0.12) & (vis > 90) & (ch < 1.0), iterations=1)
    gravel = (vis > 140) & (ndvi < 0.05) & (ch < 0.6) & ~wet
    tree = ch > 4
    sage = (ch < 1.2) & ~wet & ~gravel & (ndvi < 0.15)
    return v, {"wet": wet, "gravel": gravel, "tree": tree, "sage": sage,
               "bed": ndi.binary_closing(wet | gravel, iterations=3)}


def score(v, cov, r):
    """The numbers a placement is judged by (fractions of the rectangle, or of its halves)."""
    c0, c1 = int((r["west"] - v.west) / v.mpp), int((r["east"] - v.west) / v.mpp)
    r0, r1 = int((v.north - r["north"]) / v.mpp), int((v.north - r["south"]) / v.mpp)
    half = (c1 - c0) // 2
    S = (slice(r0, r1), slice(c0, c1))
    W_ = (slice(r0, r1), slice(c0, c0 + half))
    E_ = (slice(r0, r1), slice(c0 + half, c1))
    strip = cov["bed"][r0:r0 + int(60 / v.mpp), c0:c1]
    return {
        "wet_m2": round(float(cov["wet"][S].sum() * v.mpp ** 2)),
        "gravel_percent": round(100 * float(cov["gravel"][S].mean()), 1),
        "creek_bed_percent": round(100 * float(cov["bed"][S].mean()), 1),
        "north_60m_strip_mostly_bed_percent_of_its_length": round(100 * float((strip.mean(0) > 0.5).mean()), 1),
        "trees_over_4m_percent_west_half": round(100 * float(cov["tree"][W_].mean()), 1),
        "trees_over_4m_percent_east_half": round(100 * float(cov["tree"][E_].mean()), 1),
        "open_sage_percent_east_half": round(100 * float(cov["sage"][E_].mean()), 1),
    }


def flat_eyes():
    poses = json.loads(POSES.read_text())
    out = []
    for f in poses["frames"]:
        if f.get("slug") in FLAT_SLUGS:
            out.append({"slug": f["slug"], "id": f["id"], "title": f["title"], "e": float(f["enu"]["east_m"]),
                        "n": float(f["enu"]["north_m"]), "heading": float(f["heading_deg"]),
                        "hfov": float(f["hfov_deg"])})
    return out


def extent(args, log=print):
    sv = Survey()
    look = {"west": 780.0, "east": 1760.0, "south": -900.0, "north": -80.0}
    v, cov = crude_cover(sv, look)
    alternates = {
        "chosen wide": WIDE, "chosen tight": TIGHT,
        "the first assembly's wide (a park: grove, conifer band, bars)": WIDE_FIRST,
        "the director's start (east 1250-1670, north -820 to -420; the braids clip one edge)": {"west": 1250.0, "east": 1670.0, "south": -820.0, "north": -420.0},
        "the start 80 m north (the braids cross two edges; no forest edge on the west)": {"west": 1250.0, "east": 1670.0, "south": -740.0, "north": -340.0},
        "30 m west of the chosen and 10 m south (the braid only clips the north-east corner)": {"west": 1200.0, "east": 1620.0, "south": -740.0, "north": -340.0},
    }
    eyes = flat_eyes()
    rows = {}
    for name, r in alternates.items():
        s = score(v, cov, r)
        s["eye_distance_m"] = {**{k: round(_rect_dist(*p, r)) for k, p in BRIEF_EYES.items()},
                               **{f"{e['slug']} (poses.json)": round(_rect_dist(e["e"], e["n"], r)) for e in eyes}}
        rows[name] = {"rect_en": r, **s}
        log(f"extent: {name}: {json.dumps(s)}")
    doc = load_doc()
    doc["what"] = ("The Wyoming island's new slab: the sage flat by Spread Creek (Grand Teton National Park), where Jack "
                   "rode on 11 August 2025, 16:34 to 16:47. Every sheet listed here is baked from the open survey "
                   "(pipeline/wyoming_survey.py) by pipeline/wyoming_creek.py.")
    doc["frame"] = ("record.json `frame`: east, north, up metres from the ranch gate (the phone's GPS in IMG_2360), "
                    "through WGS84 ECEF; up has the Earth's curvature in it")
    doc["world"] = {"x": "north - n0 (+x north, the right edge)", "y": "up (the gate's ground is 0)",
                    "z": "east - e0 (-z west, the far edge, facing the range; +z east, the near edge)",
                    "e0_n0": "the cut's centre (cuts.<name>.centre_en)", "up_bearing_deg": UP_BEARING,
                    "as": "remap.ts (WORLD) and flat.ts: x = north' - n0, y = up', z = east' - e0"}
    doc["cuts"] = {"wide": cut_doc("wide", WIDE), "tight": cut_doc("tight", TIGHT)}
    doc["lattice"] = LAT.doc()
    doc["extent"] = {
        "why": ("Second assembly (E4b, October 8): the first wide cut (east 1000-1420, north -600 to -200) read as a "
                "park (lawn, mixed forest, a grey stripe of creek) where his frames at this place are open sage running "
                "to a line of trees with the range over them. The cut moved 220 m east and 130 m south onto the open "
                "sage south of the creek's southern bars: the opening view, from the east-south-east, has the brush "
                "in front; the bars of the dry fan run along the north half toward the range; the tallest clump on "
                "010's line of sight (about 1255, -465) and a strip of the conifer forest's edge stand on the west "
                "(range) side; the main braid of Spread Creek crosses the north-east corner (in through the north edge "
                "near east 1580 to 1640, out through the east edge near north -335 to -380), so a wet thread crosses "
                "two edges. 010's solved eye (1351, -500) is 130 m from the west edge and its region's open ground "
                "75 m back along its line of sight is inside. The tight cut is the sage round that eye: the trail, "
                "scattered trees, the clump at the far edge, no water."),
        "brief_eyes_en": {k: list(p) for k, p in BRIEF_EYES.items()},
        "poses_eyes": [{k: e[k] for k in ("slug", "id", "title", "e", "n", "heading", "hfov")} for e in eyes],
        "eye_note": ("The brief's flat eye (1050, -500) is poses.json's `flat` re-solved with the rays frame's focal "
                     "length; poses.json's own `flat` is (1351, -500). Both are inside the wide cut. The eyes are "
                     "good to 250 to 550 m along the line of sight (poses.json `uncertainty`), the trail's to 1.2 km."),
        "scores": rows,
        "scores_what": ("crude 1 m cover over the rectangle from NAIP (19 July 2022) and the lidar height model: wet = "
                        "NDWI > 0.12, bright, low; gravel = bright, NDVI < 0.05, under 0.6 m; trees over 4 m; open "
                        "sage = under 1.2 m, NDVI < 0.15, not wet or gravel. Only for choosing; the sheets use the "
                        "masks step's finer cover"),
        "frame": str(EXTENT_JPG.relative_to(REPO)),
    }
    save_doc(doc, log)
    draw_extent(sv, eyes, log)


def _crowns_from_trees():
    p = OUT / "trees.bin"
    if not p.exists() or not DOC.exists():
        return None
    t = load_doc().get("trees")
    if not t:
        return None
    a = np.frombuffer(p.read_bytes(), dtype="<f4").reshape(-1, len(t["fields"]))
    return {f: a[:, k] for k, f in enumerate(t["fields"])}, t


def draw_extent(sv: Survey, eyes, log=print):
    from scipy import ndimage as ndi
    look = {"west": GRID["west"] - TREES_WEST - 40, "east": GRID["east"] + 60, "south": GRID["south"] - 60, "north": GRID["north"] + 60}
    mpp = 0.45
    W, H = int((look["east"] - look["west"]) / mpp), int((look["north"] - look["south"]) / mpp)
    v = ws.View(look["west"], look["north"], mpp, W, H)
    E, N = v.grid()
    rgb = sv.naip(E.ravel(), N.ravel()).reshape(4, H, W)[:3]
    base = Image.fromarray(np.moveaxis(np.clip(np.nan_to_num(rgb, nan=30), 0, 255).astype(np.uint8), 0, -1))
    im = base.convert("RGBA")
    ov = Image.new("RGBA", im.size, (0, 0, 0, 0))
    od = ImageDraw.Draw(ov)
    trees = _crowns_from_trees()
    if trees:
        t, tdoc = trees
        cls_col = {0: (255, 140, 0, 230), 1: (120, 255, 120, 230), 2: (0, 220, 255, 230), 3: (255, 0, 255, 230)}
        for k in range(len(t["east"])):
            x, y = v.px(t["east"][k], t["north"][k])
            r = t["radius"][k] / mpp
            od.ellipse([x - r, y - r, x + r, y + r], outline=cls_col.get(int(t["class"][k]), (255, 255, 255, 230)), width=1)
        crown_note = (f"crowns: {len(t['east'])} from trees.bin (orange conifer, green deciduous, cyan willow, "
                      f"magenta shrub)")
    else:
        ch = np.nan_to_num(sv.chm(E.ravel(), N.ravel(), order=0).reshape(H, W))
        crown = ch >= 2.0
        edge = crown & ~ndi.binary_erosion(crown)
        a = np.zeros((H, W, 4), np.uint8)
        a[edge] = (255, 140, 0, 220)
        ov = Image.alpha_composite(ov, Image.fromarray(a, "RGBA"))
        od = ImageDraw.Draw(ov)
        crown_note = "crowns: the lidar height model's 2 m contour (orange)"
    reach = 260.0
    for e in eyes:
        ws._wedge(od, v, e["e"], e["n"], e["heading"], e["hfov"], reach, (255, 255, 255, 22), (255, 255, 255, 170), 2)
    for name, r, col in (("WIDE", WIDE, (255, 70, 70, 255)), ("TIGHT", TIGHT, (255, 230, 0, 255)), ("FIRST", WIDE_FIRST, (255, 255, 255, 140))):
        x0, y0 = v.px(r["west"], r["north"])
        x1, y1 = v.px(r["east"], r["south"])
        od.rectangle([float(x0), float(y0), float(x1), float(y1)], outline=col, width=5)
    x0, y0 = v.px(GRID["west"], GRID["north"])
    x1, y1 = v.px(GRID["east"], GRID["south"])
    od.rectangle([float(x0), float(y0), float(x1), float(y1)], outline=(255, 255, 255, 120), width=1)
    x0, _ = v.px(GRID["west"] - TREES_WEST, 0)
    od.line([(float(x0), float(y0)), (float(x0), float(y1))], fill=(255, 140, 0, 160), width=2)
    im = Image.alpha_composite(im, ov)
    d = ImageDraw.Draw(im)
    lab = ws.Labels(d, W, H)
    for e in eyes:
        x, y = v.px(e["e"], e["n"])
        d.ellipse([x - 8, y - 8, x + 8, y + 8], fill=(255, 220, 0), outline=(0, 0, 0))
        lab.place(float(x), float(y), [f"{e['slug']} ({e['e']:.0f}, {e['n']:.0f})", e["title"]], size=22)
    for k, (ee, nn) in BRIEF_EYES.items():
        if k == "trail":
            continue
        x, y = v.px(ee, nn)
        d.ellipse([x - 8, y - 8, x + 8, y + 8], fill=(80, 200, 255), outline=(0, 0, 0))
        lab.place(float(x), float(y), [f"{k} ({ee:.0f}, {nn:.0f})", "poses' flat at the rays frame's focal length"], size=22,
                  fill=(150, 220, 255))
    for name, r, col in ((f"WIDE {WIDE['east'] - WIDE['west']:.0f} x {WIDE['north'] - WIDE['south']:.0f} m", WIDE, (255, 90, 90)),
                         (f"TIGHT {TIGHT['east'] - TIGHT['west']:.0f} x {TIGHT['north'] - TIGHT['south']:.0f} m", TIGHT, (255, 230, 0)),
                         ("the first assembly's wide cut", WIDE_FIRST, (230, 230, 230))):
        x0, y0 = v.px(r["west"], r["south"])
        ws._text(d, (float(x0) + 8, float(y0) - 34), name, 26, col, bold=True)
    ws._scale_bar(d, v, 30, H - 40, 100, [0, 25, 50, 75, 100])
    ws._north_arrow(d, W - 50, 80)
    title = "Spread Creek: the island's two cuts on NAIP (19 July 2022, 0.6 m)"
    sub = [f"{crown_note}; white wedges: poses.json's eyes on the flat, {reach:.0f} m; thin white: the baked lattice "
           f"(wide + 20 m); orange line: the crowns run 150 m west of it",
           "gate frame, metres east and north of the ranch gate; north up"]
    head = 86
    sheet = Image.new("RGB", (W, H + head), (18, 18, 18))
    sheet.paste(im.convert("RGB"), (0, head))
    sd = ImageDraw.Draw(sheet)
    ws._text(sd, (16, 10), title, 30, bold=True, stroke=0)
    for k, s in enumerate(sub):
        ws._text(sd, (16, 46 + k * 20), s, 17, (210, 210, 210), stroke=0)
    gd = ImageDraw.Draw(sheet)
    for ee in range(int(math.ceil(look["west"] / 100) * 100), int(look["east"]), 100):
        x, _ = v.px(ee, 0)
        gd.line([(float(x), head), (float(x), head + 10)], fill=(255, 255, 255), width=2)
        ws._text(gd, (float(x) + 3, head + 10), f"{ee}", 15, stroke=2)
    for nn in range(int(math.ceil(look["south"] / 100) * 100), int(look["north"]), 100):
        _, y = v.px(0, nn)
        gd.line([(0, float(y) + head), (10, float(y) + head)], fill=(255, 255, 255), width=2)
        ws._text(gd, (12, float(y) + head - 8), f"{nn}", 15, stroke=2)
    ws._fit_jpeg(sheet, EXTENT_JPG, 1_950_000)


# ---------------------------------------------------------------- 2. heights

DEM_SOURCE = {
    "dataset": "USGS 3D Elevation Program 1 m bare-earth DEM, project WY_GrandTetonNP_D22 (lidar flown 23 September 2022)",
    "file": "pipeline/terrain_cache/source/wyoming-survey/dem-1m.tif (pipeline/wyoming_survey.py)",
    "licence": "public domain (U.S. Government work); credit: U.S. Geological Survey",
    "vertical": "NAVD88 (GEOID18), taken as ellipsoidal; NAD83(2011) taken as WGS84",
}


def hillshade(u, cell, az=315.0, alt=40.0):
    gz, gx = np.gradient(u, cell)          # rows run east (z), columns north (x)
    # slope toward east = d up / d east = gz; toward north = gx
    nx, ny, nz = -gz, -gx, np.ones_like(u)
    k = 1 / np.sqrt(nx ** 2 + ny ** 2 + nz ** 2)
    a, b = math.radians(az), math.radians(alt)
    s = (math.sin(a) * math.cos(b), math.cos(a) * math.cos(b), math.sin(b))  # east, north, up
    return np.clip((nx * s[0] + ny * s[1] + nz * s[2]) * k, 0, 1)


def check_heights(up_q, ten=10, seed=11, log=print):
    """Ten DEM posts inside the wide cut, carried into the frame by the exact path (UTM -> NAD83 lat/lon -> ECEF ->
    ENU: wyoming_island.Frame), against the sheet read back from disk (bilinear between its samples)."""
    import rasterio
    from pyproj import Transformer
    from scipy.ndimage import map_coordinates
    fr = frame()
    tr = Transformer.from_crs(ws.UTM, "EPSG:4269", always_xy=True)
    d = survey_doc("dem-1m.tif")
    to = ws.ToNative(d)
    rng = np.random.default_rng(seed)
    out = []
    with rasterio.open(SURVEY / "dem-1m.tif") as ds:
        c_lo, r_lo = to(np.array([WIDE["west"], WIDE["east"]]), np.array([WIDE["north"], WIDE["south"]]))
        while len(out) < ten:
            c = int(rng.integers(int(min(c_lo)) + 2, int(max(c_lo)) - 2))
            r = int(rng.integers(int(min(r_lo)) + 2, int(max(r_lo)) - 2))
            h = float(ds.read(1, window=((r, r + 1), (c, c + 1)))[0, 0])
            x, y = ds.transform * (c + 0.5, r + 0.5)
            lon, lat = tr.transform(x, y)
            e, n, u = fr.enu(lat, lon, h)
            if not (WIDE["west"] <= e <= WIDE["east"] and WIDE["south"] <= n <= WIDE["north"]):
                continue
            ci, rj = LAT.ij(e, n)
            us = float(map_coordinates(up_q, [[rj], [ci]], order=1)[0])
            out.append({"utm": [round(x, 2), round(y, 2)], "dem_m": round(h, 3), "east": round(float(e), 3),
                        "north": round(float(n), 3), "up_exact": round(float(u), 4), "up_sheet": round(us, 4),
                        "up_by_affine_terms": round(float(up_of(h, e, n, d)), 4), "error_m": round(us - float(u), 4)})
    err = np.array([p["error_m"] for p in out])
    terms = np.array([p["up_by_affine_terms"] - p["up_exact"] for p in out])
    res = {"what": check_heights.__doc__.replace("\n    ", " "), "points": out,
           "max_abs_error_m": round(float(np.abs(err).max()), 4), "median_abs_error_m": round(float(np.median(np.abs(err))), 4),
           "curvature_terms_vs_exact_max_abs_m": round(float(np.abs(terms).max()), 5)}
    log(f"heights: ten DEM posts against the sheet: max |error| {res['max_abs_error_m']} m, median "
        f"{res['median_abs_error_m']} m; the .enu.json up terms against ECEF: {res['curvature_terms_vs_exact_max_abs_m']} m")
    return res


def heights(args=None, log=print):
    sv = Survey()
    E, N = LAT.en()
    h = sv.ground_h(E.ravel(), N.ravel(), order=3).reshape(LAT.H, LAT.W)
    if not np.all(np.isfinite(h)):
        raise CreekError(f"the DEM has {int((~np.isfinite(h)).sum())} empty samples on the lattice")
    d = survey_doc("dem-1m.tif")
    up = up_of(h, E, N, d)
    meta, q = write_heights(
        "ground", up, LAT,
        says="the bare earth over the wide cut and a 20 m margin, 0.5 m: the lidar's ground, and over the wet channels "
             "the surface the lidar saw there (water or the ground interpolated under it); the island's bed is bed.bin",
        sources=[DEM_SOURCE],
        stand_ins=[],
        extra={"sampling": "an interpolating cubic spline (scipy map_coordinates, order 3) through the DEM's 1 m posts, "
                           "each sample read where ground at its own height lands on the lattice (the .enu.json affine "
                           "and height terms)"},
        log=log)
    _, back = read_heights("ground")
    chk = check_heights(back, log=log)
    doc = load_doc()
    doc.setdefault("sheets", {})["ground"] = {
        "file": "ground.json", "url": URL_BASE + "ground.json", "bin": meta["bin"], "bytes": meta["bin_bytes"],
        "format": "the engine's heightfield (pipeline/island_heights.py): uint16 LE over min_m..max_m, samples on the "
                  "border, row 0 the far (west) edge; on the lattice",
        "why_this_format": "sheets.ts's 16-bit PNG (R high byte, G low) would hold it too, with this sheet's own u_min "
                           "and step_m; the core asked for the engine's format for the bed and the water's first "
                           "state, so every height sheet here is in it, on the one lattice",
        "min_m": meta["min_m"], "max_m": meta["max_m"], "step_m": meta["step_m"]}
    doc.setdefault("checks", {})["heights"] = chk
    save_doc(doc, log)
    return back


# ---------------------------------------------------------------- 3. masks

NAIP_SOURCE = {
    "dataset": "USDA NAIP 2022, 0.6 m, four bands (red, green, blue, near infrared), flown 19 July 2022 "
               "(quarter quads wy_m_4311013_sw/nw and wy_m_4311012_*)",
    "via": "Microsoft Planetary Computer, collection `naip`; pipeline/terrain_cache/source/wyoming-survey/naip.tif",
    "licence": "public domain (USDA Farm Production and Conservation Business Center)",
}
CHM_SOURCE = {
    "dataset": "USGS 3DEP lidar point cloud WY_GrandTetonNP_D22 (flown 23 September 2022), as a 0.5 m height model "
               "(highest return less the 1 m DEM): pipeline/terrain_cache/source/wyoming-survey/chm-0.5m.tif",
    "licence": "public domain (U.S. Government work); credit: U.S. Geological Survey",
}
MASK_FILES = ("sage", "tracks", "grass", "gravel", "wet", "willow")


def _ss(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def _keep_components(m, min_cells):
    from scipy import ndimage as ndi
    lab, n = ndi.label(m)
    if n == 0:
        return m
    sz = ndi.sum(m, lab, range(1, n + 1))
    return np.isin(lab, 1 + np.flatnonzero(np.asarray(sz) >= min_cells))


def _line_score(th, half=30, K=24):
    """How much each cell lies on a straight bright line: for each of K bearings, the mean of `th` along a line
    `half` cells long ahead of the cell and the mean along one behind it; the smaller of the two (a line runs on
    through the cell; a lone bright spot does not), its best bearing, less the median over the bearings (a
    mottle that is bright every way scores nothing)."""
    import cv2
    stack = []
    for k in range(K):
        a = math.pi * k / K
        kf = np.zeros((2 * half + 1, 2 * half + 1), np.float32)
        kb = kf.copy()
        for s in np.linspace(1, half, 3 * half):
            kf[int(round(half + s * math.sin(a))), int(round(half + s * math.cos(a)))] = 1
            kb[int(round(half - s * math.sin(a))), int(round(half - s * math.cos(a)))] = 1
        f = cv2.filter2D(th, -1, kf / kf.sum(), borderType=cv2.BORDER_REFLECT)
        b = cv2.filter2D(th, -1, kb / kb.sum(), borderType=cv2.BORDER_REFLECT)
        stack.append(np.minimum(f, b))
    stack = np.stack(stack)
    return stack.max(0) - np.median(stack, 0)


def _long_thin(m, min_m):
    from skimage import measure
    lab = measure.label(m)
    keep = np.zeros(m.shape, bool)
    for r in measure.regionprops(lab):
        if r.axis_major_length * CELL >= min_m and r.eccentricity > 0.95:
            keep[lab == r.label] = True
    return keep


def _bridge(keep, weak, reach=24):
    """Carry each piece on along its own bearing (its points' principal axis) up to `reach` cells past either end,
    over cells of `weak`, so a trail NAIP shows broken comes back whole; a run of 6 cells off `weak` stops it."""
    from skimage import measure
    from skimage.draw import line
    out = keep.copy()
    H, W = keep.shape
    for r in measure.regionprops(measure.label(keep)):
        c = r.coords.astype(np.float64)
        mu = c.mean(0)
        u = np.linalg.svd(c - mu, full_matrices=False)[2][0]
        t = (c - mu) @ u
        for end, sgn in ((t.min(), -1), (t.max(), 1)):
            p0 = mu + u * end
            p1 = p0 + sgn * u * reach
            rr, cc = line(int(round(p0[0])), int(round(p0[1])), int(round(p1[0])), int(round(p1[1])))
            ok = (rr >= 0) & (rr < H) & (cc >= 0) & (cc < W)
            miss = 0
            for a, b in zip(rr[ok], cc[ok]):
                if weak[a, b]:
                    out[a, b] = True
                    miss = 0
                else:
                    miss += 1
                    if miss >= 6:
                        break
    return out


NAIP_LEAN_DEFAULT = (0.24, 0.055)


def naip_lean(rgbn, chm, log=print):
    """NAIP is not a true orthophoto: a tree's crown stands in it displaced from where the lidar has it, by an
    amount proportional to its height (relief displacement, radially from the camera's nadir). Fitted here: the
    shift of the height model's tall cells (8 to 14 m and 14 m and over) that best matches NAIP's near infrared over
    visible (high on crowns, low on shadow and ground), on the lattice, in 0.5 m steps; the lean is the shift over
    the cells' mean height, the two classes' mean. Returns (east, north) metres per metre of height and the fit."""
    R, G, B, NIR = rgbn
    nv = NIR / np.maximum((R + G + B) / 3, 1)
    f = (nv - nv.mean()) / nv.std()
    ch0 = np.nan_to_num(chm, nan=0.0)
    fit = []
    for lo, hi in ((8.0, 14.0), (14.0, 60.0)):
        sel = (ch0 >= lo) & (ch0 < hi)
        if sel.sum() < 500:
            continue
        M = sel.astype(np.float32)
        M = (M - M.mean()) / M.std()
        best = None
        for dr in range(-16, 17):
            Mr = np.roll(M, dr, 0)
            for dc in range(-16, 17):
                c = float((np.roll(Mr, dc, 1)[20:-20, 20:-20] * f[20:-20, 20:-20]).mean())
                if best is None or c > best[0]:
                    best = (c, dr, dc)
        hm = float(ch0[sel].mean())
        fit.append({"heights_m": [lo, hi], "mean_height_m": round(hm, 2), "shift_east_m": best[1] * CELL,
                    "shift_north_m": best[2] * CELL, "correlation": round(best[0], 3)})
    if not fit:
        return NAIP_LEAN_DEFAULT, {"fit": [], "note": "too few tall cells; the default lean"}
    k = (float(np.mean([x["shift_east_m"] / x["mean_height_m"] for x in fit])),
         float(np.mean([x["shift_north_m"] / x["mean_height_m"] for x in fit])))
    log(f"masks: NAIP's lean {k[0]:+.3f} m east, {k[1]:+.3f} m north per metre of height ({fit})")
    return k, {"east_per_m": round(k[0], 4), "north_per_m": round(k[1], 4), "fit": fit, "what": naip_lean.__doc__.replace("\n    ", " ")}


def naip_footprint(mask, ch0, lean):
    """Where the cells of `mask` (lattice) are seen in NAIP: each cell swept from its foot to its top's lean."""
    out = mask.copy()
    rr, cc = np.nonzero(mask)
    z = ch0[rr, cc]
    for f in (0.25, 0.5, 0.75, 1.0):
        r2 = np.clip(np.round(rr + f * lean[0] * z / CELL).astype(int), 0, mask.shape[0] - 1)
        c2 = np.clip(np.round(cc + f * lean[1] * z / CELL).astype(int), 0, mask.shape[1] - 1)
        out[r2, c2] = True
    return out


def lattice_inputs(sv: Survey = None):
    sv = sv or Survey()
    E, N = LAT.en()
    rgbn = sv.naip(E.ravel(), N.ravel()).reshape(4, LAT.H, LAT.W).astype(np.float32)
    chm = sv.chm(E.ravel(), N.ravel(), order=0).reshape(LAT.H, LAT.W).astype(np.float32)
    if np.isnan(rgbn).any():
        raise CreekError("NAIP has empty samples on the lattice")
    return rgbn, chm


SAGE_FLOOR = 0.5  # the share of the full stand on open ground where NAIP's mottle reads none (compute_masks)


def compute_masks(rgbn, chm, lean=NAIP_LEAN_DEFAULT, log=print):
    """Each 0..1 on the lattice; see `masks` for what each says."""
    from scipy import ndimage as ndi
    from skimage import measure, morphology
    from skimage.filters import apply_hysteresis_threshold
    R, G, B, NIR = rgbn
    vis = (R + G + B) / 3
    ndvi = (NIR - R) / (NIR + R + 1e-6)
    ndwi = (G - NIR) / (G + NIR + 1e-6)
    ch0 = np.nan_to_num(chm, nan=0.0)
    # wet: green over near infrared, bright, the creek's brown-green (blue under red: shadows are bluer), low
    w = (_ss(0.12, 0.22, ndwi) * _ss(80, 105, vis) * (1 - _ss(0.93, 0.99, B / np.maximum(R, 1))) * (ch0 < 1.0))
    core = _keep_components(ndi.binary_opening(w > 0.5), 16)
    # the creek's bed: broad bright bare ground and the water, closed over and filled, at least 1,500 m2
    bare_b = _ss(140, 165, vis) * (1 - _ss(0.03, 0.10, ndvi)) * (ch0 < 0.6)
    broad = ndi.binary_opening(bare_b > 0.5, structure=morphology.disk(3))
    corr = ndi.binary_fill_holes(_keep_components(ndi.binary_closing(broad | core, structure=morphology.disk(10)), 6000))
    core &= ndi.binary_dilation(corr, iterations=40)
    wet = w * ndi.binary_dilation(core, iterations=1)
    leaning = naip_footprint(ch0 > 1.5, ch0, lean)
    g_raw = _ss(125, 150, vis) * (1 - _ss(0.03, 0.10, ndvi))
    g_ok = (~ndi.binary_dilation(leaning, iterations=1)).astype(np.float32)  # under a leaning crown: from round it
    g_fill = ndi.gaussian_filter(g_raw * g_ok, 4.0) / np.maximum(ndi.gaussian_filter(g_ok, 4.0), 1e-6)
    gravel = np.where(g_ok > 0, g_raw, g_fill) * (ch0 < 0.6) * corr * (1 - wet)
    # willow and tall shrub: 0.8 to 4 m in the height model, in leaf, not the skirt of a tree over 5 m
    lab, n = ndi.label(ch0 >= 0.8)
    mx = ndi.maximum(ch0, lab, range(1, n + 1)) if n else np.zeros(0)
    in_tree = np.isin(lab, 1 + np.flatnonzero(np.asarray(mx) > 5.0))
    willow = ndi.binary_opening((ch0 >= 0.8) & (ch0 <= 4.0) & (ndvi > 0.05) & ~in_tree)
    willow = ndi.gaussian_filter(willow.astype(np.float32), 0.6)
    # trees, their shade (dark beside a crown), and what NAIP cannot see under them
    crown = ndi.binary_dilation(naip_footprint(ch0 > 1.5, ch0, lean), iterations=2)  # in NAIP's geometry
    bg = ndi.gaussian_filter(ndi.grey_closing(vis, size=(7, 7)), 1.0)
    dark = 1 - vis / np.maximum(bg, 1)
    shade = ndi.binary_dilation(ndi.binary_dilation(ch0 > 2.0, iterations=16) & (dark > 0.25), iterations=1)
    hidden = crown | shade
    # tracks: narrow bright lines on the open ground, by the two-sided line score, then long thin pieces only
    th = (vis - ndi.grey_opening(vis, size=(5, 5))).astype(np.float32)
    th[hidden | corr | (wet > 0.3)] = 0
    sc = _line_score(th)
    open_ = ~(hidden | corr | (wet > 0.3))
    hi, lo = np.percentile(sc[open_], 99.0), np.percentile(sc[open_], 96.5)
    m = apply_hysteresis_threshold(sc, lo, hi) & open_
    m &= ~ndi.binary_dilation(hidden | corr, iterations=6)  # bar edges and crown rims make short bright lines
    keep = _long_thin(m, 6.0)
    keep = _bridge(keep, sc > np.percentile(sc[open_], 90.0), reach=40) & open_
    keep = _long_thin(keep, 10.0)
    # one hoof path wide (his 023: a single path through the brush): the line's skeleton, widened to about 1.5 m
    from skimage.morphology import skeletonize
    keep = skeletonize(keep)
    tracks = ndi.gaussian_filter(ndi.binary_dilation(keep, iterations=1).astype(np.float32), 0.6) * open_
    tracks[:8], tracks[-8:], tracks[:, :8], tracks[:, -8:] = 0, 0, 0, 0  # the line filter's reflected border
    # bare ground off the bed (soft): bright and not green
    bare = _ss(145, 165, vis) * (1 - _ss(0.0, 0.08, ndvi)) * (1 - corr)
    # sage: the shrub-scale mottle of the open ground, greyer than lush grass; filled under crowns and shade
    hp = np.abs(vis - ndi.gaussian_filter(vis, 3.0))
    mottle = ndi.gaussian_filter(hp, 2.0) / np.maximum(ndi.gaussian_filter(vis, 6.0), 1)
    grey = 1 - _ss(1.12, 1.35, NIR / np.maximum(vis, 1))
    valid = (~hidden & ~corr & (wet < 0.3)).astype(np.float32)
    m_lo, m_hi = np.percentile(mottle[valid > 0], 10), np.percentile(mottle[valid > 0], 85)
    raw = _ss(m_lo, m_hi, mottle) * (0.55 + 0.45 * grey) * (1 - bare)
    num, den = ndi.gaussian_filter(raw * valid, 4.0), ndi.gaussian_filter(valid, 4.0)
    fill = np.where(den > 0.02, num / np.maximum(den, 1e-6), 0)
    sage_raw = np.where(valid > 0, ndi.gaussian_filter(raw, 1.0), fill)
    clear = (1 - gravel) * (1 - wet) * (1 - tracks) * (1 - corr * 0.85)
    canopy = ndi.gaussian_filter((ch0 > 2.0).astype(np.float32), 16.0)  # an 8 m neighbourhood's crown cover
    clear *= 1 - _ss(0.25, 0.6, canopy)  # a grove's floor is needles and shade, not sage
    # his 11 August frames on this flat (010, 023, 007) show the stand closed wherever the ground is open: the mottle
    # only says where it is thicker, so open ground carries at least half the full stand (E4b; it read 0.3 to 0.6 and
    # the island's flat came out as scattered bushes on bare earth)
    sage = (SAGE_FLOOR + (1 - SAGE_FLOOR) * np.clip(sage_raw / max(np.percentile(sage_raw[valid > 0], 90), 1e-6), 0, 1)) * clear
    grass = np.clip(1 - sage - bare - gravel - wet - tracks, 0, 1) * (1 - corr * 0.7)
    stats = {"mottle_calibration": [float(m_lo), float(m_hi)], "track_score_thresholds": [float(lo), float(hi)],
             "track_pieces": int(measure.label(keep).max()), "track_m2": float(keep.sum() * CELL ** 2)}
    log(f"masks: wet {float((wet > 0.5).sum()) * CELL ** 2:.0f} m2, gravel {float((gravel > 0.5).sum()) * CELL ** 2:.0f} m2, "
        f"willow {float((willow > 0.5).sum()) * CELL ** 2:.0f} m2, tracks {float((tracks > 0.5).sum()) * CELL ** 2:.0f} m2 "
        f"in {stats['track_pieces']} pieces")
    return {"sage": sage, "tracks": tracks, "grass": grass, "gravel": gravel, "wet": wet, "willow": willow,
            "_bed": corr, "_hidden": hidden, "_bare": bare}, stats


MASK_WHAT = {
    "sage": "sage cover 0..1: the shrub-scale mottle of the open ground in NAIP (0.6 m does not resolve a single bush), "
            "greyer than lush grass, scaled so the most mottled tenth of open ground reads 1 and none reads 0.5 (his "
            "11 August frames show the stand closed on all open ground); 0 on tracks, gravel, water "
            "and bare ground; under tree crowns (where NAIP shows them, leaning with height) and their shade, filled from "
            "the ground round them; faded out under a grove's closed canopy",
    "tracks": "tracks and trails 0..1: narrow bright lines on the open ground (a two-sided straight-line score on the "
              "white top-hat of NAIP brightness), pieces at least 10 m long and thin, thinned to their skeleton and "
              "widened to about 1.5 m (one hoof path)",
    "grass": "dry grass and meadow 0..1: what is left of the open ground when sage, bare ground, tracks, gravel and water "
             "are taken off (NAIP shows the July meadow green; his August frames show it straw)",
    "gravel": "gravel bar 0..1: bright, not green, under 0.6 m, inside the creek's bed (broad bright bare ground and the "
              "water, closed over at 10 m and filled, pieces over 1,500 m2); bars move year to year",
    "wet": "wet channel 0..1: NDWI (green over near infrared) over 0.12 to 0.22, bright, the water's brown-green (blue "
           "under red; tree shadows on gravel are bluer), pieces over 4 m2, near the bed; NAIP of 19 July 2022",
    "willow": "willow and tall shrub 0..1: the lidar height model 0.8 to 4 m, in leaf in NAIP (NDVI over 0.05), not the "
              "skirt of a tree over 5 m; the crowns themselves are in trees.bin",
}


def masks(args=None, log=print):
    rgbn, chm = lattice_inputs()
    lean, lean_doc = naip_lean(rgbn, chm, log)
    mk, stats = compute_masks(rgbn, chm, lean, log)
    stats['naip_lean'] = lean_doc
    doc = load_doc()
    sheets = doc.setdefault("sheets", {})
    for k in MASK_FILES:
        a = np.round(np.clip(mk[k], 0, 1) * 255).astype(np.uint8)
        sheets[k] = {**write_png(f"{k}.png", a, MASK_WHAT[k], log),
                     "values": "0..255 for 0..1", "lattice": "the creek lattice (row 0 west, column 0 south)",
                     "geo": LAT.geo()}
    doc["masks"] = {
        "sources": [NAIP_SOURCE, CHM_SOURCE],
        "dates": "NAIP 19 July 2022; lidar 23 September 2022; his photographs 11 August 2025. The creek's channels and "
                 "bars move with every spring flood, so the water and the gravel are where they were in July 2022, "
                 "not where he saw them",
        "partition": "on open ground sage + grass + tracks + gravel + wet + bare soil (not a sheet: the rest) is about 1; "
                     "willow and the trees stand on it",
        "stats": stats,
        "frame": str(MASKS_JPG.relative_to(REPO)),
    }
    save_doc(doc, log)
    draw_masks(rgbn, mk, log)
    return mk


def north_up(a):
    """A lattice array (row east, column north) as a picture with north up and east to the right."""
    return np.swapaxes(a, 0, 1)[::-1]


def draw_masks(rgbn, mk, log=print):
    P = 640
    panels = []
    rgb = np.clip(np.moveaxis(rgbn[:3], 0, -1), 0, 255).astype(np.uint8)
    panels.append(("NAIP, 19 July 2022", north_up(rgb)))
    over = rgb.astype(np.float32).copy()
    for k, col in (("grass", (210, 190, 90)), ("sage", (60, 120, 70)), ("gravel", (245, 245, 235)),
                   ("tracks", (255, 60, 40)), ("wet", (20, 110, 255)), ("willow", (255, 0, 255))):
        a = np.clip(mk[k], 0, 1)[..., None] * (0.75 if k in ("grass", "sage") else 0.9)
        over = over * (1 - a) + np.array(col, np.float32) * a
    panels.append(("all six over NAIP", north_up(over.astype(np.uint8))))
    cmap = {"sage": (90, 200, 110), "tracks": (255, 90, 60), "grass": (230, 200, 90), "gravel": (240, 240, 230),
            "wet": (40, 140, 255), "willow": (255, 60, 255)}
    for k in MASK_FILES:
        a = np.clip(mk[k], 0, 1)[..., None]
        img = (np.array([18, 18, 18], np.float32) * (1 - a) + np.array(cmap[k], np.float32) * a).astype(np.uint8)
        panels.append((f"{k}: " + MASK_WHAT[k].split(":")[0].split(" 0..1")[0], north_up(img)))
    cols, gut, head, cap = 4, 14, 80, 34
    rows = math.ceil(len(panels) / cols)
    ph = int(round(P * LAT.W / LAT.H))
    W = cols * P + (cols + 1) * gut
    H = head + rows * (ph + cap + gut) + 40
    sheet = Image.new("RGB", (W, H), (18, 18, 18))
    d = ImageDraw.Draw(sheet)
    ws._text(d, (gut, 14), "Spread Creek: the masks on the creek lattice (wide cut + 20 m), north up", 30, bold=True, stroke=0)
    ws._text(d, (gut, 52), f"east {GRID['west']:g} to {GRID['east']:g}, north {GRID['south']:g} to {GRID['north']:g} m from the "
             "gate; red line: the wide cut, yellow: the tight cut; 0.5 m sheets shown at about 0.72 m a pixel", 18,
             (200, 200, 200), stroke=0)
    v = ws.View(GRID["west"], GRID["north"], (GRID["east"] - GRID["west"]) / P, P, ph)
    for k, (label, img) in enumerate(panels):
        x0 = gut + (k % cols) * (P + gut)
        y0 = head + (k // cols) * (ph + cap + gut)
        im = Image.fromarray(img).resize((P, ph), Image.LANCZOS)
        dd = ImageDraw.Draw(im)
        for r, col in ((WIDE, (255, 80, 80)), (TIGHT, (255, 230, 0))):
            a0, b0 = v.px(r["west"], r["north"])
            a1, b1 = v.px(r["east"], r["south"])
            dd.rectangle([float(a0), float(b0), float(a1), float(b1)], outline=col, width=2)
        sheet.paste(im, (x0, y0 + cap))
        ws._text(d, (x0, y0 + 6), label, 20, bold=True, stroke=0)
    ws._scale_bar(d, v, gut + 20, H - 22, 100, [0, 50, 100], size=18)
    ws._fit_jpeg(sheet, MASKS_JPG, 1_950_000)


# ---------------------------------------------------------------- 4. trees

TREE_AREA = {"west": GRID["west"] - TREES_WEST, "east": GRID["east"], "south": GRID["south"], "north": GRID["north"]}
TREE_MIN_M = 1.5          # a crown's top at least this far above the bare earth
TREE_FIELDS = ("east", "north", "up", "height", "radius", "base", "class", "conf",
               "crown_east", "crown_north", "ndvi", "nir_vis", "returns")
TREE_CLASSES = ("conifer", "deciduous", "willow", "shrub")
WIN_RADII_M = (0.75, 1.0, 1.25, 1.5, 2.0, 2.5, 3.0, 3.5)


def win_radius(h):
    """The radius a top must be the highest within, by its height: 0.75 m for a shrub, 0.6 + 0.09 h for a tree
    (1.5 m at 10 m, 2.4 m at 20), at most 3.5 m."""
    return np.clip(0.6 + 0.09 * np.asarray(h), 0.75, 3.5)


def _chm_window(rect, pad=12):
    import rasterio
    from rasterio.windows import Window
    d = survey_doc("chm-0.5m.tif")
    to = ws.ToNative(d)
    ce, cn = np.array([rect["west"], rect["east"], rect["west"], rect["east"]]), \
        np.array([rect["north"], rect["north"], rect["south"], rect["south"]])
    c, r = to(ce, cn)
    c0, c1 = int(math.floor(c.min())) - pad, int(math.ceil(c.max())) + pad
    r0, r1 = int(math.floor(r.min())) - pad, int(math.ceil(r.max())) + pad
    with rasterio.open(SURVEY / "chm-0.5m.tif") as ds:
        a = ds.read(1, window=Window(c0, r0, c1 - c0, r1 - r0)).astype(np.float32)
        tf = ds.transform
    a[a <= ws.NODATA + 1] = np.nan
    return a, (c0, r0), tf, d


def _native_to_en(d, col, row):
    """Pixel (col, row) of a survey raster (corner origin) to the gate's east, north (ground at the gate's height)."""
    e = d["e"][0] + d["e"][1] * col + d["e"][2] * row
    n = d["n"][0] + d["n"][1] * col + d["n"][2] * row
    return e, n


def segment_crowns(ch):
    """Tops (a variable window by height) and their crowns (watershed on the smoothed height model)."""
    from scipy import ndimage as ndi
    from skimage.morphology import disk
    from skimage.segmentation import watershed
    h0 = np.nan_to_num(ch, nan=0.0)
    hs = ndi.gaussian_filter(h0, 1.0)
    cand = (hs == ndi.maximum_filter(hs, size=3)) & (hs >= TREE_MIN_M)
    need = win_radius(hs)
    ok = np.zeros_like(cand)
    for k, rad in enumerate(WIN_RADII_M):
        lo = WIN_RADII_M[k - 1] if k else 0.0
        sel = cand & (need > lo) & (need <= rad)
        if sel.any():
            mf = ndi.maximum_filter(hs, footprint=disk(int(round(rad / CELL))))
            ok |= sel & (hs >= mf)
    # one top per plateau
    lab, n = ndi.label(ok)
    tops = np.array(ndi.center_of_mass(ok, lab, range(1, n + 1))).round().astype(int) if n else np.zeros((0, 2), int)
    markers = np.zeros(h0.shape, np.int32)
    markers[tops[:, 0], tops[:, 1]] = np.arange(1, len(tops) + 1)
    mask = hs >= 0.8
    seg = watershed(-hs, markers, mask=mask)
    # trim each crown to its own height: cells under a quarter of its top (and under 0.8 m) are ground between
    top_h = np.zeros(len(tops) + 1, np.float32)
    top_h[1:] = hs[tops[:, 0], tops[:, 1]]
    seg[(seg > 0) & (h0 < np.maximum(0.8, 0.25 * top_h[seg]))] = 0
    # and to 2.2 times its window, so a basin cannot run along a hedge
    rr, cc = np.nonzero(seg)
    lbl = seg[rr, cc]
    far = np.hypot(rr - tops[lbl - 1, 0], cc - tops[lbl - 1, 1]) * CELL > 2.2 * win_radius(top_h[lbl]) + 1.0
    seg[rr[far], cc[far]] = 0
    return tops, seg, hs


def _laz_points(xmin, ymin, xmax, ymax, log=print):
    """Every kept return (noise and withheld dropped) of the park's lidar in a UTM box: x, y, z, class."""
    import laspy
    out = []
    for p in sorted((SURVEY / "raw" / "lpc" / "WY_GrandTetonNP_D22").glob("*.laz")):
        with laspy.open(p, laz_backend=laspy.LazBackend.Lazrs) as f:
            hd = f.header
            if hd.maxs[0] < xmin or hd.mins[0] > xmax or hd.maxs[1] < ymin or hd.mins[1] > ymax:
                continue
            for pts in f.chunk_iterator(6_000_000):
                x, y = np.asarray(pts.x), np.asarray(pts.y)
                cls = np.asarray(pts.classification)
                k = (x >= xmin) & (x <= xmax) & (y >= ymin) & (y <= ymax) & (cls != 7) & (cls != 18) \
                    & ~np.asarray(pts.withheld, bool)
                if k.any():
                    out.append(np.stack([x[k], y[k], np.asarray(pts.z)[k], cls[k].astype(np.float64)], 1))
            log(f"trees: read {p.name}")
    return np.concatenate(out) if out else np.zeros((0, 4))


def crown_table(log=print):
    import rasterio
    from scipy import ndimage as ndi
    from scipy.ndimage import map_coordinates
    ch, (c0, r0), tf, d = _chm_window(TREE_AREA)
    tops, seg, hs = segment_crowns(ch)
    n = len(tops)
    log(f"trees: {n} tops of {TREE_MIN_M} m or more in the window")
    idx = np.arange(1, n + 1)
    h0 = np.nan_to_num(ch, nan=0.0)
    area = ndi.sum(np.ones_like(h0), seg, idx) * CELL ** 2
    # the raw height at the top: the highest return cell within 1 m
    hmax = ndi.maximum(h0, seg, idx)
    com = np.array(ndi.center_of_mass(np.ones_like(h0), seg, idx))
    tc, tr_ = tops[:, 1] + c0 + 0.5, tops[:, 0] + r0 + 0.5
    e, nn = _native_to_en(d, tc, tr_)
    ce, cn = _native_to_en(d, com[:, 1] + c0 + 0.5, com[:, 0] + r0 + 0.5)
    # the upper crown's colour (cells over 60 % of the top: sunlit, not the skirt or its shadow)
    upper = (seg > 0) & (h0 >= 0.6 * np.r_[0, hmax][seg])
    rr, cc = np.nonzero(upper)
    ue, un = _native_to_en(d, cc + c0 + 0.5, rr + r0 + 0.5)
    sv = Survey()
    lean = (load_doc().get('masks', {}).get('stats', {}).get('naip_lean') or {})
    k = (lean.get('east_per_m', NAIP_LEAN_DEFAULT[0]), lean.get('north_per_m', NAIP_LEAN_DEFAULT[1]))
    zc = h0[rr, cc]
    R, G, B, NIR = sv.naip(ue + k[0] * zc, un + k[1] * zc)  # where NAIP shows that part of the crown
    lbl = seg[rr, cc]
    cnt = np.bincount(lbl, minlength=n + 1)[1:]
    mean = lambda v: np.bincount(lbl, weights=v, minlength=n + 1)[1:] / np.maximum(cnt, 1)
    vis = (R + G + B) / 3
    f_ndvi = mean((NIR - R) / (NIR + R + 1e-6))
    f_nirvis = mean(NIR / np.maximum(vis, 1))
    f_vis = mean(vis)
    # the ground under each top, and the lidar's returns in each crown (for its base)
    gh = sv.ground_h(e, nn, order=3)
    up = up_of(gh, e, nn, survey_doc("dem-1m.tif"))
    x0, y1 = tf * (c0, r0)
    x1, y0 = tf * (c0 + ch.shape[1], r0 + ch.shape[0])
    P = _laz_points(x0, y0, x1, y1, log)
    with rasterio.open(SURVEY / "dem-1m.tif") as ds:
        dt = ds.transform
        inv = ~dt
        pc, pr = inv * (P[:, 0], P[:, 1])
        dc0, dr0 = int(pc.min()) - 2, int(pr.min()) - 2
        dw, dh = int(pc.max()) - dc0 + 3, int(pr.max()) - dr0 + 3
        dem = ds.read(1, window=rasterio.windows.Window(dc0, dr0, dw, dh)).astype(np.float64)
    dem[dem <= ws.NODATA + 1] = np.nan
    hag = P[:, 2] - map_coordinates(dem, [pr - dr0 - 0.5, pc - dc0 - 0.5], order=1, cval=np.nan)
    inv2 = ~tf
    qc, qr = inv2 * (P[:, 0], P[:, 1])
    qc, qr = np.floor(qc).astype(int) - c0, np.floor(qr).astype(int) - r0
    okp = (qc >= 0) & (qc < seg.shape[1]) & (qr >= 0) & (qr < seg.shape[0]) & np.isfinite(hag)
    plbl = np.zeros(len(P), np.int64)
    plbl[okp] = seg[qr[okp], qc[okp]]
    veg = (plbl > 0) & (P[:, 3] != 2) & (hag > 0.3)
    base = np.full(n, np.nan)
    rets = np.bincount(plbl[plbl > 0], minlength=n + 1)[1:]
    order = np.argsort(plbl[veg], kind="stable")
    lv, hv = plbl[veg][order], hag[veg][order]
    starts = np.searchsorted(lv, idx)
    ends = np.searchsorted(lv, idx, side="right")
    for k in range(n):
        if ends[k] - starts[k] >= 8:
            base[k] = np.percentile(hv[starts[k]:ends[k]], 5)
    radius = np.sqrt(area / math.pi)
    # how pointed the top is: the fall of the crown 1.0 to 1.5 m out from the top, over its height
    rr, cc = np.nonzero(seg)
    lbl = seg[rr, cc]
    dist = np.hypot(rr - tops[lbl - 1, 0], cc - tops[lbl - 1, 1]) * CELL
    ring = (dist >= 1.0) & (dist <= 1.5)
    rs = np.bincount(lbl[ring], weights=h0[rr[ring], cc[ring]], minlength=n + 1)[1:]
    rk = np.bincount(lbl[ring], minlength=n + 1)[1:]
    drop = np.where(rk > 0, (hmax - rs / np.maximum(rk, 1)) / hmax, 0.0)
    log(f"trees: {len(P):,} returns read; {int(np.isfinite(base).sum())} crowns with eight or more vegetation returns")
    return {"east": e, "north": nn, "up": up, "height": hmax, "radius": radius, "base": base,
            "crown_east": ce, "crown_north": cn, "ndvi": f_ndvi, "nir_vis": f_nirvis, "vis": f_vis,
            "nir": f_nirvis * f_vis, "drop": drop, "returns": rets.astype(np.float64), "area": area}, (seg, tops, c0, r0, d)


def classify(T):
    """conifer 0, deciduous 1, willow 2, shrub 3, and a confidence 0..1 from the margin of the rule.

    Over 4 m: the deciduous score s = (NIR - 160) / 20 + (NIR / visible - 1.5) / 0.15 - (fall - 0.12) / 0.08
    - (height / radius - 5.5) / 2 (NAIP over the upper crown where NAIP shows it, leaning with height; `fall` how
    pointed the top is): s > 0 deciduous (bright in near infrared, a soft top, a broad crown), else conifer (dark,
    pointed, narrow). Under 4 m: leafy and bright (NIR at least 160,
    NIR / visible at least 1.4) willow; dark and pointed (NIR under 150, fall at least 0.15) a young conifer; else
    shrub. The confidence is |s| / 2 (over 4 m) or the distance from the leafy thresholds (under), clipped to 1."""
    h, nir, nv, drop = T["height"], T["nir"], T["nir_vis"], T["drop"]
    cls = np.zeros(len(h), np.int32)
    conf = np.zeros(len(h))
    tall = h >= 4.0
    hr = h / np.maximum(T["radius"], 0.25)
    s = (nir - 160) / 20 + (nv - 1.5) / 0.15 - (drop - 0.12) / 0.08 - (hr - 5.5) / 2
    cls[tall] = np.where(s[tall] > 0, 1, 0)
    conf[tall] = np.clip(np.abs(s[tall]) / 2, 0, 1)
    low = ~tall
    leafy = (nir >= 160) & (nv >= 1.4)
    young = (nir < 150) & (drop >= 0.15)
    cls[low & leafy] = 2
    cls[low & ~leafy & young] = 0
    cls[low & ~leafy & ~young] = 3
    m = np.minimum(np.abs(nir - 160) / 20, np.abs(nv - 1.4) / 0.15)
    conf[low] = np.clip(m[low], 0, 1)
    return cls, conf


def trees(args=None, log=print):
    from scipy import ndimage as ndi
    T, (seg, tops, c0, r0, d) = crown_table(log)
    cls, conf = classify(T)
    T["class"], T["conf"] = cls.astype(np.float64), conf
    base = T["base"].copy()
    fallback = {0: 0.1, 1: 0.3, 2: 0.0, 3: 0.0}
    nob = ~np.isfinite(base)
    for k, f in fallback.items():
        base[nob & (cls == k)] = f * T["height"][nob & (cls == k)]
    T["base"] = np.clip(base, 0, 0.9 * T["height"])
    order = np.lexsort((T["north"], T["east"]))
    a = np.stack([T[f][order] for f in TREE_FIELDS], 1).astype("<f4")
    data = a.tobytes()
    _write(OUT / "trees.bin", data, log)
    # checks: isolated trees in the open (a height-model blob over 3 m on its own) should be one crown each
    ch, _, _, _ = _chm_window(TREE_AREA)
    blob, nb = ndi.label(np.nan_to_num(ch) >= 3.0)
    tops_in = np.bincount(blob[tops[:, 0], tops[:, 1]], minlength=nb + 1)[1:]
    sizes = np.bincount(blob.ravel(), minlength=nb + 1)[1:] * CELL ** 2
    small = (sizes >= 2) & (sizes <= 40)
    one = int((tops_in[small] == 1).sum())
    none_ = int((tops_in[small] == 0).sum())
    many = int((tops_in[small] > 1).sum())
    cover = float(((seg > 0) & (np.nan_to_num(ch) >= 3.0)).sum() / max(1, (np.nan_to_num(ch) >= 3.0).sum()))
    inside = (T["east"] >= WIDE["west"]) & (T["east"] <= WIDE["east"]) & (T["north"] >= WIDE["south"]) & (T["north"] <= WIDE["north"])
    inside_t = (T["east"] >= TIGHT["west"]) & (T["east"] <= TIGHT["east"]) & (T["north"] >= TIGHT["south"]) & (T["north"] <= TIGHT["north"])
    counts = lambda m: {c: int(((cls == k) & m).sum()) for k, c in enumerate(TREE_CLASSES)}
    doc = load_doc()
    doc["trees"] = {
        "file": "trees.bin", "url": URL_BASE + "trees.bin", "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest(),
        "count": int(len(order)), "fields": list(TREE_FIELDS), "encoding": "float32 little-endian, one row of the fields per crown, sorted by east then north",
        "field_what": {
            "east, north": "the top's place in the gate's frame (m); the stem stands there",
            "up": "the bare earth at the top's place, `up` in the gate's frame (the same datum as ground.bin; read from the DEM so it holds off the lattice too)",
            "height": "the top above the bare earth (m): the highest 0.5 m height-model cell in the crown",
            "radius": "the crown's radius (m) from its area: sqrt(area / pi), the watershed basin trimmed to cells over a quarter of the top",
            "base": "the crown's base above the bare earth (m): the 5th percentile of the lidar's non-ground returns over 0.3 m in the crown "
                    "(where fewer than eight, a fraction of the height by class: conifer 0.1, deciduous 0.3, willow and shrub 0)",
            "class": "0 conifer, 1 deciduous, 2 willow, 3 shrub (see rule)",
            "conf": "0..1, the class rule's margin",
            "crown_east, crown_north": "the crown's centroid (a leaning or one-sided crown stands off its top)",
            "ndvi, nir_vis": "NAIP over the upper crown: (NIR - red) / (NIR + red), NIR over the mean of red, green and blue",
            "returns": "lidar returns in the crown"},
        "area_en": TREE_AREA,
        "area_what": "the creek lattice (the wide cut plus 20 m) and 150 m more to the west, where the far edge looks into the grove",
        "method": ("tops: the 0.5 m height model (lidar flown 23 September 2022) smoothed by a 0.5 m Gaussian; a top is the highest point "
                   f"within a radius by its height ({win_radius.__doc__.split(':', 1)[1].strip()}), at least {TREE_MIN_M} m; crowns: "
                   "watershed of the smoothed model from the tops over cells of 0.8 m or more, each trimmed to a quarter of its top and to "
                   "2.2 times its window"),
        "rule": classify.__doc__.split("\n\n", 1)[1].replace("\n    ", " ").strip(),
        "counts": {"all": counts(np.ones(len(cls), bool)), "in_wide": counts(inside), "in_tight": counts(inside_t)},
        "heights_m_percentiles_10_50_90": {c: [round(float(x), 1) for x in np.percentile(T["height"][cls == k], [10, 50, 90])]
                                            for k, c in enumerate(TREE_CLASSES) if (cls == k).any()},
        "checks": {
            "isolated_blobs_2_to_40_m2_over_3_m": {"one_top": one, "no_top": none_, "more_than_one": many,
                                                   "what": "height-model blobs over 3 m standing alone (2 to 40 m2): a lone tree in the "
                                                           "sage should be exactly one crown"},
            "height_model_over_3_m_inside_a_crown": round(cover, 3),
            "mean_confidence_by_class": {c: round(float(conf[cls == k].mean()), 2) for k, c in enumerate(TREE_CLASSES) if (cls == k).any()},
            "low_confidence_under_0.25": int((conf < 0.25).sum()),
            "how_sure": ("positions and heights are measured (the lidar's 15 returns a square metre); crowns in the open are one to "
                         "one with the height model's blobs (above); in the closed grove the watershed splits and joins crowns "
                         "it cannot tell apart. The class has no reference: by eye on NAIP and colour infrared the grove band in "
                         "the west is a bright, soft-topped deciduous stand and the scattered dark, long-shadowed trees on the "
                         "flat and the bars are conifers, and the rule follows that; species (aspen or cottonwood; spruce, fir or "
                         "lodgepole) are not told apart"),
        },
        "sources": [CHM_SOURCE, NAIP_SOURCE],
    }
    save_doc(doc, log)
    log(f"trees: {len(order)} crowns: {doc['trees']['counts']['all']}; in the wide cut {doc['trees']['counts']['in_wide']}; "
        f"isolated blobs one/none/many {one}/{none_}/{many}")
    draw_extent(Survey(), flat_eyes(), log)
    return T


# ---------------------------------------------------------------- 5. water

NWIS_DV = ("https://waterservices.usgs.gov/nwis/dv/?format=json&sites={site}&parameterCd=00060&statCd=00003"
           "&startDT=1917-01-01&endDT=2025-12-31")
NWIS_SITE = "https://waterservices.usgs.gov/nwis/site/?format=rdb&sites=13012500,13011500&siteOutput=expanded"
SPREAD, PACIFIC = "13012500", "13011500"
DAY = "2025-08-11"
CFS = 0.028316846592  # m3/s
MANNING_N = 0.035     # a gravel braid's roughness, for the depth check only


def _fetch(url, path: Path, log=print):
    if path.exists():
        return path.read_bytes()
    req = urllib.request.Request(url, headers={"User-Agent": "jackriddle-personal-site-pipeline/1.0 (wyoming_creek)"})
    with urllib.request.urlopen(req, timeout=180) as r:
        data = r.read()
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)
    (path.parent / (path.name + ".fetched.json")).write_text(json.dumps(
        {"url": url, "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest(),
         "fetched": datetime.now(timezone.utc).isoformat(timespec="seconds")}, indent=1) + "\n")
    log(f"water: fetched {url} ({len(data):,} bytes)")
    return data


def _daily(site, log=print):
    d = json.loads(_fetch(NWIS_DV.format(site=site), CACHE / f"nwis-dv-{site}.json", log))
    ts = d["value"]["timeSeries"][0]
    vals = {x["dateTime"][:10]: (float(x["value"]), x.get("qualifiers") or []) for x in ts["values"][0]["value"]
            if float(x["value"]) >= 0}
    return ts["sourceInfo"]["siteName"], vals


def discharge_record(log=print):
    """Spread Creek's flow on 11 August 2025, modelled; the derivation in numbers."""
    s_name, S = _daily(SPREAD, log)
    p_name, P = _daily(PACIFIC, log)
    rdb = _fetch(NWIS_SITE, CACHE / "nwis-sites.rdb", log).decode()
    rows = [l.split("\t") for l in rdb.splitlines() if l and not l.startswith("#")]
    sites = {r[1]: dict(zip(rows[0], r)) for r in rows[2:]}
    area = {k: float(sites[k]["drain_area_va"]) for k in (SPREAD, PACIFIC)}
    contrib = {k: float(sites[k]["contrib_drain_area_va"]) for k in (SPREAD, PACIFIC)}
    s_aug = {k: q for k, (q, _) in S.items() if k[5:7] == "08"}
    p_aug = {k: q for k, (q, _) in P.items() if k[5:7] == "08"}
    s_years = sorted({k[:4] for k in s_aug})
    s_mean = float(np.mean(list(s_aug.values())))
    p_mean = float(np.mean(list(p_aug.values())))
    p_conc = float(np.mean([q for k, q in p_aug.items() if k[:4] in s_years]))
    if DAY not in P:
        raise CreekError(f"Pacific Creek has no daily value for {DAY}")
    p_day, p_q = P[DAY]
    briefed = s_mean * p_day / p_mean
    conc = p_day * s_mean / p_conc
    by_area = p_day * area[SPREAD] / area[PACIFIC]
    return {
        "name": "Spread Creek's discharge on 11 August 2025 (MODELLED: the creek has had no gauge since 1993)",
        "discharge_cfs": round(conc, 1), "discharge_m3s": round(conc * CFS, 3),
        "derivation": (f"Spread Creek near Moran (USGS {SPREAD}) has daily flows for {len(s_aug)} August days, all in "
                       f"{' and '.join(s_years)}: mean {s_mean:.1f} cfs. Pacific Creek at Moran (USGS {PACIFIC}), the "
                       f"next drainage north, has daily flows for those same Augusts (mean {p_conc:.1f} cfs) and on "
                       f"{DAY} ({p_day:g} cfs, approval {','.join(p_q) or 'none'}). The two creeks' ratio in the same "
                       f"Augusts, {s_mean / p_conc:.3f}, times Pacific Creek's flow that day: {p_day:g} x {s_mean:.1f} / "
                       f"{p_conc:.1f} = {conc:.1f} cfs = {conc * CFS:.3f} m3/s."),
        "as_briefed": {
            "discharge_cfs": round(briefed, 1), "discharge_m3s": round(briefed * CFS, 3),
            "formula": (f"Spread's August mean over Pacific's own long-term August mean ({len(p_aug)} days in "
                        f"{len({k[:4] for k in p_aug})} Augusts, 1917 to 2025: {p_mean:.1f} cfs), times Pacific's "
                        f"{p_day:g} cfs: {s_mean:.1f} x {p_day:g} / {p_mean:.1f} = {briefed:.1f} cfs"),
            "why_not_used": (f"Spread's only Augusts (1917, 1918) were wet ones: Pacific ran {p_conc:.0f} cfs in them "
                             f"against its long-term {p_mean:.0f}. Dividing by the long-term mean carries that wet "
                             f"year into 2025 and gives Spread {briefed / p_day:.2f} of Pacific's flow; the same "
                             f"Augusts give {s_mean / p_conc:.2f}, and the drainage areas "
                             f"{area[SPREAD] / area[PACIFIC]:.2f} ({area[SPREAD]:g} over {area[PACIFIC]:g} square miles; "
                             f"contributing {contrib[SPREAD]:g} over {contrib[PACIFIC]:g}: "
                             f"{contrib[SPREAD] / contrib[PACIFIC]:.2f})"),
        },
        "cross_check_by_drainage_area_cfs": round(by_area, 1),
        "same_rule_on_the_survey_days": {
            k: {"pacific_cfs": P[k][0], "spread_modelled_cfs": round(P[k][0] * s_mean / p_conc, 1),
                "spread_modelled_m3s": round(P[k][0] * s_mean / p_conc * CFS, 3), "what": w}
            for k, w in (("2022-07-19", "NAIP, where the water threads are drawn from"),
                         ("2022-09-23", "the lidar flight, whose ground the bed is cut from")) if k in P},
        "inputs": {
            SPREAD: {"name": s_name, "august_days": len(s_aug), "august_years": s_years, "august_mean_cfs": round(s_mean, 2),
                     "aug_11_cfs": {y: S.get(f"{y}-08-11", (None,))[0] for y in s_years},
                     "record": f"{min(S)} to {max(S)}, {len(S)} days", "drainage_mi2": area[SPREAD],
                     "where": "the gauge stood about 330 m north-north-east of the ranch gate, at the old highway crossing"},
            PACIFIC: {"name": p_name, "august_days": len(p_aug), "august_mean_cfs_all": round(p_mean, 2),
                      "august_mean_cfs_same_years_as_spread": round(p_conc, 2), DAY: p_day, "approval": p_q,
                      "drainage_mi2": area[PACIFIC]},
        },
        "sources": [f"USGS NWIS daily values, discharge (00060, daily mean), sites {SPREAD} and {PACIFIC}: "
                    f"{NWIS_DV.format(site='<site>')}; site data {NWIS_SITE}; public domain (U.S. Geological Survey); "
                    "cached in pipeline/terrain_cache/source/wyoming-creek/"],
    }


def _structure_axis(m, s_in=1.5, s_out=4.0):
    """The local axis of a channel (unit east, north per lattice cell) from the structure tensor of its mask."""
    from scipy import ndimage as ndi
    a = ndi.gaussian_filter(m.astype(np.float32), s_in / CELL)
    ge = ndi.sobel(a, 0)  # rows run east
    gn = ndi.sobel(a, 1)
    J11 = ndi.gaussian_filter(ge * ge, s_out / CELL)
    J22 = ndi.gaussian_filter(gn * gn, s_out / CELL)
    J12 = ndi.gaussian_filter(ge * gn, s_out / CELL)
    # the gradient's dominant direction is across the channel; the axis is perpendicular to it
    th = 0.5 * np.arctan2(2 * J12, J11 - J22)
    coh = np.sqrt((J11 - J22) ** 2 + 4 * J12 ** 2) / np.maximum(J11 + J22, 1e-9)
    return -np.sin(th), np.cos(th), coh


def _edge_spans(wet_line, coord):
    """Runs of wet samples along an edge: [[from, to], ...] in the edge's coordinate, metres."""
    spans, start = [], None
    for k, w in enumerate(list(wet_line) + [False]):
        if w and start is None:
            start = k
        if not w and start is not None:
            spans.append([float(coord[start]), float(coord[k - 1])])
            start = None
    return spans


def _transect_wet(e_line, n_from, n_to, sv: Survey):
    """Wetted samples along a north-south line of NAIP by the masks' wet rule (no bed test): the creek's whole
    braid band where it crosses an edge, inside the cut and beyond it."""
    n = np.arange(n_from, n_to + 1e-9, CELL)
    e = np.full_like(n, e_line)
    R, G, B, NIR = sv.naip(e, n)
    vis = (R + G + B) / 3
    ndwi = (G - NIR) / (G + NIR + 1e-6)
    w = _ss(0.12, 0.22, ndwi) * _ss(80, 105, vis) * (1 - _ss(0.93, 0.99, B / np.maximum(R, 1)))
    return n, w > 0.5


def water(args=None, log=print):
    from scipy import ndimage as ndi
    from skimage.morphology import skeletonize
    rec = discharge_record(log)
    gmeta, ground = read_heights("ground")
    wet_soft = read_png("wet.png").astype(np.float32) / 255
    wet = _keep_components(wet_soft > 0.5, 160)  # threads of 40 m2 or more: the creek, not a stray pool or shadow
    # where the water stands: the lowest ground within 2 m among the wet cells, smoothed over them (2 m)
    BIG = 1e6
    gw = np.where(wet, ground, BIG)
    low = ndi.minimum_filter(gw, footprint=np.hypot(*np.mgrid[-4:5, -4:5]) <= 4)
    low = np.where(wet & (low < BIG / 2), low, 0.0)
    wf = wet.astype(np.float64)
    surf = ndi.gaussian_filter(low * wf, 2.0 / CELL) / np.maximum(ndi.gaussian_filter(wf, 2.0 / CELL), 1e-9)
    # depth (MODELLED): a parabola across each thread, its centre depth from the thread's width
    dist = ndi.distance_transform_edt(wet) * CELL
    skel = skeletonize(wet)
    _, (ir, ic) = ndi.distance_transform_edt(~skel, return_indices=True)
    hw = np.maximum(dist[ir, ic], CELL)
    width = 2 * hw
    d_c = np.clip(0.09 * np.sqrt(width), 0.10, 0.50)
    depth = np.where(wet, np.maximum(d_c * (1 - (1 - np.clip(dist / hw, 0, 1)) ** 2), 0.02), 0.0)
    bed = np.where(wet, surf - depth, ground)
    surface = np.where(wet, surf, bed)
    log(f"water: {float(wet.sum()) * CELL ** 2:.0f} m2 wet; thread widths {np.percentile(width[skel], [10, 50, 90]).round(1)} m; "
        f"centre depths {np.percentile(d_c[skel], [10, 50, 90]).round(2)} m")
    diff = (ground - surf)[wet]
    # the domain: the water inside the wide cut, padded 6 m, on the lattice, inside the cut
    r0, r1, c0, c1 = LAT.window(WIDE)
    inside = np.zeros_like(wet)
    inside[r0:r1 + 1, c0:c1 + 1] = wet[r0:r1 + 1, c0:c1 + 1]
    rr, cc = np.nonzero(inside)
    pad = 6.0
    E, N = LAT.en()
    dom = {"west": max(WIDE["west"], math.floor((E[rr, 0].min() - pad) / CELL) * CELL),
           "east": min(WIDE["east"], math.ceil((E[rr, 0].max() + pad) / CELL) * CELL),
           "south": max(WIDE["south"], math.floor((N[0, cc].min() - pad) / CELL) * CELL),
           "north": min(WIDE["north"], math.ceil((N[0, cc].max() + pad) / CELL) * CELL)}
    dom = {k: float(v) for k, v in dom.items()}
    in_tight = (TIGHT["west"] <= dom["west"] and dom["east"] <= TIGHT["east"] and TIGHT["south"] <= dom["south"]
                and dom["north"] <= TIGHT["north"])
    if not in_tight:
        log("water: the channel's domain runs outside the tight cut")
    sub = Lattice(dom)
    a0, a1, b0, b1 = LAT.window(dom)
    win = (slice(a0, a1 + 1), slice(b0, b1 + 1))
    # flow: along each thread's axis, pointed down the valley (the ground's fall at 15 m)
    ax_e, ax_n, coh = _structure_axis(wet)
    g15 = ndi.gaussian_filter(ground, 15.0 / CELL)
    fe, fn = -np.gradient(g15, CELL, axis=0), -np.gradient(g15, CELL, axis=1)
    sgn = np.sign(ax_e * fe + ax_n * fn)
    sgn[sgn == 0] = 1
    vmag = np.hypot(fe, fn)
    use_axis = coh > 0.3
    ue = np.where(use_axis, ax_e * sgn, fe / np.maximum(vmag, 1e-9))
    un = np.where(use_axis, ax_n * sgn, fn / np.maximum(vmag, 1e-9))
    slope = float(np.median(vmag[wet]))
    bearing = float(np.degrees(np.arctan2(np.median(ue[wet]), np.median(un[wet]))) % 360)
    flow = np.zeros((sub.H, sub.W, 3), np.uint8)
    flow[..., 0] = np.round(128 + 127 * ue[win]).astype(np.uint8)
    flow[..., 1] = np.round(128 + 127 * un[win]).astype(np.uint8)
    flow[..., 2] = np.round(np.clip(depth[win] / 0.5, 0, 1) * 255).astype(np.uint8)
    # inflow and outflow, for each cut: where the threads cross its edges, and which edge stands higher
    sv = Survey()
    cuts = {}
    for name, cut in (("wide", WIDE), ("tight", TIGHT)):
        q0, q1, p0, p1 = LAT.window(cut)
        e0c, n0c = centre(cut)
        edges = {  # (wet, surface, coordinate along the edge, world edge, world axis along it, world offset)
            "east": (wet[q1, p0:p1 + 1], surf[q1, p0:p1 + 1], N[0, p0:p1 + 1], "+z", "x", n0c),
            "north": (wet[q0:q1 + 1, p1], surf[q0:q1 + 1, p1], E[q0:q1 + 1, 0], "+x", "z", e0c),
            "west": (wet[q0, p0:p1 + 1], surf[q0, p0:p1 + 1], N[0, p0:p1 + 1], "-z", "x", n0c),
            "south": (wet[q0:q1 + 1, p0], surf[q0:q1 + 1, p0], E[q0:q1 + 1, 0], "-x", "z", e0c),
        }
        crossing = {k: v for k, v in edges.items() if v[0].any()}
        if len(crossing) < 2:
            if name == "wide":
                raise CreekError(f"the threads cross {len(crossing)} edge(s) of the {name} cut")
            cuts[name] = {"no_water": True, "edges_crossed": sorted(crossing),
                          "what": "the threads do not cross two edges of this cut: no water is drawn on it"}
            log(f"water: {name}: the threads cross {len(crossing)} edge(s): no water")
            continue
        level = {k: float(v[1][v[0]].mean()) for k, v in crossing.items()}
        e_in, e_out = max(level, key=level.get), min(level, key=level.get)
        w_in, _, co_in, wedge_in, wax_in, off_in = crossing[e_in]
        spans_en = _edge_spans(w_in, co_in)
        # the share of the creek entering here: this edge's wetted length over the braid band's whole wetted
        # length along the same line, 150 m past the cut both ways
        if e_in in ("east", "west"):
            nn_, ww_ = _transect_wet(cut[e_in], cut["south"] - 150, cut["north"] + 150, sv)
            inside_len = float(ww_[(nn_ >= cut["south"]) & (nn_ <= cut["north"])].sum() * CELL)
            total_len = float(ww_.sum() * CELL)
        else:
            inside_len = total_len = float(w_in.sum() * CELL)
        share = inside_len / max(total_len, 1e-9)
        q_in = rec["discharge_m3s"] * share
        a_, b_ = min(s[0] for s in spans_en), max(s[1] for s in spans_en)
        cuts[name] = {
            "domain_world": world_rect(dom, cut), "domain_world_what": "[x0, z0, x1, z1], metres in this cut's world",
            "inflow": {"edge": e_in, "world_edge": wedge_in, "span_en": [a_, b_], "span_world": [a_ - off_in, b_ - off_in],
                       "span_what": f"along the edge: gate {'north' if wax_in == 'x' else 'east'} (span_en) and world {wax_in} (span_world)",
                       "threads_en": spans_en, "discharge_m3s": round(q_in, 4), "share_of_creek": round(share, 3),
                       "share_what": (f"the wetted length the threads cross this edge with ({inside_len:.1f} m) over the "
                                      f"braid band's whole wetted length on the same line, 150 m past the cut both ways "
                                      f"({total_len:.1f} m; NAIP, 19 July 2022): the rest of the creek passes outside the slab")},
            "outflow": {"edge": e_out, "world_edge": crossing[e_out][3],
                        "threads_en": _edge_spans(crossing[e_out][0], crossing[e_out][2])},
            "levels_by_edge_m": {k: round(v, 3) for k, v in level.items()},
        }
        log(f"water: {name}: in through the {e_in} edge ({len(spans_en)} threads, {share:.2f} of the creek's wetted "
            f"length there: {q_in:.3f} m3/s), out through the {e_out} edge; levels {cuts[name]['levels_by_edge_m']}")
    # the Manning check of the modelled depths: what they would carry across the wide cut's inflow edge
    q0, q1, p0, p1 = LAT.window(WIDE)
    in_edge = cuts["wide"]["inflow"]["edge"]
    d_edge = {"east": depth[q1, p0:p1 + 1], "north": depth[q0:q1 + 1, p1], "west": depth[q0, p0:p1 + 1],
              "south": depth[q0:q1 + 1, p0]}[in_edge]
    manning = float(np.sum((1 / MANNING_N) * d_edge ** (5 / 3) * math.sqrt(max(slope, 1e-6)) * CELL))
    # The first state carries the modelled flow (the core, October 8: a state carrying July 2022's flow would drain
    # for minutes at load and show as a flood receding). The July surface is drawn down uniformly over the cut bed,
    # by bisection, until Manning's discharge across the wide cut's inflow edge equals its modelled inflow; the bed
    # (the channels' shape) is unchanged, so the threads narrow and the thinnest run dry, as a low creek's do.
    target = cuts["wide"]["inflow"]["discharge_m3s"]
    sqrt_s = math.sqrt(max(slope, 1e-6))

    def q_at(dd):
        return float(np.sum((1 / MANNING_N) * np.maximum(d_edge - dd, 0.0) ** (5 / 3) * sqrt_s * CELL))

    draw = 0.0
    if q_at(0.0) > target:
        lo, hi = 0.0, float(d_edge.max())
        for _ in range(60):
            mid = 0.5 * (lo + hi)
            lo, hi = (mid, hi) if q_at(mid) > target else (lo, mid)
        draw = 0.5 * (lo + hi)
    depth1 = np.where(wet, np.maximum(depth - draw, 0.0), 0.0)
    wet1 = depth1 > 0.005
    surface = np.where(wet1, surf - draw, bed)
    flow[..., 2] = np.round(np.clip(depth1[win] / 0.5, 0, 1) * 255).astype(np.uint8)
    manning1 = q_at(draw)
    log(f"water: first state drawn down {draw:.3f} m to carry {target:.3f} m3/s across the inflow edge "
        f"(Manning {manning1:.3f}); wet {float(wet1.sum()) * CELL ** 2:.0f} m2 of the July {float(wet.sum()) * CELL ** 2:.0f}")
    stand = ["The water's depth is MODELLED: 0.1 to 0.5 m at a thread's centre from its width (0.09 sqrt(width), a "
             "braided gravel channel's hydraulic geometry), a parabola across it; nothing measured it.",
             "The threads are where NAIP saw water on 19 July 2022; Jack rode there on 11 August 2025 and the channels move "
             "with every spring flood."]
    bmeta, _ = write_heights("bed", bed, LAT,
                             says="the island's bed: ground.bin with the July 2022 threads cut down by their modelled depth",
                             sources=[DEM_SOURCE, NAIP_SOURCE], stand_ins=stand, log=log)
    smeta, _ = write_heights("surface0", surface[win], sub,
                             says="the still water surface over the channel's domain, the water's first state: the lowest "
                                  "ground within 2 m among the wet cells, smoothed over them (2 m); dry cells carry the bed "
                                  "(depth 0)", sources=[DEM_SOURCE, NAIP_SOURCE], stand_ins=stand, log=log)
    cmeta, _ = write_heights("channel-bed", bed[win], sub,
                             says="bed.bin over the channel's domain only, on the same lattice (for the water's solver)",
                             sources=[DEM_SOURCE, NAIP_SOURCE], stand_ins=stand, log=log)
    fdoc = write_png("flow.png", flow, "over the channel's domain (surface0's lattice, row 0 west, column 0 south): R = 128 "
                     "+ 127 * east, G = 128 + 127 * north of the flow's unit direction (world +z, +x), B = the modelled depth "
                     "over 0.5 m (0 dry)", log)
    doc = load_doc()
    sheets = doc.setdefault("sheets", {})
    for key, meta in (("bed", bmeta), ("surface0", smeta), ("channel_bed", cmeta)):
        sheets[key] = {"file": f"{meta['bin'][:-4]}.json", "url": URL_BASE + f"{meta['bin'][:-4]}.json", "bin": meta["bin"],
                       "bytes": meta["bin_bytes"], "says": meta["says"], "rect_en": meta["rect_en_m"],
                       "width": meta["width"], "height": meta["height"], "min_m": meta["min_m"], "max_m": meta["max_m"],
                       "format": "the engine's heightfield (pipeline/island_heights.py)"}
    sheets["bed"]["island_heightfield"] = ("yes: the island's ground is this (ISLANDS.md 9: the raster is the bed, water "
                                           "included); ground.bin is the lidar's surface as surveyed")
    sheets["flow"] = {**fdoc, "geo": sub.geo()}
    doc["water"] = {
        "record": rec,
        "domain_en": dom,
        "domain_lattice": {"rows": [a0, a1], "cols": [b0, b1], "cell_m": CELL},
        "domain_what": ("the July 2022 threads inside the wide cut, padded 6 m; " +
                        ("the same rectangle serves the tight cut (the threads lie in the corner the two cuts share). " if in_tight else "") +
                        "It is smaller than the 420 x 80 m strip the core expected: the creek crosses the slab's north-east "
                        "corner at about 28 degrees"),
        "grid": [sub.W, sub.H],
        "grid_what": "[nx along world x (north), nz along world z (east)]: samples at 0.5 m, on the border (surface0.json)",
        "cuts": cuts,
        "flow": {"bearing_deg": round(bearing, 1), "valley_slope": round(slope, 4),
                 "what": ("each wet cell's direction is its thread's axis (the structure tensor of the wet mask, coherence "
                          "over 0.3) pointed down the ground's fall at 15 m; elsewhere the fall itself; flow.png holds it")},
        "depth": {"model": "centre depth 0.09 sqrt(width) clipped to 0.1..0.5 m, a parabola across the thread, at least 0.02 m",
                  "thread_width_m_percentiles_10_50_90": [round(float(x), 2) for x in np.percentile(width[skel], [10, 50, 90])],
                  "centre_depth_m_percentiles_10_50_90": [round(float(x), 3) for x in np.percentile(d_c[skel], [10, 50, 90])],
                  "manning_check": {
                      "what": (f"what the modelled depths would carry across the wide cut's inflow edge at the valley's "
                               f"slope with Manning's n {MANNING_N} (d^(5/3) S^(1/2) / n per metre of width): a sense "
                               f"check, not a calibration"),
                      "m3s": round(manning, 3), "against_inflow_m3s": cuts["wide"]["inflow"]["discharge_m3s"]},
                  "first_state": {
                      "what": ("surface0 carries the modelled flow, not July 2022's: the July surface drawn down "
                               "uniformly over the cut bed until Manning's discharge across the wide cut's inflow edge "
                               "equals its modelled inflow (the core asked, October 8); the bed is unchanged"),
                      "drawdown_m": round(draw, 4), "manning_m3s": round(manning1, 4),
                      "wet_m2": round(float(wet1.sum()) * CELL ** 2, 1), "july_wet_m2": round(float(wet.sum()) * CELL ** 2, 1),
                      "depth_m_percentiles_50_90_max_where_wet": [round(float(x), 3) for x in
                                                                  np.percentile(depth1[wet1], [50, 90, 100])] if wet1.any() else None}},
        "ground_under_water": {
            "what": ("ground.bin less the surface over the wet cells: where the lidar's ground (23 September 2022) stands "
                     "against the July water (the lidar has no return from much of the water and its ground there is "
                     "interpolated)"),
            "percentiles_5_50_95_m": [round(float(x), 3) for x in np.percentile(diff, [5, 50, 95])]},
        "stand_ins": stand,
        "world": "x = north - n0, z = east - e0 of the cut (cuts.<name>.centre_en); y = up; +z the near (east) edge, +x the right (north) edge",
    }
    save_doc(doc, log)
    log(f"water: discharge {rec['discharge_cfs']} cfs ({rec['discharge_m3s']} m3/s; as briefed {rec['as_briefed']['discharge_cfs']} cfs); "
        f"flow bearing {bearing:.0f} deg, valley slope {slope:.4f}; Manning check {manning:.3f} m3/s on the inflow edge")
    return doc["water"]


# ---------------------------------------------------------------- check

def check(args=None, log=print):
    """Reads every written file back and repeats the checks; the numbers go to creek.json `checks.readback`."""
    doc = load_doc()
    out = {}
    gmeta, ground = read_heights("ground")
    out["heights"] = check_heights(ground, log=log)
    bmeta, bed = read_heights("bed")
    smeta, s0 = read_heights("surface0")
    cmeta, cb = read_heights("channel-bed")
    a0, a1 = doc["water"]["domain_lattice"]["rows"]
    b0, b1 = doc["water"]["domain_lattice"]["cols"]
    q = max(bmeta["step_m"], cmeta["step_m"], smeta["step_m"])
    out["bed_vs_ground"] = {"bed_above_ground_max_m": round(float((bed - ground).max()), 4),
                            "cells_cut_more_than_1_cm": int(((ground - bed) > 0.01).sum()),
                            "deepest_cut_m": round(float((ground - bed).max()), 3)}
    out["channel_bed_is_bed_window_max_diff_m"] = round(float(np.abs(bed[a0:a1 + 1, b0:b1 + 1] - cb).max()), 4)
    out["surface0_minus_channel_bed_min_m"] = round(float((s0 - cb).min()), 4)
    out["quantisation_step_m"] = round(q, 6)
    masks_ok = {}
    for k in MASK_FILES:
        a = read_png(f"{k}.png")
        masks_ok[k] = {"shape_ok": a.shape == (LAT.H, LAT.W), "mean": round(float(a.mean()) / 255, 3)}
    out["masks"] = masks_ok
    t = doc["trees"]
    a = np.frombuffer((OUT / "trees.bin").read_bytes(), dtype="<f4").reshape(-1, len(t["fields"]))
    out["trees"] = {"rows": int(a.shape[0]), "matches_count": int(a.shape[0]) == t["count"], "nan": int(np.isnan(a).sum())}
    sha = {}
    for key, sh in doc["sheets"].items():
        f = OUT / (sh.get("bin") or sh["file"])
        sha[key] = hashlib.sha256(f.read_bytes()).hexdigest() == (
            json.loads((OUT / sh["file"]).read_text())["bin_sha256"] if sh.get("bin") else sh["sha256"])
    sha["trees"] = hashlib.sha256((OUT / "trees.bin").read_bytes()).hexdigest() == t["sha256"]
    out["files_match_their_records"] = sha
    sizes = {p.name: p.stat().st_size for p in sorted(OUT.iterdir()) if p.is_file()}
    load = ["bed.bin", "surface0.bin", "channel-bed.bin", "flow.png", "trees.bin"] + [f"{k}.png" for k in MASK_FILES]
    out["bytes"] = {"all_files": sum(sizes.values()), "a_cut_loads": sum(sizes[k] for k in load if k in sizes),
                    "a_cut_loads_what": "bed, the water's two windows, flow, the trees and the six masks (not ground.bin)",
                    "files": sizes}
    bad = [k for k, v in sha.items() if not v]
    if bad or not out["trees"]["matches_count"] or out["surface0_minus_channel_bed_min_m"] < -q:
        raise CreekError(f"check failed: {bad} {out['trees']} {out['surface0_minus_channel_bed_min_m']}")
    doc.setdefault("checks", {})["readback"] = out
    save_doc(doc, log)
    log(f"check: all files match their records; {out['bytes']['all_files']:,} bytes in creek/ ({out['bytes']['a_cut_loads']:,} a cut "
        f"loads); bed vs ground {out['bed_vs_ground']}; surface0 - bed min {out['surface0_minus_channel_bed_min_m']} m")
    return out


# ---------------------------------------------------------------- main

def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    sub = ap.add_subparsers(dest="cmd", required=True)
    for name in ("extent", "heights", "masks", "trees", "water", "all", "check"):
        sub.add_parser(name)
    args = ap.parse_args(argv)
    steps = {"extent": extent}
    for k in ("heights", "masks", "trees", "water", "check"):
        if k in globals():
            steps[k] = globals()[k]
    if args.cmd == "all":
        for k in ("extent", "heights", "masks", "trees", "water", "check"):
            steps[k](args)
    else:
        steps[args.cmd](args)


if __name__ == "__main__":
    sys.exit(main())
