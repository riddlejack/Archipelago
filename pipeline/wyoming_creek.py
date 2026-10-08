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
north-up rectangle at about 28 degrees, so it cannot run the whole length of a north edge: the cuts are placed
so that the wet braids cross the north-east (in through the east edge, out through the north edge), a dry
side branch of the fan and its gravel bars run diagonally through the middle, the conifer band and the
grove's edge stand in the west half (seen from the east they stand between the sage and the range), and the
open sage with the riders' trail fills the south and south-east.

    WIDE    east 1000 to 1420, north -600 to -200     420 m east-west (deep) x 400 m north-south (across)
    TIGHT   east 1160 to 1420, north -420 to -200     260 x 220 m: the wide cut's north-east corner

(Asked for "about 420 x 360": 40 m more across holds the riders' main trail, which runs along north -540 to
-615; at 360 the trail leaves through the south edge.)

THE LATTICE. Every sheet is on one lattice, in the engine's heightfield layout (pipeline/island_heights.py):
the wide cut plus a 20 m margin (east 980 to 1440, north -620 to -180), 0.5 m, samples ON the border:
881 columns x 921 rows. Row j is east = 980 + 0.5 j (row 0 the far, west edge); column i is north = -620 + 0.5 i
(column 0 the left, south edge). A cut is a window of it: the wide cut rows 40..880, columns 40..840; the tight
cut rows 360..880, columns 400..840 (both inclusive; creek.json `cuts`). PNG sheets are W = 881 px wide and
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

Frames: docs/photography-run/islands/frames/wyoming-creek-extent-2026-10-08.jpg (NAIP with both cuts, the tree
crowns, the solved eyes and their wedges) and wyoming-creek-masks-2026-10-08.jpg (the masks).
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
EXTENT_JPG = FRAMES / "wyoming-creek-extent-2026-10-08.jpg"
MASKS_JPG = FRAMES / "wyoming-creek-masks-2026-10-08.jpg"

WIDE = {"west": 1000.0, "east": 1420.0, "south": -600.0, "north": -200.0}
TIGHT = {"west": 1160.0, "east": 1420.0, "south": -420.0, "north": -200.0}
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

    def doc(self):
        return {"rect_en": self.rect, "cell_m": self.cell, "width": self.W, "height": self.H,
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
    look = {"west": 780.0, "east": 1560.0, "south": -700.0, "north": -80.0}
    v, cov = crude_cover(sv, look)
    alternates = {
        "chosen wide": WIDE, "chosen tight": TIGHT,
        "wide at 420 x 360 (north -540 to -180)": {"west": 1000.0, "east": 1420.0, "south": -540.0, "north": -180.0},
        "wide at 420 x 360 (north -580 to -220)": {"west": 1000.0, "east": 1420.0, "south": -580.0, "north": -220.0},
        "wide 60 m east (more braids, the trail eye 171 m off)": {"west": 1060.0, "east": 1480.0, "south": -540.0, "north": -180.0},
        "tight centred on the brief's flat eye": {"west": 1100.0, "east": 1360.0, "south": -420.0, "north": -200.0},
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
        "why": ("Spread Creek crosses any north-up rectangle at about 28 degrees (its braids run west-north-west), so "
                "it cannot fill a north edge end to end. The wide cut takes the wet braids across its north-east "
                "(in through the east edge, out through the north edge), the dry side branch of the fan with its "
                "gravel bars diagonally through the middle, the conifer band and the grove's edge in the west half, "
                "and the open sage with the riders' main trail (north -540 to -615) in the south and south-east. "
                "It is 40 m wider north to south than the asked 360 so the trail stays on it. The tight cut is the "
                "wide cut's north-east corner: braids, bars, trees in its west half, sage between the branches; "
                "it cannot also hold the brief's two eyes (they lie 240 m south-west of the braids)."),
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
    look = {"west": GRID["west"] - TREES_WEST - 40, "east": 1560.0, "south": -720.0, "north": -60.0}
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
    for name, r, col in (("WIDE", WIDE, (255, 70, 70, 255)), ("TIGHT", TIGHT, (255, 230, 0, 255))):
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
    for name, r, col in (("WIDE 420 x 400 m", WIDE, (255, 90, 90)), ("TIGHT 260 x 220 m", TIGHT, (255, 230, 0))):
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


def lattice_inputs(sv: Survey = None):
    sv = sv or Survey()
    E, N = LAT.en()
    rgbn = sv.naip(E.ravel(), N.ravel()).reshape(4, LAT.H, LAT.W).astype(np.float32)
    chm = sv.chm(E.ravel(), N.ravel(), order=0).reshape(LAT.H, LAT.W).astype(np.float32)
    if np.isnan(rgbn).any():
        raise CreekError("NAIP has empty samples on the lattice")
    return rgbn, chm


def compute_masks(rgbn, chm, log=print):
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
    gravel = _ss(125, 150, vis) * (1 - _ss(0.03, 0.10, ndvi)) * (ch0 < 0.6) * corr * (1 - wet)
    # willow and tall shrub: 0.8 to 4 m in the height model, in leaf, not the skirt of a tree over 5 m
    lab, n = ndi.label(ch0 >= 0.8)
    mx = ndi.maximum(ch0, lab, range(1, n + 1)) if n else np.zeros(0)
    in_tree = np.isin(lab, 1 + np.flatnonzero(np.asarray(mx) > 5.0))
    willow = ndi.binary_opening((ch0 >= 0.8) & (ch0 <= 4.0) & (ndvi > 0.05) & ~in_tree)
    willow = ndi.gaussian_filter(willow.astype(np.float32), 0.6)
    # trees, their shade (dark beside a crown), and what NAIP cannot see under them
    crown = ndi.binary_dilation(ch0 > 1.5, iterations=2)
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
    sage = np.clip(sage_raw / max(np.percentile(sage_raw[valid > 0], 90), 1e-6), 0, 1) * clear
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
            "greyer than lush grass, scaled so the most mottled tenth of open ground reads 1; 0 on tracks, gravel, water "
            "and bare ground; under tree crowns and their shade, filled from the ground round them",
    "tracks": "tracks and trails 0..1: narrow bright lines on the open ground (a two-sided straight-line score on the "
              "white top-hat of NAIP brightness), pieces at least 10 m long and thin, widened to about 1.5 m",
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
    mk, stats = compute_masks(rgbn, chm, log)
    doc = load_doc()
    sheets = doc.setdefault("sheets", {})
    for k in MASK_FILES:
        a = np.round(np.clip(mk[k], 0, 1) * 255).astype(np.uint8)
        sheets[k] = {**write_png(f"{k}.png", a, MASK_WHAT[k], log),
                     "values": "0..255 for 0..1", "lattice": "the creek lattice (row 0 west, column 0 south)"}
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
    ws._text(d, (gut, 52), "east 980 to 1440, north -620 to -180 m from the gate; red line: the wide cut, yellow: the tight "
             "cut; 0.5 m sheets shown at about 0.72 m a pixel", 18, (200, 200, 200), stroke=0)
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
