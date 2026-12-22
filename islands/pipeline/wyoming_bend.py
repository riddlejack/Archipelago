"""The Wyoming island's river bend: the Snake under the range where Jack stood on 8 August 2025 at 16:08 MDT ("The
river bend under the range", wyoming-20250808-001, his phone's own fix), baked from the open survey.

CLI (offline except `water`, which fetches the USGS gauges' records once and caches them):

    pipeline/.venv/bin/python -m pipeline.wyoming_bend heights   ground.bin (+ .json): the 1 m lidar DEM at 0.5 m
    pipeline/.venv/bin/python -m pipeline.wyoming_bend masks     sage, grass, gravel (the bar only), wet, willow, tracks
    pipeline/.venv/bin/python -m pipeline.wyoming_bend water     the discharge at his minute, the MODELLED bed, bed.bin,
                                                                 surface0.bin, channel-bed.bin, flow.png
    pipeline/.venv/bin/python -m pipeline.wyoming_bend trees     trees.bin: every crown over 1.5 m, classed by structure
    pipeline/.venv/bin/python -m pipeline.wyoming_bend pose      his pose: the fix refined on the Tetons and the tree row
    pipeline/.venv/bin/python -m pipeline.wyoming_bend outline   the bar's 2022 outline through his pose (the sheet)
    pipeline/.venv/bin/python -m pipeline.wyoming_bend bar       bar.png (the height over the water on the bar) and the
                                                                 drift wood's pieces from his frame (after water, pose)
    pipeline/.venv/bin/python -m pipeline.wyoming_bend all       the six in order

Needs what pipeline/wyoming_creek.py needs (numpy, scipy, Pillow, pyproj, rasterio, laspy with lazrs, scikit-image,
opencv); reads only pipeline/terrain_cache/source/wyoming-survey/ (pipeline/wyoming_survey.py), the 3DEP 1/3 arc-second
tile pipeline/wyoming_island_poses.py solves skylines on, and site/src/islands/wyoming/data/{record,poses}.json.

THE FRAME and THE WORLD are the creek cut's (wyoming_creek.py's docstring): east, north, up metres from the ranch gate,
`up` with the Earth's curvature in it; world x = north - n0, y = up, z = east - e0, the far edge west (toward the range).

THE PLACE. His fix (43.79999, -110.56055) is 1,627 m west and 1,380 m north of the gate, on the lip of a 12 m bluff on
the outside (east bank) of a tight bend of the Snake. The river comes down from the north along the bluff, turns under
him and runs off west-north-west; the gravel bar lies on the inside of the bend, cottonwoods, spruce and willow behind
it on the floodplain inside the loop; the sage terrace runs east of his bluff and south of the river.

    CUT     east -2130 to -1430, north 1080 to 1780 (700 x 700 m): his bluff 197 m inside the east edge and 300 m
            above the south edge, so the first view (low in the sage behind the bluff, facing west) stands on the slab;
            the bend, the bar, the floodplain's trees and the reach running off west inside it; the river in through
            the north edge and out through the west edge.

THE LATTICE. The cut plus a 20 m margin (east -2150 to -1410, north 1060 to 1800), 0.5 m, samples ON the border:
1481 x 1481. Row j is east = -2150 + 0.5 j (row 0 the far, west edge); column i is north = 1060 + 0.5 i (column 0 the
south edge); the cut is rows 40..1440, columns 40..1440. PNG sheets in the same layout, 8-bit grey.

    site/public/_islands/wyoming/bend/      (bins and PNGs gitignored by ../.gitignore; the .json metas are not)
    ground.bin/.json    the lidar's surface (over the river the DEM is hydro-flattened: the water's surface on the
                        flight day, 23 September 2022)
    bed.bin/.json       THE ISLAND'S HEIGHTFIELD: ground.bin with the river's MODELLED bed cut under its surface
    surface0.bin/.json, channel-bed.bin/.json, flow.png   the water over its domain at 1 m (see `water`)
    sage.png grass.png gravel.png wet.png willow.png tracks.png   the masks (see `masks`)
    trees.bin           the crowns, in the creek's trees.bin layout (see `trees`)
    site/src/islands/wyoming/data/bend.json   the cut, the lattice, every sheet, the water, the trees, the pose

Frames: docs/photography-run/islands/frames/wyoming-bend-2026-10-08-*.jpg.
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
from . import wyoming_creek as wc
from . import wyoming_survey as ws

REPO = paths.REPO_ROOT
SURVEY = ws.OUT
CACHE = paths.PIPELINE_DIR / "terrain_cache" / "source" / "wyoming-bend"
OUT = REPO / "site" / "public" / "_islands" / "wyoming" / "bend"
URL_BASE = "/_islands/wyoming/bend/"
DOC = REPO / "site" / "src" / "islands" / "wyoming" / "data" / "bend.json"
FRAMES = REPO / "docs" / "photography-run" / "islands" / "frames"
MASKS_JPG = FRAMES / "wyoming-bend-2026-10-08-masks.jpg"
WATER_JPG = FRAMES / "wyoming-bend-2026-10-08-bed.jpg"
OUTLINE_JPG = FRAMES / "wyoming-bend-2026-10-08-outline.jpg"
PHOTO_ID = "wyoming-20250808-001"
FIX = {"lat": 43.7999916666667, "lon": -110.560547222222, "east": -1627.0, "north": 1380.0,
       "heading_deg": 267.54, "focal_35mm": 24.0, "width": 8064, "height": 4536,
       "local": "2025-08-08T16:08:21-06:00", "utc": "2025-08-08T22:08:21Z"}
# His frame since November 27, 2026 is his whole 3:2 edit (8064 x 5376; Jack: "grab the newer edit"). The pose is
# solved on the 16:9 frame he cropped on November 6, which is that edit's rows 154 to 4690 exactly (registered on
# gradients: scale 1.000, x 0, y 154, normalized correlation 0.97). FIX's width and height, the camera (`camera_x`)
# and every pixel this file reads off his photograph (the skyline, the tree row, the drift wood's ends) are in that
# band's pixels; bend.json's `pose.image` describes the 3:2 rendition the site shows (its principal point is the
# band's, moved down by the band's top).
FULL_FRAME = (8064, 5376)
BAND_TOP_FULL = 154


def his_band():
    """His photograph's 16:9 band (the frame the pose is solved on) at PHOTO_W px, cut from the site's rendition."""
    im = Image.open(REPO / "site" / "public" / "photos" / PHOTO_ID / f"{PHOTO_W}.webp").convert("RGB")
    s = im.width / FULL_FRAME[0]
    return im.transform((im.width, round(FIX["height"] * s)), Image.AFFINE, (1, 0, 0, 0, 1, BAND_TOP_FULL * s),
                        resample=Image.BICUBIC)

CUT = {"west": -2130.0, "east": -1430.0, "south": 1080.0, "north": 1780.0}
MARGIN = 20.0
CELL = 0.5
GRID = {"west": CUT["west"] - MARGIN, "east": CUT["east"] + MARGIN,
        "south": CUT["south"] - MARGIN, "north": CUT["north"] + MARGIN}
LAT = wc.Lattice(GRID)
UP_BEARING = 270.0
WATER_CELL = 1.0  # the water's sheets (surface0, channel-bed, flow): 60 to 70 cells across the channel


class BendError(Exception):
    pass


def log(*a):
    print(*a, flush=True)


# ---------------------------------------------------------------- outputs

def _write(path: Path, data: bytes):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".tmp")
    tmp.write_bytes(data)
    os.replace(tmp, path)
    log(f"bend: wrote {path.relative_to(REPO) if str(path).startswith(str(REPO)) else path} ({len(data):,} bytes)")


def write_png(name, a, what):
    data = wc.png_bytes(a)
    _write(OUT / name, data)
    return {"file": name, "url": URL_BASE + name, "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest(),
            "width": int(a.shape[1]), "height": int(a.shape[0]), "channels": 1 if a.ndim == 2 else int(a.shape[2]),
            "what": what}


def write_heights(name, up, lat, says, sources, stand_ins, extra=None):
    """The engine's heightfield format (pipeline/island_heights.py's docstring): <name>.bin + <name>.json."""
    if up.shape != (lat.H, lat.W) or not np.all(np.isfinite(up)):
        raise BendError(f"{name}: shape {up.shape} or non-finite values")
    lo, hi = float(up.min()), float(up.max())
    q = np.round((up - lo) / (hi - lo) * 65535).astype("<u2")
    data = q.tobytes()
    _write(OUT / f"{name}.bin", data)
    fr = ws.frame()
    e0, n0 = wc.centre(lat.rect)
    lat_c, lon_c, _ = fr.geodetic(np.array([e0]), np.array([n0]), np.array([float(np.median(up))]))
    meta = {
        "$comment": "Written by pipeline/wyoming_bend.py; do not edit by hand.",
        "name": f"wyoming/bend/{name}", "says": says,
        "width": lat.W, "height": lat.H,
        "size_m": [lat.rect["north"] - lat.rect["south"], lat.rect["east"] - lat.rect["west"]],
        "cell_m": [lat.cell, lat.cell],
        "encoding": "uint16-le", "min_m": round(lo, 4), "max_m": round(hi, 4), "step_m": (hi - lo) / 65535,
        "sea_level_m": 0,
        "datum": "up in the island's frame (record.json `frame`): the ranch gate's ground is 0; the Earth's curvature is in it",
        "up_bearing_deg": UP_BEARING,
        "centre": {"lat": round(float(lat_c[0]), 7), "lon": round(float(lon_c[0]), 7)},
        "centre_en_m": [e0, n0], "rect_en_m": lat.rect,
        "layout": "row 0 is the far edge (-z, facing up_bearing_deg: west); column 0 is the left edge (-x: south); "
                  "samples on the border. Row j is east = rect.west + cell * j, column i is north = rect.south + cell * i",
        "bin": f"{name}.bin", "bin_url": URL_BASE + f"{name}.bin", "bin_bytes": len(data),
        "bin_sha256": hashlib.sha256(data).hexdigest(), "sources": sources, "stand_ins": stand_ins,
    }
    if extra:
        meta.update(extra)
    _write(OUT / f"{name}.json", (json.dumps(meta, indent=2) + "\n").encode())
    return meta, lo + q.astype(np.float64) / 65535 * (hi - lo)


def read_heights(name):
    meta = json.loads((OUT / f"{name}.json").read_text())
    q = np.frombuffer((OUT / meta["bin"]).read_bytes(), dtype="<u2").reshape(meta["height"], meta["width"])
    return meta, meta["min_m"] + q.astype(np.float64) / 65535 * (meta["max_m"] - meta["min_m"])


def read_png(name):
    with Image.open(OUT / name) as im:
        return np.asarray(im).copy()


def load_doc():
    return json.loads(DOC.read_text()) if DOC.exists() else {}


def save_doc(doc):
    head = {
        "$comment": "Written by pipeline/wyoming_bend.py (its docstring is the manual); do not edit by hand.",
        "what": ("The river bend under the range (wyoming-20250808-001): the Snake River's bend where Jack stood on its east "
                 "bluff on 8 August 2025 at 16:08 MDT, as a 700 x 700 m slab from the 2022 survey; the riverbed MODELLED"),
        "frame": "east, north, up metres from the ranch gate (record.json `frame`); up has the Earth's curvature in it",
        "world": "x = north - n0, y = up, z = east - e0 of the cut's centre (cut.centre_en); +z the near (east) edge, -z "
                 "the far (west) edge facing the range, +x the right (north) edge",
        "cut": cut_doc(),
        "lattice": LAT.doc(),
    }
    doc = {**head, **{k: v for k, v in doc.items() if k not in head}}
    _write(DOC, (json.dumps(doc, indent=1, ensure_ascii=False) + "\n").encode())


def cut_doc():
    e0, n0 = wc.centre(CUT)
    r0, r1, c0, c1 = LAT.window(CUT)
    return {"rect_en": CUT, "size_m": [CUT["north"] - CUT["south"], CUT["east"] - CUT["west"]],
            "size_what": "[across (x, north-south), deep (z, east-west)]",
            "centre_en": [e0, n0], "lattice_rows": [r0, r1], "lattice_cols": [c0, c1],
            "world_from_en": f"x = north - ({n0:g}), y = up, z = east - ({e0:g})",
            "fix_en": [FIX["east"], FIX["north"]],
            "fix_world": [FIX["north"] - n0, FIX["east"] - e0],
            "why": ("his bluff 197 m inside the east edge and 300 m above the south edge, so the first view (low in the "
                    "sage behind the bluff, facing west) stands on the slab; the bend, the bar, the floodplain's trees "
                    "and the reach running off west-north-west inside it; the river in through the north edge and out "
                    "through the west edge")}


# ---------------------------------------------------------------- 1. heights

def heights(args=None):
    sv = wc.Survey()
    E, N = LAT.en()
    h = sv.ground_h(E.ravel(), N.ravel(), order=3).reshape(LAT.H, LAT.W)
    if not np.all(np.isfinite(h)):
        raise BendError(f"the DEM has {int((~np.isfinite(h)).sum())} empty samples on the lattice")
    up = wc.up_of(h, E, N, wc.survey_doc("dem-1m.tif"))
    meta, back = write_heights(
        "ground", up, LAT,
        says="the lidar's surface over the cut and a 20 m margin, 0.5 m: bare earth, and over the river the DEM's "
             "hydro-flattened water surface (the flight day's, 23 September 2022); the island's heightfield is bed.bin",
        sources=[wc.DEM_SOURCE], stand_ins=[],
        extra={"sampling": "an interpolating cubic spline (scipy map_coordinates, order 3) through the DEM's 1 m posts"})
    # ten posts, by the exact path, against the sheet read back
    import rasterio
    from pyproj import Transformer
    from scipy.ndimage import map_coordinates
    fr = ws.frame()
    tr = Transformer.from_crs(ws.UTM, "EPSG:4269", always_xy=True)
    to = ws.ToNative(wc.survey_doc("dem-1m.tif"))
    rng = np.random.default_rng(11)
    pts = []
    with rasterio.open(SURVEY / "dem-1m.tif") as ds:
        cc, rr = to(np.array([CUT["west"], CUT["east"]]), np.array([CUT["north"], CUT["south"]]))
        while len(pts) < 10:
            c = int(rng.integers(int(min(cc)) + 2, int(max(cc)) - 2))
            r = int(rng.integers(int(min(rr)) + 2, int(max(rr)) - 2))
            hh = float(ds.read(1, window=((r, r + 1), (c, c + 1)))[0, 0])
            x, y = ds.transform * (c + 0.5, r + 0.5)
            lon, lat = tr.transform(x, y)
            e, n, u = fr.enu(lat, lon, hh)
            ci, rj = LAT.ij(e, n)
            us = float(map_coordinates(back, [[rj], [ci]], order=1)[0])
            pts.append(round(us - float(u), 4))
    doc = load_doc()
    doc.setdefault("sheets", {})["ground"] = {"file": "ground.json", "url": URL_BASE + "ground.json", "bin": meta["bin"],
                                             "bytes": meta["bin_bytes"], "min_m": meta["min_m"], "max_m": meta["max_m"],
                                             "says": meta["says"]}
    doc.setdefault("checks", {})["heights"] = {"what": "ten DEM posts inside the cut by the exact path (UTM -> NAD83 -> "
                                               "ECEF -> ENU) against the sheet read back, bilinear: error in metres",
                                               "errors_m": pts, "max_abs_m": float(np.abs(pts).max())}
    save_doc(doc)
    log(f"heights: {LAT.W} x {LAT.H}, up {meta['min_m']} to {meta['max_m']} m; ten posts max |error| {np.abs(pts).max():.4f} m")
    return back


# ---------------------------------------------------------------- 2. masks

_ss = wc._ss


def lattice_inputs():
    sv = wc.Survey()
    E, N = LAT.en()
    rgbn = sv.naip(E.ravel(), N.ravel()).reshape(4, LAT.H, LAT.W).astype(np.float32)
    chm = sv.chm(E.ravel(), N.ravel(), order=0).reshape(LAT.H, LAT.W).astype(np.float32)
    if np.isnan(rgbn).any():
        raise BendError("NAIP has empty samples on the lattice")
    return rgbn, chm


def river(ground, rgbn, chm):
    """The river: where it stood on the lidar's day (the DEM's hydro-flattened water, the stage of his minute: see
    `water`) and on NAIP's (19 July 2022, a higher flow), and every cell's height above the water nearest it."""
    from scipy import ndimage as ndi
    from skimage import morphology
    R, G, B, NIR = rgbn
    vis = (R + G + B) / 3
    ndwi = (G - NIR) / (G + NIR + 1e-6)
    ch0 = np.nan_to_num(chm, nan=0.0)
    # NAIP's water: green over near infrared by a wide margin, dark in the near infrared, no canopy
    naip_w = (ndwi > 0.35) & (NIR < 70) & (ch0 < 1.0)
    naip_w = wc._keep_components(ndi.binary_opening(naip_w, iterations=1), 4000)
    naip_w = ndi.binary_fill_holes(ndi.binary_closing(naip_w, structure=morphology.disk(2)))
    # the lidar's water: the DEM's hydro-flattened surface is level across the channel and falls only along it, in
    # flat blocks a few cells apart (the TIN's steps, thin ridges once resampled); a cell is water where the 0.5 m
    # sheet's slope is under 0.4 % and its 2.5 m roughness under 3 mm, beside NAIP's water; the blocks are joined by
    # a 3 m closing and filled, and kept inside NAIP's water grown by 2 m (the July edge stood higher, not lower)
    from scipy.ndimage import uniform_filter
    gz, gx = np.gradient(ground, CELL)
    m1, m2 = uniform_filter(ground, 5), uniform_filter(ground * ground, 5)
    rough = np.sqrt(np.maximum(m2 - m1 * m1, 0))
    flat = (np.hypot(gz, gx) < 0.012) & (rough < 0.006)
    seed = flat & ndi.binary_dilation(naip_w, iterations=20)
    seed = wc._keep_components(seed, 400)
    # the level of the nearest flat block; a step between blocks (a few cm to a few dm) closes over, a bar standing
    # clear of the water (more than 0.35 m over its block) does not
    _, (ir, ic) = ndi.distance_transform_edt(~seed, return_indices=True)
    lid_w = ndi.binary_fill_holes(ndi.binary_closing(seed, structure=morphology.disk(16), border_value=1))
    lid_w &= (ground - ground[ir, ic]) < 0.35
    lid_w &= ndi.binary_dilation(naip_w, iterations=4)
    lid_w = wc._keep_components(ndi.binary_opening(lid_w, iterations=2), 4000)
    # height above the nearest water (the lidar's level there)
    # (the water's level smoothed over 60 m of it, so a cell between the north and the west reach takes a blend of
    # the two, not the nearer one's: a nearest-cell level left a straight seam across the loop. Round three: the
    # cells more than about 260 m from the water took the nearest cell's level, and that fallback's Voronoi edge
    # between the north reach (upstream, 1.6 m higher) and the west reach was a long straight diagonal in the sage
    # and grass masks inside the loop's north-west quarter, seen from the orbit. Now one normalized convolution with
    # two kernels, 60 m and 300 m (the wide one a hundredth as strong): near the water the 60 m level as before, far
    # from it the 300 m one, and between them a smooth blend; no fallback, no edge)
    wf = lid_w.astype(np.float64)
    wg = np.where(lid_w, ground, 0.0)
    s1, s2, eps = 60.0 / CELL, 300.0 / CELL, 0.01
    num = ndi.gaussian_filter(wg, s1) + eps * ndi.gaussian_filter(wg, s2, mode="nearest")
    den = ndi.gaussian_filter(wf, s1) + eps * ndi.gaussian_filter(wf, s2, mode="nearest")
    level = num / np.maximum(den, 1e-12)
    hand = ground - level
    dist = ndi.distance_transform_edt(~lid_w) * CELL
    return {"lidar": lid_w, "naip": naip_w, "hand": hand, "level": level, "dist": dist}


def compute_masks(rgbn, chm, ground, rv, lean=wc.NAIP_LEAN_DEFAULT):
    """Each 0..1 on the lattice; MASK_WHAT says what each is."""
    from scipy import ndimage as ndi
    from skimage import morphology
    from skimage.filters import apply_hysteresis_threshold
    from skimage.morphology import skeletonize
    R, G, B, NIR = rgbn
    vis = (R + G + B) / 3
    ndvi = (NIR - R) / (NIR + R + 1e-6)
    ch0 = np.nan_to_num(chm, nan=0.0)
    hand, dist = rv["hand"], rv["dist"]
    wet_l = rv["lidar"]
    # wet: the lidar's water (his minute's stage), its edge softened over a metre
    wet = ndi.gaussian_filter(wet_l.astype(np.float32), 1.0)
    # the river's corridor: the water and the low ground beside it (bars stand under 2 m over the water), 80 m out
    corridor = (dist < 80.0) & (hand < 2.2)
    # gravel: THE BAR ONLY. Bright, not green, no canopy, low over the water, in the corridor; the cells NAIP saw wet
    # in July (2,700 cfs) that the lidar saw dry in September (2,230 cfs, his flow) are bar too: its lower margin
    bright = _ss(130, 160, vis) * (1 - _ss(0.0, 0.08, ndvi))
    leaning = wc.naip_footprint(ch0 > 1.5, ch0, lean)
    g_ok = ~ndi.binary_dilation(leaning, iterations=1)
    g_raw = np.where(g_ok, bright, 0.0)
    margin = (rv["naip"] & ~wet_l & (hand < 0.8)).astype(np.float32)
    bar = np.maximum(g_raw, margin) * (ch0 < 0.6) * corridor * ~wet_l
    bar_core = wc._keep_components(ndi.binary_opening(bar > 0.5, iterations=1), 200)  # pieces of 50 m2 and more
    # and only pieces that reach the water (a bright patch out on the floodplain is sand or bare silt, not the bar)
    lab, nl = ndi.label(bar_core)
    touch = np.unique(lab[ndi.binary_dilation(wet_l | rv["naip"], iterations=12) & bar_core])
    bar_core = np.isin(lab, touch[touch > 0])
    bar_zone = ndi.binary_dilation(bar_core, iterations=4)
    gravel = ndi.gaussian_filter((bar * bar_zone).astype(np.float32), 0.7)
    gravel = np.clip(gravel, 0, 1) * (1 - wet)
    # willow and tall shrub: the height model 0.8 to 4 m, in leaf, not the skirt of a tree over 5 m
    lab, n = ndi.label(ch0 >= 0.8)
    mx = ndi.maximum(ch0, lab, range(1, n + 1)) if n else np.zeros(0)
    in_tree = np.isin(lab, 1 + np.flatnonzero(np.asarray(mx) > 5.0))
    willow = ndi.binary_opening((ch0 >= 0.8) & (ch0 <= 4.0) & (ndvi > -0.05) & ~in_tree)
    willow = ndi.gaussian_filter(willow.astype(np.float32), 0.6)
    # trees, their shade, and what NAIP cannot see under them
    crown = ndi.binary_dilation(wc.naip_footprint(ch0 > 1.5, ch0, lean), iterations=2)
    bg = ndi.gaussian_filter(ndi.grey_closing(vis, size=(7, 7)), 1.0)
    dark = 1 - vis / np.maximum(bg, 1)
    shade = ndi.binary_dilation(ndi.binary_dilation(ch0 > 2.0, iterations=16) & (dark > 0.25), iterations=1)
    hidden = crown | shade
    riverish = corridor | wet_l
    # tracks: narrow bright lines on the open terrace (the creek's two-sided line score), long thin pieces only
    th = (vis - ndi.grey_opening(vis, size=(5, 5))).astype(np.float32)
    th[hidden | riverish] = 0
    sc = wc._line_score(th)
    open_ = ~(hidden | ndi.binary_dilation(riverish, iterations=8))
    hi_, lo_ = np.percentile(sc[open_], 99.0), np.percentile(sc[open_], 96.5)
    m = apply_hysteresis_threshold(sc, lo_, hi_) & open_
    m &= ~ndi.binary_dilation(hidden, iterations=6)
    keep = wc._long_thin(m, 6.0)
    keep = wc._bridge(keep, sc > np.percentile(sc[open_], 90.0), reach=40) & open_
    keep = wc._long_thin(keep, 10.0)
    keep = skeletonize(keep)
    tracks = ndi.gaussian_filter(ndi.binary_dilation(keep, iterations=1).astype(np.float32), 0.6) * open_
    tracks[:8], tracks[-8:], tracks[:, :8], tracks[:, -8:] = 0, 0, 0, 0
    # the floodplain inside the loop and along the banks (under 3 m over the water): meadow, willow and the grove's
    # floor, not sage; the terraces (over 4 m): sage, closed wherever the ground is open (his frame's bluff and the
    # far bank are silver brush to the water's edge)
    # (the floodplain inside the loop stands 1 to 3.5 m over the water: its older, higher ground takes part of the stand,
    # the meadow by the water none)
    # (round three: by the height over the water smoothed over about 6 m. Inside the loop's north-west quarter an old
    # terrace riser, a metre high and 300 m nearly straight (in the DEM and in NAIP both), stepped the raw height
    # across the 1.6 to 2.8 m ramp in two or three metres, and the sage and the grass met along it as a ruled line
    # seen from the orbit; smoothed, the stand thins across 10 to 20 m and the edge takes the brush's own mottle)
    hand_s = ndi.gaussian_filter(hand, 6.0 / CELL)
    terrace = 0.55 * _ss(1.6, 2.8, hand_s) + 0.45 * _ss(3.0, 4.5, hand_s)
    hp = np.abs(vis - ndi.gaussian_filter(vis, 3.0))
    mottle = ndi.gaussian_filter(hp, 2.0) / np.maximum(ndi.gaussian_filter(vis, 6.0), 1)
    grey = 1 - _ss(1.12, 1.35, NIR / np.maximum(vis, 1))
    valid = (~hidden & ~riverish).astype(np.float32)
    m_lo, m_hi = np.percentile(mottle[valid > 0], 10), np.percentile(mottle[valid > 0], 85)
    bare = _ss(150, 175, vis) * (1 - _ss(0.0, 0.08, ndvi)) * (1 - corridor)
    raw = _ss(m_lo, m_hi, mottle) * (0.55 + 0.45 * grey) * (1 - bare)
    num, den = ndi.gaussian_filter(raw * valid, 4.0), ndi.gaussian_filter(valid, 4.0)
    fill = np.where(den > 0.02, num / np.maximum(den, 1e-6), 0)
    sage_raw = np.where(valid > 0, ndi.gaussian_filter(raw, 1.0), fill)
    canopy = ndi.gaussian_filter((ch0 > 2.0).astype(np.float32), 16.0)
    clear = (1 - gravel) * (1 - wet) * (1 - tracks) * (1 - _ss(0.25, 0.6, canopy))
    sage = (wc.SAGE_FLOOR + (1 - wc.SAGE_FLOOR) * np.clip(sage_raw / max(np.percentile(sage_raw[valid > 0], 90), 1e-6), 0, 1))
    sage = sage * clear * terrace
    # cut banks (round three): ground steeper than about 33 degrees and clear of the water's edge is bare (his frame's
    # far bank on the left is a grey face of silt and outwash with no brush on it); no sage or grass there
    gzz, gxx = np.gradient(ndi.gaussian_filter(ground, 1.0), CELL)
    bank = _ss(0.65, 1.1, np.hypot(gzz, gxx)) * _ss(0.8, 1.6, hand) * (1 - wet)
    bank = np.clip(ndi.gaussian_filter(bank, 1.0), 0, 1)
    sage = sage * (1 - bank)
    grass = np.clip(1 - sage - gravel - wet - tracks - bare * 0.5 - bank, 0, 1)
    # the floodplain's meadow (round three): his frame of 8 August has the low ground behind the bar green, not straw;
    # the share of the grass that is green, by height over the water (whole under 2 m, none over 3.2 m) and NAIP's
    # greenness there (NAIP's NDVI is weak in this flight: the floodplain's 1 to 1.6 m band has the highest, 0.10)
    meadow = (1 - _ss(2.0, 3.2, hand_s)) * (0.45 + 0.55 * _ss(-0.12, 0.2, ndvi)) * (1 - gravel) * (1 - wet)
    meadow = np.clip(ndi.gaussian_filter(meadow, 1.5), 0, 1)
    stats = {"wet_lidar_m2": float(wet_l.sum() * CELL ** 2), "wet_naip_m2": float(rv["naip"].sum() * CELL ** 2),
             "gravel_m2": float((gravel > 0.5).sum() * CELL ** 2), "bar_margin_m2": float((margin > 0.5).sum() * CELL ** 2),
             "willow_m2": float((willow > 0.5).sum() * CELL ** 2), "tracks_m2": float((tracks > 0.5).sum() * CELL ** 2),
             "sage_mean_on_terrace": round(float(sage[terrace > 0.5].mean()), 3),
             "gravel_over_hand_2m_m2": float(((gravel > 0.5) & (hand > 2.0)).sum() * CELL ** 2)}
    log("masks: " + ", ".join(f"{k} {v:.0f}" if isinstance(v, float) and v > 2 else f"{k} {v}" for k, v in stats.items()))
    stats["bank_m2"] = float((bank > 0.5).sum() * CELL ** 2)
    stats["meadow_m2"] = float((meadow > 0.5).sum() * CELL ** 2)
    return {"sage": sage, "grass": grass, "gravel": gravel, "wet": wet, "willow": willow, "tracks": tracks, "bank": bank, "meadow": meadow}, stats


MASK_FILES = ("sage", "grass", "gravel", "wet", "willow", "tracks", "bank", "meadow")
MASK_WHAT = {
    "sage": "sage cover 0..1 by height over the water: none on the meadow by the water (under 1.6 m), up to 0.55 of the stand on the floodplain's older ground (1.6 to 2.8 m), the whole stand on the terraces (over 4.5 m): the shrub-scale mottle of open "
            "ground in NAIP, at least half the full stand wherever the ground is open (the creek's SAGE_FLOOR: his frames "
            "show the brush closed to the bluff's lip); 0 on the floodplain, the bar, tracks and water; faded under a "
            "grove's closed canopy",
    "grass": "dry grass, meadow and the floodplain's floor 0..1: what is left when sage, gravel, water and tracks are taken off",
    "gravel": "THE BAR, the only gravel on the slab 0..1: bright, not green, no canopy, under 2.2 m over the water and within "
              "80 m of it, in pieces of 50 m2 and more that reach the water (within 6 m); with the margin NAIP saw wet in July 2022 (2,709 cfs) that the "
              "lidar saw dry on 23 September 2022 (2,232 cfs, the flow at his minute)",
    "wet": "the river 0..1: the DEM's hydro-flattened water (level across, falling only along the channel) beside NAIP's water: "
           "the water's edge on the lidar's day, at the flow of his minute (see water.record), softened over a metre",
    "willow": "willow and tall shrub 0..1: the lidar height model 0.8 to 4 m, in leaf, not the skirt of a tree over 5 m",
    "tracks": "tracks on the terraces 0..1: the creek's line score (narrow bright lines, at least 10 m long), one path wide",
    "bank": "cut banks 0..1 (round three): ground steeper than about 33 degrees (slope 0.65 to 1.1 over 1 m) and more than "
            "a metre over the water: bare silt and outwash, no sage or grass (his frame's far bank on the left)",
    "meadow": "the floodplain's green meadow 0..1 (round three): the share of the ground's grass that is green, by height over "
              "the water (whole under 2 m, none over 3.2 m) and NAIP's greenness; his 8 August frame has the ground behind "
              "the bar green",
}


def masks(args=None):
    rgbn, chm = lattice_inputs()
    _, ground = read_heights("ground")
    rv = river(ground, rgbn, chm)
    lean, lean_doc = wc.naip_lean(rgbn, chm, log)
    mk, stats = compute_masks(rgbn, chm, ground, rv, lean)
    stats["naip_lean"] = lean_doc
    np.savez_compressed(CACHE / "river.npz", lidar=rv["lidar"], naip=rv["naip"], hand=rv["hand"].astype(np.float32))
    doc = load_doc()
    sheets = doc.setdefault("sheets", {})
    for k in MASK_FILES:
        a = np.round(np.clip(mk[k], 0, 1) * 255).astype(np.uint8)
        sheets[k] = {**write_png(f"{k}.png", a, MASK_WHAT[k]), "values": "0..255 for 0..1",
                     "lattice": "the bend lattice (row 0 west, column 0 south)", "geo": LAT.geo()}
    doc["masks"] = {
        "sources": [wc.NAIP_SOURCE, wc.CHM_SOURCE, wc.DEM_SOURCE],
        "dates": "NAIP 19 July 2022 (2,709 cfs past the bend); lidar 23 September 2022 (2,232 cfs); his photograph 8 August "
                 "2025 (2,235 cfs). The bar and the water's edge are the lidar's: the same flow as his minute",
        "stats": stats, "frame": str(MASKS_JPG.relative_to(REPO)),
    }
    save_doc(doc)
    draw_masks(rgbn, mk)
    return mk


def draw_masks(rgbn, mk):
    P = 560
    rgb = np.clip(np.moveaxis(rgbn[:3], 0, -1), 0, 255).astype(np.uint8)
    over = rgb.astype(np.float32).copy()
    for k, col in (("grass", (210, 190, 90)), ("sage", (60, 120, 70)), ("gravel", (250, 250, 240)),
                   ("tracks", (255, 60, 40)), ("wet", (20, 110, 255)), ("willow", (255, 0, 255))):
        a = np.clip(mk[k], 0, 1)[..., None] * (0.7 if k in ("grass", "sage") else 0.9)
        over = over * (1 - a) + np.array(col, np.float32) * a
    panels = [("NAIP, 19 July 2022", wc.north_up(rgb)), ("all six over NAIP", wc.north_up(over.astype(np.uint8)))]
    cmap = {"sage": (90, 200, 110), "tracks": (255, 90, 60), "grass": (230, 200, 90), "gravel": (240, 240, 230),
            "wet": (40, 140, 255), "willow": (255, 60, 255), "bank": (200, 170, 140), "meadow": (120, 220, 60)}
    for k in MASK_FILES:
        a = np.clip(mk[k], 0, 1)[..., None]
        img = (np.array([18, 18, 18], np.float32) * (1 - a) + np.array(cmap[k], np.float32) * a).astype(np.uint8)
        panels.append((k, wc.north_up(img)))
    cols, gut, head, cap = 4, 14, 70, 32
    rows = math.ceil(len(panels) / cols)
    W = cols * P + (cols + 1) * gut
    H = head + rows * (P + cap + gut) + 30
    sheet = Image.new("RGB", (W, H), (18, 18, 18))
    d = ImageDraw.Draw(sheet)
    ws._text(d, (gut, 12), "The river bend: the masks on the bend lattice (the cut + 20 m), north up", 28, bold=True, stroke=0)
    ws._text(d, (gut, 46), f"east {GRID['west']:g} to {GRID['east']:g}, north {GRID['south']:g} to {GRID['north']:g} m from "
             "the gate; red: the cut; yellow dot: his fix", 17, (200, 200, 200), stroke=0)
    v = ws.View(GRID["west"], GRID["north"], (GRID["east"] - GRID["west"]) / P, P, P)
    for k, (label, img) in enumerate(panels):
        x0 = gut + (k % cols) * (P + gut)
        y0 = head + (k // cols) * (P + cap + gut)
        im = Image.fromarray(img).resize((P, P), Image.LANCZOS)
        dd = ImageDraw.Draw(im)
        a0, b0 = v.px(CUT["west"], CUT["north"])
        a1, b1 = v.px(CUT["east"], CUT["south"])
        dd.rectangle([float(a0), float(b0), float(a1), float(b1)], outline=(255, 80, 80), width=2)
        fx, fy = v.px(FIX["east"], FIX["north"])
        dd.ellipse([fx - 4, fy - 4, fx + 4, fy + 4], outline=(255, 230, 0), width=2)
        sheet.paste(im, (x0, y0 + cap))
        ws._text(d, (x0, y0 + 6), label, 19, bold=True, stroke=0)
    ws._fit_jpeg(sheet, MASKS_JPG, 1_900_000)



# ---------------------------------------------------------------- 3. water

CFS = 0.028316846592  # m3/s
UA = {"User-Agent": "jackriddle-personal-site-pipeline/1.0 (wyoming_bend)"}
NWIS = "https://waterservices.usgs.gov/nwis"
OGC = "https://api.waterdata.usgs.gov/ogcapi/v0/collections/channel-measurements/items?f=json&limit=2000&monitoring_location_id=USGS-{site}"
GAUGES = {
    "13011000": "the Snake below Jackson Lake Dam (joins: the river itself, 10 km above the bend)",
    "13011500": "Pacific Creek, joins the Snake 1 km below the dam, above the bend",
    "13011900": "Buffalo Fork above Lava Creek, joins the Snake by Moran, above the bend",
}
BOUND = {"13013650": "the Snake at Moose, 25 km below the bend (adds Spread, Ditch and Cottonwood Creeks): an upper bound"}
MANNING_N = 0.033  # Chow (1959): a clean, winding natural channel with some pools and shoals, its lowest value
BEND_A = 4.0       # the transverse bed slope factor of the bend's scour (Engelund 1974; Ikeda 1984): 3 to 6 on gravel
DEPTH_SHAPE_P = 4.0  # the cross-section's bank taper: 1 - u^p, u from the thread's centre (0) to its bank (1)


def _fetch(url, path: Path):
    if path.exists():
        return path.read_bytes()
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=180) as r:
        data = r.read()
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)
    (path.parent / (path.name + ".fetched.json")).write_text(json.dumps(
        {"url": url, "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest(),
         "fetched": datetime.now(timezone.utc).isoformat(timespec="seconds")}, indent=1) + "\n")
    log(f"water: fetched {url} ({len(data):,} bytes)")
    return data


def discharge_record():
    """The flow past the bend at his minute: the gauges above it summed, from their instantaneous values."""
    sites = ",".join(list(GAUGES) + list(BOUND))
    U = CACHE / "usgs"
    iv = json.loads(_fetch(f"{NWIS}/iv/?format=json&sites={sites}&parameterCd=00060"
                           "&startDT=2025-08-08T12:00-06:00&endDT=2025-08-08T20:00-06:00", U / "iv-2025-08-08.json"))
    rdb = _fetch(f"{NWIS}/site/?format=rdb&sites={sites}&siteOutput=expanded", U / "sites.rdb").decode()
    rows = [l.split("\t") for l in rdb.splitlines() if l and not l.startswith("#")]
    meta = {r[1]: dict(zip(rows[0], r)) for r in rows[2:]}
    t_his = datetime.fromisoformat(FIX["local"]).timestamp()
    out, at = {}, {}
    for ts in iv["value"]["timeSeries"]:
        site = ts["sourceInfo"]["siteCode"][0]["value"]
        v = [(datetime.fromisoformat(x["dateTime"]).timestamp(), float(x["value"]), x["qualifiers"]) for x in ts["values"][0]["value"]]
        tt = np.array([a for a, _, _ in v])
        qq = np.array([b for _, b, _ in v])
        q = float(np.interp(t_his, tt, qq))
        k = int(np.searchsorted(tt, t_his))
        at[site] = q
        out[site] = {"name": ts["sourceInfo"]["siteName"], "role": GAUGES.get(site) or BOUND[site],
                     "at_16_08_cfs": round(q, 1), "bracket": [[datetime.fromtimestamp(tt[k - 1]).astimezone().isoformat(), qq[k - 1]],
                                                            [datetime.fromtimestamp(tt[k]).astimezone().isoformat(), qq[k]]],
                     "afternoon_12_to_20_cfs": [float(qq.min()), float(qq.max())],
                     "approval": sorted({q_ for _, _, qs in v for q_ in qs}),
                     "lat_lon": [float(meta[site]["dec_lat_va"]), float(meta[site]["dec_long_va"])],
                     "drainage_mi2": float(meta[site]["drain_area_va"] or "nan")}
    days = {}
    for d in ("2022-07-19", "2022-09-23"):
        j = json.loads(_fetch(f"{NWIS}/dv/?format=json&sites={sites}&parameterCd=00060&statCd=00003&startDT={d}&endDT={d}",
                              U / f"dv-{d}.json"))
        vals = {ts["sourceInfo"]["siteCode"][0]["value"]: float(ts["values"][0]["value"][0]["value"]) for ts in j["value"]["timeSeries"]}
        days[d] = {"by_site_cfs": vals, "above_the_bend_cfs": round(sum(vals[s] for s in GAUGES), 1)}
    q = sum(at[s] for s in GAUGES)
    # the measured hydraulic geometry at the two Snake gauges, at flows near his
    geo = {}
    for site in ("13011000", "13013650"):
        j = json.loads(_fetch(OGC.format(site=site), U / f"chan-{site}.json"))
        r = []
        for f in j["features"]:
            p = f["properties"]
            try:
                fq, w, a, v = (float(p[k]) for k in ("channel_flow", "channel_width", "channel_area", "channel_velocity"))
            except (TypeError, ValueError):
                continue
            if w > 0 and a > 0 and 0.75 * q <= fq * CFS <= 1.33 * q * CFS / CFS * CFS and 0.75 * q <= fq <= 1.33 * q:
                r.append((p["time"][:10], fq, w * 0.3048, a * 0.3048 ** 2, v * 0.3048))
        if r:
            geo[site] = {"measurements": len(r), "years": [r[0][0][:4], r[-1][0][:4]] if r else None,
                         "flow_cfs_median": float(np.median([x[1] for x in r])),
                         "width_m_median": round(float(np.median([x[2] for x in r])), 1),
                         "mean_depth_m_median": round(float(np.median([x[3] / x[2] for x in r])), 2),
                         "velocity_ms_median": round(float(np.median([x[4] for x in r])), 2),
                         "what": "USGS field measurements (channel-measurements, the OGC API) at flows within -25 % to "
                                 "+33 % of his: width, area over width, mean velocity"}
    return {
        "name": "the Snake past the bend at 16:08 MDT on 8 August 2025 (MEASURED upstream, summed)",
        "discharge_cfs": round(q, 1), "discharge_m3s": round(q * CFS, 2),
        "derivation": (f"the instantaneous values (15 min, approved) of the three gauges whose water reaches the bend, each "
                       f"read at 16:08:21 between its 16:00 and 16:15 values: Snake near Moran {at['13011000']:.0f}, Pacific "
                       f"Creek {at['13011500']:.1f}, Buffalo Fork above Lava Creek {at['13011900']:.0f}; sum {q:.0f} cfs. "
                       "Steady all afternoon (each gauge's 12:00 to 20:00 range below), so the hours the water takes to "
                       "reach the bend do not matter. Not gauged: Lava Creek and the lower Buffalo Fork, and the 10 km of "
                       "valley between the dam and the bend (small in August); the Moose gauge 25 km below, "
                       f"{at['13013650']:.0f} cfs, bounds it from above."),
        "gauges": out,
        "survey_days": {**days, "what": "the same three gauges' daily means on the survey's days: NAIP's (19 July 2022) and "
                                        "the lidar's (23 September 2022). The lidar flew at his minute's flow to within 0.2 %, so "
                                        "its water surface is the water surface he saw (by Manning, under a millimetre apart)"},
        "hydraulic_geometry_measured": geo,
        "sources": [f"USGS NWIS instantaneous and daily values (parameter 00060), sites {sites}: {NWIS}/iv/ and {NWIS}/dv/; "
                    "site data {NWIS}/site/; USGS field measurements, api.waterdata.usgs.gov/ogcapi/v0 channel-measurements; "
                    "public domain (U.S. Geological Survey); cached in pipeline/terrain_cache/source/wyoming-bend/usgs/"],
    }


def _centreline(wet, ground):
    """The river's main centreline from the north edge to the west edge, ordered downstream, smoothed and resampled
    at 1 m: east, north, tangent, signed curvature (positive turning left), the water's level, arc length."""
    from scipy import ndimage as ndi
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import dijkstra
    from skimage.morphology import disk, skeletonize
    clean = ndi.binary_closing(ndi.binary_opening(wet, structure=disk(4)), structure=disk(6))
    sk = skeletonize(clean)
    rr, cc = np.nonzero(sk)
    idx = -np.ones(sk.shape, np.int64)
    idx[rr, cc] = np.arange(len(rr))
    a, b, w = [], [], []
    for dr in (-1, 0, 1):
        for dc in (-1, 0, 1):
            if dr == dc == 0:
                continue
            r2, c2 = rr + dr, cc + dc
            ok = (r2 >= 0) & (r2 < sk.shape[0]) & (c2 >= 0) & (c2 < sk.shape[1])
            ok[ok] = sk[r2[ok], c2[ok]]
            a.append(np.arange(len(rr))[ok]); b.append(idx[r2[ok], c2[ok]]); w.append(np.full(ok.sum(), math.hypot(dr, dc)))
    G = coo_matrix((np.concatenate(w), (np.concatenate(a), np.concatenate(b))), shape=(len(rr), len(rr))).tocsr()
    start = int(np.argmax(cc))   # the skeleton cell furthest north (column = north)
    end = int(np.argmin(rr))     # the furthest west (row = east)
    dist, pred = dijkstra(G, indices=start, return_predecessors=True)
    if not np.isfinite(dist[end]):
        raise BendError("the river's skeleton does not run from the north edge to the west edge")
    path = [end]
    while path[-1] != start:
        path.append(int(pred[path[-1]]))
    path = path[::-1]
    E, N = GRID["west"] + rr[path] * CELL, GRID["south"] + cc[path] * CELL
    s = np.concatenate([[0], np.cumsum(np.hypot(np.diff(E), np.diff(N)))])
    S = np.arange(0, s[-1], 1.0)
    e1, n1 = np.interp(S, s, E), np.interp(S, s, N)
    sig = 25.0
    e1, n1 = ndi.gaussian_filter1d(e1, sig, mode="nearest"), ndi.gaussian_filter1d(n1, sig, mode="nearest")
    de, dn = np.gradient(e1), np.gradient(n1)
    dde, ddn = np.gradient(de), np.gradient(dn)
    sp = np.hypot(de, dn)
    kap = (de * ddn - dn * dde) / np.maximum(sp, 1e-9) ** 3
    te, tn = de / sp, dn / sp
    return {"e": e1, "n": n1, "te": te, "tn": tn, "kappa": kap, "s": S, "smooth_m": sig, "skeleton": sk, "clean": clean}


def _model():
    from scipy import ndimage as ndi
    from scipy.spatial import cKDTree
    from skimage.morphology import skeletonize
    rec = discharge_record()
    Q = rec["discharge_m3s"]
    gmeta, ground = read_heights("ground")
    rv = np.load(CACHE / "river.npz")
    wet = rv["lidar"].astype(bool)
    E, N = LAT.en()
    cl = _centreline(wet, ground)
    tree = cKDTree(np.column_stack([cl["e"], cl["n"]]))
    wr, wcix = np.nonzero(wet)
    we, wn = E[wr, wcix], N[wr, wcix]
    dd, k = tree.query(np.column_stack([we, wn]))
    # the water's level along the river: the hydro-flattened DEM's median at each metre of the centreline, smoothed
    # over 40 m and made to fall downstream (the TIN's steps go)
    nS = len(cl["s"])
    cnt = np.bincount(k, minlength=nS)
    lvl = np.full(nS, np.nan)
    order = np.argsort(k)
    gk = ground[wr, wcix][order]
    starts = np.searchsorted(k[order], np.arange(nS))
    ends = np.searchsorted(k[order], np.arange(nS), side="right")
    for i in range(nS):
        if ends[i] > starts[i]:
            lvl[i] = np.median(gk[starts[i]:ends[i]])
    ok = np.isfinite(lvl)
    lvl = np.interp(np.arange(nS), np.flatnonzero(ok), lvl[ok])
    lvl = ndi.gaussian_filter1d(lvl, 40.0, mode="nearest")
    lvl = np.minimum.accumulate(lvl)
    fall = float(lvl[0] - lvl[-1])
    slope = fall / float(cl["s"][-1])
    # each wet cell's place across its own thread: its distance from the thread's medial line over the half-width
    # there (the medial line pruned to where the water is locally widest, so a ragged bank grows no spurs)
    din = ndi.distance_transform_edt(cl["clean"] | wet) * CELL
    med = skeletonize(cl["clean"]) & (din >= 0.5 * ndi.maximum_filter(din, size=int(20 / CELL)))
    dmed, (ir, ic) = ndi.distance_transform_edt(~med, return_indices=True)
    half = np.maximum(din[ir, ic], 1.0)
    u = np.clip(dmed[wr, wcix] * CELL / half[wr, wcix], 0, 1)
    # which side of the river: left or right of the flow, by the main centreline's tangent at the nearest metre
    ve, vn = we - E[ir[wr, wcix], ic[wr, wcix]], wn - N[ir[wr, wcix], ic[wr, wcix]]
    left = np.sign(cl["te"][k] * vn - cl["tn"][k] * ve)
    n_left = left * dmed[wr, wcix] * CELL
    kap = cl["kappa"][k]
    # the bend's scour (Engelund 1974, Ikeda 1984): dh/dn = A h / r toward the outside of the bend, so
    # h ~ exp(-A kappa n_left) (kappa > 0 turning left: the outside is to the right); times the banks' taper
    expo = np.clip(-BEND_A * kap * n_left, -1.6, 1.6)
    h_raw = np.exp(expo) * np.clip(1 - u ** DEPTH_SHAPE_P, 0, 1)
    # smoothed over 3 m inside the water (normalised, so the banks keep their own values): the medial line's branches
    # and the side of the river flip from one cell to the next where a branch ends, which left straight-edged facets;
    # then brought to nothing at the bank over its first 2 m
    F = np.zeros_like(ground)
    F[wr, wcix] = h_raw
    wf = wet.astype(np.float64)
    F = ndi.gaussian_filter(F, 3.0 / CELL) / np.maximum(ndi.gaussian_filter(wf, 3.0 / CELL), 1e-6)
    dbank = ndi.distance_transform_edt(wet) * CELL
    h_raw = F[wr, wcix] * (1 - np.exp(-dbank[wr, wcix] / 2.0))
    # each section scaled so that it carries the measured discharge by Manning at the reach's slope: the cells nearest
    # each metre of the centreline are its section (their area over the metre is its width), and the scale c solves
    # sum over the section of (1/n) (c h_raw)^(5/3) S^(1/2) dW = Q; c smoothed over 15 m along the river
    width = ndi.gaussian_filter1d(cnt * CELL ** 2 / 1.0, 15.0, mode="nearest")
    conv = np.bincount(k, weights=h_raw ** (5 / 3) * CELL ** 2, minlength=nS)
    conv = ndi.gaussian_filter1d(conv, 15.0, mode="nearest")
    c = (Q * MANNING_N / (math.sqrt(slope) * np.maximum(conv, 1e-3))) ** 0.6
    h = c[k] * h_raw
    d_mean = np.bincount(k, weights=h, minlength=nS) / np.maximum(cnt, 1)
    d_mean = ndi.gaussian_filter1d(np.where(cnt > 0, d_mean, np.median(d_mean[cnt > 0])), 15.0, mode="nearest")
    surf_w = lvl[k]
    depth = np.zeros_like(ground)
    depth[wr, wcix] = h
    surface = np.full_like(ground, np.nan)
    surface[wr, wcix] = surf_w
    bed = ground.copy()
    bed[wr, wcix] = np.minimum(ground[wr, wcix], surf_w - h)
    vel = Q / np.maximum(width * d_mean, 1e-6)
    # numbers to report: the pool under his bluff, the bar's side, the reach
    fixd = np.hypot(we - FIX["east"], wn - FIX["north"])
    pool = fixd < 60
    outer = pool & (-kap * n_left > 0)   # toward the outside of the bend
    inner = pool & (-kap * n_left < 0)
    log(f"water: Q {Q} m3/s ({rec['discharge_cfs']} cfs); centreline {cl['s'][-1]:.0f} m, fall {fall:.2f} m, slope "
        f"{slope:.5f}; width median {np.median(width):.1f} m; mean depth (Manning n {MANNING_N}) median {np.median(d_mean):.2f} m; "
        f"velocity {np.median(vel):.2f} m/s; depth max {h.max():.2f} m; within 60 m of his fix: deepest {h[pool].max():.2f} m, "
        f"outer half p90 {np.percentile(h[outer], 90):.2f}, inner half p90 {np.percentile(h[inner], 90):.2f}")
    return rec, cl, ground, wet, depth, surface, bed, dict(lvl=lvl, slope=slope, fall=fall, width=width, d_mean=d_mean,
                                                         vel=vel, k=k, h=h, wr=wr, wc=wcix, n_left=n_left, kap=kap, u=u)



def _edge_spans(line, coord):
    spans, start = [], None
    for k, w in enumerate(list(line) + [False]):
        if w and start is None:
            start = k
        if not w and start is not None:
            spans.append([float(coord[start]), float(coord[k - 1])])
            start = None
    return spans


def water(args=None):
    from scipy import ndimage as ndi
    from scipy.ndimage import map_coordinates
    rec, cl, ground, wet, depth, surface, bed, X = _model()
    Q = rec["discharge_m3s"]
    E, N = LAT.en()
    e0, n0 = wc.centre(CUT)
    # the domain: the water inside the cut, padded 6 m, on whole metres, inside the cut
    r0, r1, c0, c1 = LAT.window(CUT)
    inside = np.zeros_like(wet)
    inside[r0:r1 + 1, c0:c1 + 1] = wet[r0:r1 + 1, c0:c1 + 1]
    rr, cc = np.nonzero(inside)
    dom = {"west": max(CUT["west"], math.floor(E[rr, 0].min() - 6)), "east": min(CUT["east"], math.ceil(E[rr, 0].max() + 6)),
           "south": max(CUT["south"], math.floor(N[0, cc].min() - 6)), "north": min(CUT["north"], math.ceil(N[0, cc].max() + 6))}
    dom = {k: float(v) for k, v in dom.items()}
    sub = wc.Lattice(dom, cell=WATER_CELL)
    Es, Ns = sub.en()
    ci, rj = LAT.ij(Es, Ns)

    def at(a, order=1):
        return map_coordinates(a, [rj, ci], order=order, mode="nearest")
    wet_s = at(wet.astype(np.float32)) > 0.5
    bed_s = at(bed)
    dep_s = np.where(wet_s, np.maximum(at(depth), 0.0), 0.0)
    surf_s = np.where(wet_s, bed_s + dep_s, bed_s)
    # inflow and outflow: where the water crosses the cut's edges, and which edge stands higher
    edges = {"north": (wet[r0:r1 + 1, c1], E[r0:r1 + 1, 0], "+x", "z", e0),
             "west": (wet[r0, c0:c1 + 1], N[0, c0:c1 + 1], "-z", "x", n0),
             "south": (wet[r0:r1 + 1, c0], E[r0:r1 + 1, 0], "-x", "z", e0),
             "east": (wet[r1, c0:c1 + 1], N[0, c0:c1 + 1], "+z", "x", n0)}
    lvl_edge = {}
    for k_, (line, coord, *_r) in edges.items():
        if line.any():
            if k_ in ("north", "south"):
                cells = surface[r0:r1 + 1, c1 if k_ == "north" else c0][line]
            else:
                cells = surface[r0 if k_ == "west" else r1, c0:c1 + 1][line]
            lvl_edge[k_] = float(np.nanmean(cells))
    if len(lvl_edge) < 2:
        raise BendError(f"the river crosses {len(lvl_edge)} edge(s) of the cut")
    e_in, e_out = max(lvl_edge, key=lvl_edge.get), min(lvl_edge, key=lvl_edge.get)

    def span(edge):
        line, coord, wedge, wax, off = edges[edge]
        sp = _edge_spans(line, coord)
        a_, b_ = min(x[0] for x in sp), max(x[1] for x in sp)
        return {"edge": edge, "world_edge": wedge, "span_en": [a_, b_], "span_world": [a_ - off, b_ - off],
                "span_what": f"along the edge: gate {'east' if wax == 'z' else 'north'} (span_en) and world {wax} (span_world)",
                "threads_en": sp, "level_up_m": round(lvl_edge[edge], 3)}
    inflow = {**span(e_in), "discharge_m3s": Q, "discharge_what": "the whole river: every thread enters through this edge"}
    outflow = span(e_out)
    # Manning through sections square to the river every 100 m, as a check of the modelled bed against the measured
    # discharge (the cut's edges cross the channel obliquely, so they are not used for it)
    sections = []
    for i in range(50, len(cl["s"]), 100):
        t = np.arange(-90, 90.01, 0.25)
        se, sn = cl["e"][i] - cl["tn"][i] * t, cl["n"][i] + cl["te"][i] * t
        ci_, rj_ = LAT.ij(se, sn)
        dsec = map_coordinates(depth, [rj_, ci_], order=1, cval=0.0)
        sections.append({"s_m": int(cl["s"][i]), "at_en": [round(float(cl["e"][i])), round(float(cl["n"][i]))],
                         "width_m": round(float((dsec > 0.01).sum() * 0.25), 1), "max_depth_m": round(float(dsec.max()), 2),
                         "mean_depth_m": round(float(dsec[dsec > 0.01].mean()), 2),
                         "manning_m3s": round(float(np.sum(dsec ** (5 / 3)) * math.sqrt(X["slope"]) / MANNING_N * 0.25), 1)})
    q_edge = float(np.median([x["manning_m3s"] for x in sections]))
    # flow direction: the main centreline's tangent, downstream
    k_s = None
    from scipy.spatial import cKDTree
    tree = cKDTree(np.column_stack([cl["e"], cl["n"]]))
    _, k_s = tree.query(np.column_stack([Es.ravel(), Ns.ravel()]))
    te, tn = cl["te"][k_s].reshape(Es.shape), cl["tn"][k_s].reshape(Es.shape)
    flow = np.zeros((sub.H, sub.W, 3), np.uint8)
    flow[..., 0] = np.round(128 + 127 * te).astype(np.uint8)
    flow[..., 1] = np.round(128 + 127 * tn).astype(np.uint8)
    flow[..., 2] = np.round(np.clip(dep_s / 4.0, 0, 1) * 255).astype(np.uint8)
    stand = ["THE RIVERBED IS MODELLED: the lidar returns the water's surface (the DEM is hydro-flattened over the river), so "
             f"the bed under it is a model: each section deep enough to carry the discharge measured upstream at his minute "
             f"({Q} m3/s) by Manning (n {MANNING_N}) at the water's measured slope, over the lidar's width; across each section "
             f"the bend's scour, h ~ exp(A n / r) toward the outside (Engelund 1974, Ikeda 1984; A = {BEND_A:g}), times the "
             f"banks' taper 1 - u^{DEPTH_SHAPE_P:g}. Deepest on the outside of the bend under his bluff, shelving up onto the "
             "bar on the inside. Nothing measured it.",
             "The water's edge, the bar and the channel are the lidar's of 23 September 2022, at his minute's flow to 0.2 %; "
             "the river moves its bars every spring, and he stood there on 8 August 2025."]
    bmeta, _ = write_heights("bed", bed, LAT, says="THE ISLAND'S HEIGHTFIELD: ground.bin with the river's MODELLED bed under "
                             "its surface (water.depth)", sources=[wc.DEM_SOURCE, wc.NAIP_SOURCE], stand_ins=stand)
    smeta, _ = write_heights("surface0", surf_s, sub, says="the water's first state over its domain at 1 m: the lidar's water "
                             "surface (the flight day's flow is his minute's), smoothed along the river and made to fall "
                             "downstream; dry cells carry the bed (depth 0)", sources=[wc.DEM_SOURCE, wc.NAIP_SOURCE],
                             stand_ins=stand)
    cmeta, _ = write_heights("channel-bed", bed_s, sub, says="bed.bin over the water's domain at 1 m (for the water's solver)",
                             sources=[wc.DEM_SOURCE, wc.NAIP_SOURCE], stand_ins=stand)
    fdoc = write_png("flow.png", flow, "over the water's domain (surface0's lattice at 1 m, row 0 west, column 0 south): R = "
                     "128 + 127 * east, G = 128 + 127 * north of the river's downstream direction (world +z, +x), B = the "
                     "modelled depth over 4 m (0 dry)")
    h, k, wd = X["h"], X["k"], X["width"]
    fixd = np.hypot(E[X["wr"], X["wc"]] - FIX["east"], N[X["wr"], X["wc"]] - FIX["north"])
    outer = -X["kap"] * X["n_left"] > 0
    doc = load_doc()
    sheets = doc.setdefault("sheets", {})
    for key, meta in (("bed", bmeta), ("surface0", smeta), ("channel_bed", cmeta)):
        sheets[key] = {"file": f"{meta['bin'][:-4]}.json", "url": URL_BASE + f"{meta['bin'][:-4]}.json", "bin": meta["bin"],
                       "bytes": meta["bin_bytes"], "says": meta["says"], "rect_en": meta["rect_en_m"],
                       "width": meta["width"], "height": meta["height"], "cell_m": meta["cell_m"][0],
                       "min_m": meta["min_m"], "max_m": meta["max_m"], "format": "the engine's heightfield (pipeline/island_heights.py)"}
    sheets["bed"]["island_heightfield"] = "yes: the island's ground is this (ISLANDS.md 9); ground.bin is the lidar's surface"
    sheets["flow"] = {**fdoc, "geo": sub.geo()}
    p50 = lambda a: round(float(np.median(a)), 3)
    doc["water"] = {
        "record": rec,
        "domain": {"en": dom, "world": wc.world_rect(dom, CUT), "world_what": "[x0, z0, x1, z1], metres in the slab's world",
                   "size_m": [dom["north"] - dom["south"], dom["east"] - dom["west"]],
                   "what": "the river inside the cut, padded 6 m, on whole metres (the bend fills most of the slab)"},
        "grid": {"cell_m": WATER_CELL, "nx_nz": [sub.W, sub.H],
                 "what": "[nx along world x (north), nz along world z (east)], samples on the border (surface0.json)",
                 "cell_the_channel_needs": ("1 m: the channel is 39 to 87 m wide (median %.0f m), so 1 m gives 40 to 90 cells "
                                            "across and holds the bar's shelving edge and the pool under the bluff; 2 m (20 to "
                                            "45 across) is the coarsest that keeps the section's shape" % float(np.median(wd)))},
        "inflow": inflow, "outflow": outflow,
        "surface0": {"bin": smeta["bin"], "meta": smeta["name"].split("/")[-1] + ".json", "url": URL_BASE + "surface0.json",
                     "what": ("the starting surface at his minute's flow: the lidar's water surface (23 September 2022 at "
                              f"{rec['survey_days']['2022-09-23']['above_the_bend_cfs']} cfs against his {rec['discharge_cfs']}), "
                              "so no drawdown is needed: by Manning (d ~ Q^0.6) the two stages differ by under a millimetre"),
                     "drawdown_m": 0.0},
        "channel_bed": {"bin": cmeta["bin"], "meta": "channel-bed.json", "url": URL_BASE + "channel-bed.json"},
        "manning": {"n": MANNING_N, "n_why": "Chow (1959), natural channels: clean, winding, some pools and shoals (0.033 to 0.045), its lowest",
                    "slope": round(X["slope"], 6), "slope_what": (f"the water's fall along the main centreline, {X['fall']:.2f} m over "
                                                                  f"{cl['s'][-1]:.0f} m (the hydro-flattened DEM's median per metre, "
                                                                  "smoothed over 40 m and falling downstream)"),
                    "mean_depth_m_p10_50_90": [round(float(x), 2) for x in np.percentile(X["d_mean"], [10, 50, 90])],
                    "velocity_ms_p10_50_90": [round(float(x), 2) for x in np.percentile(X["vel"], [10, 50, 90])],
                    "check_sections": sections,
                    "check_what": ("Manning's discharge (d^(5/3) S^(1/2) / n per metre of width) through sections square to the "
                                   "main centreline every 100 m, against the measured discharge: the bed is scaled per metre of "
                                   "river to carry it, so the sections differ from it only by the smoothing and the braid"),
                    "against_gauges": rec["hydraulic_geometry_measured"]},
        "depth": {
            "model": stand[0],
            "width_m_p10_50_90": [round(float(x), 1) for x in np.percentile(wd, [10, 50, 90])],
            "depth_m_max": round(float(h.max()), 2),
            "depth_m_p50_90_99_where_wet": [round(float(x), 2) for x in np.percentile(h, [50, 90, 99])],
            "by_his_bluff": {"what": "the water within 60 m of his fix",
                             "deepest_m": round(float(h[fixd < 60].max()), 2),
                             "outside_half_p90_m": round(float(np.percentile(h[(fixd < 60) & outer], 90)), 2),
                             "inside_half_p90_m": round(float(np.percentile(h[(fixd < 60) & ~outer], 90)), 2)},
            "bend_radius_m_at_tightest": round(float(1 / np.abs(cl["kappa"]).max()), 0),
            "transverse_factor_A": BEND_A, "bank_taper_p": DEPTH_SHAPE_P},
        "flow": {"what": "flow.png: the main centreline's downstream tangent (from the north edge round the bend to the west edge)"},
        "stand_ins": stand,
        "frame": str(WATER_JPG.relative_to(REPO)),
    }
    save_doc(doc)
    draw_water(bed, depth, wet, cl, dom)
    log(f"water: domain {dom} ({sub.W} x {sub.H} at {WATER_CELL} m); in {e_in} {inflow['span_en']}, out {e_out} "
        f"{outflow['span_en']}; Manning through the sections, median {q_edge:.1f} m3/s vs {Q}")
    return doc["water"]


def draw_water(bed, depth, wet, cl, dom):
    from scipy import ndimage as ndi
    P = 900
    hs = wc.hillshade(bed, CELL)
    d = np.clip(depth / 2.6, 0, 1)
    col = np.stack([0.75 * hs + 0.2] * 3, -1)
    blue = np.stack([0.05 + 0.45 * (1 - d), 0.25 + 0.5 * (1 - d), 0.45 + 0.5 * (1 - d)], -1)
    col = np.where(wet[..., None], blue * (0.6 + 0.4 * hs[..., None]), col)
    img = Image.fromarray(np.clip(wc.north_up(col) * 255, 0, 255).astype(np.uint8)).resize((P, P), Image.LANCZOS)
    dr = ImageDraw.Draw(img)
    v = ws.View(GRID["west"], GRID["north"], (GRID["east"] - GRID["west"]) / P, P, P)
    xs, ys = v.px(cl["e"], cl["n"])
    dr.line(list(zip(xs.tolist(), ys.tolist())), fill=(255, 220, 0), width=1)
    a0, b0 = v.px(CUT["west"], CUT["north"]); a1, b1 = v.px(CUT["east"], CUT["south"])
    dr.rectangle([float(a0), float(b0), float(a1), float(b1)], outline=(255, 80, 80), width=2)
    a0, b0 = v.px(dom["west"], dom["north"]); a1, b1 = v.px(dom["east"], dom["south"])
    dr.rectangle([float(a0), float(b0), float(a1), float(b1)], outline=(80, 255, 120), width=1)
    fx, fy = v.px(FIX["east"], FIX["north"])
    dr.ellipse([fx - 5, fy - 5, fx + 5, fy + 5], outline=(255, 0, 0), width=2)
    # a section across the bend by his bluff, and its profile
    E, N = LAT.en()
    t = np.linspace(0, 1, 400)
    se, sn = -1630 + (-1760 + 1630) * t, 1365 + (1330 - 1365) * t
    ci, rj = LAT.ij(se, sn)
    from scipy.ndimage import map_coordinates
    _, ground = read_heights("ground")
    gb = map_coordinates(ground, [rj, ci], order=1)
    bb = map_coordinates(bed, [rj, ci], order=1)
    xs, ys = v.px(se, sn)
    dr.line([(xs[0], ys[0]), (xs[-1], ys[-1])], fill=(255, 255, 255), width=1)
    W, H = P + 640, P + 60
    sheet = Image.new("RGB", (W, H), (18, 18, 18))
    sheet.paste(img, (10, 50))
    d2 = ImageDraw.Draw(sheet)
    ws._text(d2, (10, 10), "The river bend: the MODELLED bed (depth in blue, deeper darker), the centreline, the water's domain", 22, bold=True, stroke=0)
    # profile panel
    x0, y0, pw, ph = P + 30, 120, 590, 360
    dist = t * math.hypot(130, 35)
    lo, hi = float(bb.min()) - 0.5, float(gb.max()) + 0.5
    px_ = lambda x: x0 + x / dist[-1] * pw
    py_ = lambda z: y0 + (hi - z) / (hi - lo) * ph
    lvl = float(np.nanmax(np.where(map_coordinates(wet.astype(np.float32), [rj, ci], order=0) > 0.5, gb, np.nan)))
    d2.rectangle([x0, y0, x0 + pw, y0 + ph], outline=(90, 90, 90))
    d2.line([(px_(a), py_(b)) for a, b in zip(dist, gb)], fill=(200, 170, 120), width=2)
    d2.line([(px_(a), py_(b)) for a, b in zip(dist, bb)], fill=(120, 200, 255), width=2)
    d2.line([(px_(0), py_(lvl)), (px_(dist[-1]), py_(lvl))], fill=(60, 120, 255), width=1)
    ws._text(d2, (x0, y0 - 52), "the section from his bluff (left) west-south-west across the river onto the bar", 17, stroke=0)
    ws._text(d2, (x0, y0 - 28), f"tan: the lidar's surface; blue: the modelled bed; line: the water ({hi - lo:.1f} m tall, {dist[-1]:.0f} m wide)", 15, (200, 200, 200), stroke=0)
    ws._fit_jpeg(sheet, WATER_JPG, 1_200_000)



# ---------------------------------------------------------------- 4. trees

TREE_AREA = dict(GRID)
# the class rule's numbers: the crowns on his 007 and 008 tree rows, read by the second lead (wyoming-log.md, 17:10):
# cottonwood (his frames' broadleaf crowns) against the conifer forest
STRUCTURE = {"radius_m": (2.4, 1.5), "height_over_radius": (5.4, 7.0), "top_fall": (0.12, 0.16), "returns_per_m2": (31.0, 17.0)}


def classify_structure(T):
    """conifer 0, deciduous 1, willow 2, shrub 3, and a confidence 0..1. THE SWAPPABLE RULE (builder T's
    pipeline/wyoming_treeclass.py replaces it when it lands).

    Over 4 m, from the lidar's STRUCTURE only (NAIP's colour cannot tell this valley's cottonwoods from its spruce):
    for each of four measures the crown's place between the cottonwoods' mean and the conifers' (STRUCTURE, from his
    007 and 008: radius 2.4 against 1.5 m, height over radius 5.4 against 7.0, top fall 0.12 against 0.16, lidar returns
    a square metre 31 against 17), as z = (x - midpoint) / half the gap, signed toward the cottonwoods; their mean s > 0
    is deciduous. Confidence |s| / 1.5. Under 4 m (NAIP over the crown, as the creek's rule): leafy and bright willow,
    dark and pointed a young conifer, else shrub."""
    h = T["height"]
    r = np.maximum(T["radius"], 0.25)
    dens = T["returns"] / np.maximum(T["area"], 0.25)
    z = []
    for x, (dec, con) in ((r, STRUCTURE["radius_m"]), (h / r, STRUCTURE["height_over_radius"]),
                          (T["drop"], STRUCTURE["top_fall"]), (dens, STRUCTURE["returns_per_m2"])):
        z.append(np.clip((x - (dec + con) / 2) / ((dec - con) / 2), -3, 3))
    s = np.mean(z, axis=0)
    cls = np.where(s > 0, 1, 0).astype(np.int32)
    conf = np.clip(np.abs(s) / 1.5, 0, 1)
    low = h < 4.0
    nir, nv, drop = T["nir"], T["nir_vis"], T["drop"]
    leafy = (nir >= 160) & (nv >= 1.4)
    young = (nir < 150) & (drop >= 0.15)
    cls[low & leafy] = 2
    cls[low & ~leafy & young] = 0
    cls[low & ~leafy & ~young] = 3
    m = np.minimum(np.abs(nir - 160) / 20, np.abs(nv - 1.4) / 0.15)
    conf[low] = np.clip(m[low], 0, 1)
    return cls, conf, {"score": s, "z": z, "returns_per_m2": dens}


def trees(args=None):
    """Every crown of 1.5 m or more over the lattice, by the creek's segmentation (wyoming_creek.crown_table, pointed
    at this lattice), classed by builder T's fitted rule (pipeline/wyoming_treeclass.py classify: over 4 m the lidar's
    structure, s = 1.924 z(gfrac) + 1.107 z(first) + 1.463 z(fill) + 0.753 > 0 a cottonwood; under 4 m NAIP's leafiness
    and the top's fall), as the creek's cut is (round three, builder W; classify_structure above is round three's
    first, midpoint rule, kept for the record); trees.bin in the creek's layout."""
    from . import wyoming_treeclass as tc
    lean = (load_doc().get("masks", {}).get("stats", {}).get("naip_lean") or {})
    saved = (wc.TREE_AREA, wc.load_doc)
    wc.TREE_AREA = TREE_AREA
    wc.load_doc = lambda: {"masks": {"stats": {"naip_lean": lean}}}
    try:
        T, _ = wc.crown_table(log)
    finally:
        wc.TREE_AREA, wc.load_doc = saved
    cls, conf = tc.classify(T)
    old_cls, _old_conf, _ = classify_structure(T)
    log(f"trees: the fitted rule against the midpoint rule over 4 m: {float((cls == old_cls)[T['height'] >= 4.0].mean()):.3f} agree")
    rule_doc = ("pipeline/wyoming_treeclass.py classify (builder T's rule, fitted on his 007 and 008 tree rows, checked on 010: "
                "0.849 agree): " + tc.classify.__doc__.split("\n\n", 1)[0].replace("\n    ", " ").strip()
                + " Over 4 m: s = 1.924 z(gfrac) + 1.107 z(first) + 1.463 z(fill) + 0.753 > 0 is a cottonwood.")
    T["class"], T["conf"] = cls.astype(np.float64), conf
    base = T["base"].copy()
    nob = ~np.isfinite(base)
    for k_, f in {0: 0.1, 1: 0.3, 2: 0.0, 3: 0.0}.items():
        base[nob & (cls == k_)] = f * T["height"][nob & (cls == k_)]
    T["base"] = np.clip(base, 0, 0.9 * T["height"])
    order = np.lexsort((T["north"], T["east"]))
    a = np.stack([T[f][order] for f in wc.TREE_FIELDS], 1).astype("<f4")
    data = a.tobytes()
    _write(OUT / "trees.bin", data)
    inside = (T["east"] >= CUT["west"]) & (T["east"] <= CUT["east"]) & (T["north"] >= CUT["south"]) & (T["north"] <= CUT["north"])
    tall = T["height"] >= 4.0
    counts = lambda m: {c: int(((cls == k_) & m).sum()) for k_, c in enumerate(wc.TREE_CLASSES)}
    dens = T["returns"] / np.maximum(T.get("area", np.pi * T["radius"] ** 2), 0.25)
    feat = lambda m: {"radius_m": round(float(np.median(T["radius"][m])), 2),
                      "height_over_radius": round(float(np.median((T["height"] / np.maximum(T["radius"], 0.25))[m])), 2),
                      "top_fall": round(float(np.median(T["drop"][m])), 3),
                      "returns_per_m2": round(float(np.median(dens[m])), 1), "n": int(m.sum())}
    doc = load_doc()
    doc["trees"] = {
        "file": "trees.bin", "url": URL_BASE + "trees.bin", "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest(),
        "count": int(len(order)), "fields": list(wc.TREE_FIELDS),
        "encoding": "float32 little-endian, one row of the fields per crown, sorted by east then north (the creek's trees.bin layout)",
        "field_what": "as creek.json trees.field_what (east, north: the top; up: the bare earth there; height; radius from the "
                      "crown's area; base from the lidar's returns; class 0 conifer, 1 deciduous, 2 willow, 3 shrub; conf; "
                      "crown centroid; NAIP ndvi and nir_vis; lidar returns in the crown)",
        "area_en": TREE_AREA, "method": "wyoming_creek.crown_table over this lattice (its docstring and creek.json trees.method)",
        "rule": rule_doc,
        "counts": {"all": counts(np.ones(len(cls), bool)), "in_cut": counts(inside)},
        "structure_medians_by_class_over_4m": {"conifer": feat(tall & (cls == 0)), "deciduous": feat(tall & (cls == 1)),
                                               "rule_means_from_his_007_008": STRUCTURE},
        "heights_m_percentiles_10_50_90": {c: [round(float(x), 1) for x in np.percentile(T["height"][cls == k_], [10, 50, 90])]
                                            for k_, c in enumerate(wc.TREE_CLASSES) if (cls == k_).any()},
        "checks": {"mean_confidence_by_class": {c: round(float(conf[cls == k_].mean()), 2) for k_, c in enumerate(wc.TREE_CLASSES) if (cls == k_).any()},
                   "low_confidence_under_0.25_over_4m": int(((conf < 0.25) & tall).sum()),
                   "against_his_photograph": "see pose.tree_classes (the crowns on his frame's tree row, by class)"},
        "sources": [wc.CHM_SOURCE, wc.NAIP_SOURCE],
    }
    save_doc(doc)
    np.savez_compressed(CACHE / "trees.npz", **{k_: np.asarray(v)[order] for k_, v in T.items() if np.ndim(v) == 1 and len(v) == len(order)})
    log(f"trees: {len(order)} crowns; in the cut {doc['trees']['counts']['in_cut']}; medians over 4 m "
        f"{doc['trees']['structure_medians_by_class_over_4m']}")
    return T



# ---------------------------------------------------------------- 5. his pose

PHOTO_W = 3200            # the rendition the pose is solved on (3200 x 1800 of his 8064 x 4536)
EYE_OVER_GROUND = 1.5     # the phone at his eye, standing
BAND = (540, 960)         # rows searched for the range's skyline and the tree row


def photo_rows(im):
    """Per column of the rendition: the range's skyline row (sky or cloud above, the range's blue-grey rock below) and
    the first tree row (dark, not blue, under the skyline). NaN where a column has none. No model enters this."""
    from scipy import ndimage as ndi
    a = im.astype(np.float32)
    R, G, B = a[..., 0], a[..., 1], a[..., 2]
    sky = (B >= 182) | (R >= 150)
    rock = (B < 178) & (R < 128) & (B - R > 30) & (G > 85)
    tree = ((R + G + B) / 3 < 72) & (B - R < 25)
    H = 6
    y0, y1 = BAND
    W = a.shape[1]
    sk = np.full(W, np.nan)
    tr = np.full(W, np.nan)
    sky_b = ndi.uniform_filter1d(sky.astype(np.float32), H, axis=0, origin=(H - 1) // 2)    # the H rows above
    rock_b = ndi.uniform_filter1d(rock.astype(np.float32), H, axis=0, origin=-(H // 2))     # the H rows below
    tree_b = ndi.uniform_filter1d(tree.astype(np.float32), 5, axis=0, origin=-2)
    for x in range(W):
        cand = np.flatnonzero((sky_b[y0:y1, x] > 0.8) & (rock_b[y0:y1, x] > 0.8))
        if len(cand):
            y = y0 + cand[0]
            # no sky again within 6H under it (a cloud's underside over rock would read as a skyline)
            if not sky[y + H: y + 6 * H, x].any():
                sk[x] = y
        t = np.flatnonzero(tree_b[y0:y1 + 200, x] > 0.6)
        if len(t):
            tr[x] = y0 + t[0]
    return sk, tr



SURF_BOX = {"west": -4100.0, "east": -1400.0, "south": 500.0, "north": 2800.0}  # the lidar surface for the tree row, 1 m


def lidar_surface():
    """The 2022 lidar's surface at 1 m over SURF_BOX: the highest of the 0.5 m surface model's four cells (the DEM where
    no return fell: the water), NAVD88; cached."""
    path = CACHE / "surface-1m.npz"
    if path.exists():
        z = np.load(path)
        return z["z"]
    from scipy import ndimage as ndi
    sv = wc.Survey()
    e = np.arange(SURF_BOX["west"], SURF_BOX["east"] + 0.01, 0.5)
    n = np.arange(SURF_BOX["north"], SURF_BOX["south"] - 0.01, -0.5)
    out = np.empty((len(n), len(e)), np.float32)
    for k in range(0, len(n), 800):
        nn_, ee = np.meshgrid(n[k:k + 800], e, indexing="ij")
        dsm = sv.raster("dsm-0.5m.tif").sample(ee.ravel(), nn_.ravel(), order=0)[0]
        dem = sv.raster("dem-1m.tif").sample(ee.ravel(), nn_.ravel(), order=1)[0]
        v = np.where(np.isfinite(dsm) & (dsm > ws.NODATA + 1), np.maximum(dsm, dem), dem)
        out[k:k + 800] = v.reshape(nn_.shape)
    H2, W2 = out.shape[0] // 2 * 2, out.shape[1] // 2 * 2
    z = np.nan_to_num(out[:H2, :W2], nan=-1e4).reshape(H2 // 2, 2, W2 // 2, 2).max(axis=(1, 3))
    np.savez_compressed(path, z=z)
    return z


def _true_north_offset(e, n):
    """Degrees to add to a bearing in the gate's frame to make it true at (e, n)."""
    fr = ws.frame()
    la, lo, _ = fr.geodetic(np.array([e, e]), np.array([n, n + 500.0]), np.zeros(2))
    from pipeline import wyoming_range as wr_
    y = math.sin(math.radians(lo[1] - lo[0])) * math.cos(math.radians(la[1]))
    x = math.cos(math.radians(la[0])) * math.sin(math.radians(la[1])) - math.sin(math.radians(la[0])) * math.cos(math.radians(la[1])) * math.cos(math.radians(lo[1] - lo[0]))
    return math.degrees(math.atan2(y, x))


def lidar_rows(Z, e, n, eye_navd, x, cols, gam, d_max=2600.0):
    """For each column, the highest elevation angle of the lidar's surface along its bearing (40 m to d_max) through
    the camera x, as a row of the rendition; and the distance it stands at."""
    from scipy.ndimage import map_coordinates
    from pipeline import wyoming_island_poses as wip
    az, _ = wip.pix_to_dir(x, cols.astype(np.float64), np.full(len(cols), x[5]))
    d = np.concatenate([np.arange(40.0, 400.0, 1.0), np.arange(400.0, 1200.0, 2.0), np.arange(1200.0, d_max, 4.0)])
    b = np.radians(az - gam)  # true -> the frame's bearings
    pe = e + np.sin(b)[None, :] * d[:, None]
    pn = n + np.cos(b)[None, :] * d[:, None]
    zz = map_coordinates(Z, [(SURF_BOX["north"] - pn) / 1.0, (pe - SURF_BOX["west"]) / 1.0], order=1, cval=-1e4)
    ang = np.degrees(np.arctan2(zz - eye_navd - d[:, None] ** 2 * 0.87 / (2 * 6371000.0), d[:, None]))
    k = ang.argmax(axis=0)
    a = ang[k, np.arange(len(cols))]
    _, v, _ = wip.dir_to_pix(x, az, a)
    return v, d[k]


def pose(args=None):
    from pipeline import wyoming_island_poses as wip
    from scipy.ndimage import map_coordinates
    im = np.asarray(his_band())
    Hh, Ww = im.shape[:2]
    sk, tr = photo_rows(im)
    fr = ws.frame()
    sv = wc.Survey()
    Z = lidar_surface()
    gam = _true_north_offset(FIX["east"], FIX["north"])
    half = math.atan(43.2666 * 0.8 / 2.0 / FIX["focal_35mm"])
    f_nom = (Ww / 2.0) / math.tan(half)
    cols_s = np.flatnonzero(np.isfinite(sk))[::2]
    pts = np.column_stack([cols_s.astype(np.float64), sk[cols_s]])
    cols_t = np.arange(4, Ww, 8)
    ok_t = np.isfinite(tr[cols_t])
    cols_t, row_t = cols_t[ok_t], tr[cols_t][ok_t]

    def eye_of(e, n):
        g = float(sv.ground_h(np.array([e]), np.array([n]))[0])
        la, lo, _ = fr.geodetic(np.array([e]), np.array([n]), np.array([0.0]))
        return float(la[0]), float(lo[0]), g, g + EYE_OVER_GROUND

    models = {}

    def sky_model(e, n):
        key = (round(e), round(n))
        if key not in models:
            la, lo, g, eye = eye_of(e, n)
            em = eye - wip.ground_m(la, lo)  # the eye over the 10 m model's ground there, so the eye is the lidar's + 1.5 m
            models[key] = wip.model_skyline(la, lo, em, (220.0, 315.0), 0.02, "fine", 45000.0)
        return models[key]

    def fit_sky(e, n, x0, free_f):
        m = sky_model(e, n)
        lo_ = np.array([x0[0] - 5, -10, -10, f_nom * 0.97, x0[4], x0[5]])
        hi_ = np.array([x0[0] + 5, 10, 10, f_nom * 1.03, x0[4], x0[5]])
        free = [True, True, True, free_f, False, False]
        x, e_ = wip.fit_camera(pts, m, x0, free, lo_, hi_)
        return x, e_, m

    trunc = Ww / 365.0
    x0 = np.array([FIX["heading_deg"], 0.0, 0.0, f_nom * 1.0158, Ww / 2.0, Hh / 2.0])
    # 1. the camera at the fix, on the range (heading scanned first: the compass can be a few degrees out)
    best = None
    for hd in np.arange(FIX["heading_deg"] - 4, FIX["heading_deg"] + 4.01, 0.5):
        x, e_, _ = fit_sky(FIX["east"], FIX["north"], np.r_[hd, x0[1:]], False)
        sc = wip.trunc_rms(e_, trunc)
        if best is None or sc < best[0]:
            best = (sc, x)
    x_fix, e_fix, _ = fit_sky(FIX["east"], FIX["north"], best[1], True)
    log(f"pose: at the fix, heading {x_fix[0]:.3f} pitch {x_fix[1]:.3f} roll {x_fix[2]:.3f} f {x_fix[3]:.1f} "
        f"({x_fix[3] / f_nom:.4f} of the marked); skyline truncated RMS {wip.trunc_rms(e_fix, trunc):.2f} px")
    # 2. the eye from the tree row, the camera re-fitted on the range at each candidate (bilinear between models
    # solved on a 40 m lattice: the range is 15 to 30 km off, so its skyline moves smoothly with the eye)
    lidar_ground = lambda e, n: float(sv.ground_h(np.array([e]), np.array([n]))[0])

    def score(e, n, x):
        _, _, g, eye = eye_of(e, n)
        v, dist = lidar_rows(Z, e, n, eye, x, cols_t, gam)
        r = np.minimum(np.abs(v - row_t), 40.0)
        return float(np.mean(r)), v, dist

    x_cur = x_fix.copy()
    grid = []
    for it, (half_m, step) in enumerate(((40.0, 4.0), (8.0, 1.0))):
        c_e, c_n = (FIX["east"], FIX["north"]) if it == 0 else (grid[0][1], grid[0][2])
        res = []
        for de in np.arange(-half_m, half_m + 0.01, step):
            for dn in np.arange(-half_m, half_m + 0.01, step):
                e, n = c_e + de, c_n + dn
                g = lidar_ground(e, n)
                if g < 2046.0:   # off the bluff's top (the water stands at 2038, the lip at 2050)
                    continue
                sc, _, _ = score(e, n, x_cur)
                res.append((sc, e, n))
        res.sort()
        grid = res
        # re-fit the camera on the range at the best eye, and score again with it
        x_cur, e_cur, _ = fit_sky(res[0][1], res[0][2], x_cur, True)
        log(f"pose: tree-row grid {half_m:g} m / {step:g} m: best ({res[0][1]:.0f}, {res[0][2]:.0f}) {res[0][0]:.2f} px; "
            f"camera there heading {x_cur[0]:.3f} pitch {x_cur[1]:.3f} roll {x_cur[2]:.3f}")
    e_b, n_b = grid[0][1], grid[0][2]
    sc_b, v_b, dist_b = score(e_b, n_b, x_cur)
    sc_fix, _, _ = score(FIX["east"], FIX["north"], x_fix)
    la, lo, g_b, eye_b = eye_of(e_b, n_b)
    x_b, e_sky, m_b = fit_sky(e_b, n_b, x_cur, True)
    region = [(e, n) for sc, e, n in grid if sc <= sc_b * 1.10]
    hf, vf = wip.fov(x_b, Ww, Hh)
    water_up = float(np.median(read_heights("ground")[1][np.load(CACHE / "river.npz")["lidar"]]))
    up_b = float(wc.up_of(g_b, e_b, n_b, wc.survey_doc("dem-1m.tif")))
    scale = FIX["width"] / Ww
    rec = {
        "what": ("his pose for 'The river bend under the range': the phone's fix refined. The camera (heading, pitch, roll, "
                 "focal length) from the Tetons' skyline in his frame against the 3DEP 1/3 arc-second model "
                 "(pipeline/wyoming_island_poses.py's fit, Cauchy-weighted LM); the eye from the first tree row in his frame "
                 "against the 2022 lidar surface (the 0.5 m surface model, max-pooled to 1 m) seen from each candidate eye on "
                 "the bluff's top, 4 m then 1 m grid, the camera re-fitted at the best (pipeline/wyoming_treeline.py's idea)"),
        "east": e_b, "north": n_b, "lat": round(la, 7), "lon": round(lo, 7),
        "ground_navd88_m": round(g_b, 2), "eye_navd88_m": round(eye_b, 2), "eye_over_ground_m": EYE_OVER_GROUND,
        "ground_up_m": round(up_b, 3), "eye_up_m": round(up_b + EYE_OVER_GROUND, 3),
        "eye_over_water_m": round(up_b + EYE_OVER_GROUND - water_up, 2),
        "from_fix_m": round(math.hypot(e_b - FIX["east"], n_b - FIX["north"]), 1),
        "from_fix_en_m": [round(e_b - FIX["east"], 1), round(n_b - FIX["north"], 1)],
        "heading_deg": round(float(x_b[0]), 3), "pitch_deg": round(float(x_b[1]), 3), "roll_deg": round(float(x_b[2]), 3),
        "heading_vs_compass_deg": round(float(x_b[0]) - FIX["heading_deg"], 2),
        "focal_px": round(float(x_b[3]), 2), "focal_over_marked": round(float(x_b[3] / f_nom), 4),
        "hfov_deg": round(hf, 3), "vfov_deg": round(vf, 3),
        "image": {"rendition": f"/photos/{PHOTO_ID}/{PHOTO_W}.webp", "width": Ww, "height": round(FULL_FRAME[1] / scale),
                  "principal_point_px": [Ww / 2.0, round(Hh / 2.0 + BAND_TOP_FULL / scale, 3)], "full": list(FULL_FRAME),
                  "focal_px_full": round(float(x_b[3]) * scale, 1),
                  "band_16x9": {"what": "the frame the pose is solved on: camera_x, and every px in this file, are its own "
                                        "pixels (his November 6 crop: rows 154 to 4690 of his full 3:2 frame); add top_px "
                                        "to a row to place it on the 3:2 rendition",
                                "top_px": round(BAND_TOP_FULL / scale, 3), "width": Ww, "height": Hh,
                                "full": [FIX["width"], FIX["height"]], "full_top": BAND_TOP_FULL}},
        "conventions": "as poses.json (heading of the optical axis from true north; pitch up positive; roll positive "
                       "anticlockwise seen from behind)",
        "residual": {"skyline_columns": int(len(pts)), "skyline_truncated_rms_px": round(wip.trunc_rms(e_sky, trunc), 2),
                     "skyline_median_abs_px": round(float(np.median(np.abs(e_sky))), 2),
                     "truncated_at_px": round(trunc, 1), "tree_row_columns": int(len(cols_t)),
                     "tree_row_mean_abs_px_capped_40": round(sc_b, 2), "tree_row_at_the_fix_px": round(sc_fix, 2),
                     "px_of": f"the {Ww} px rendition ({scale:.2f} px of his full frame each)"},
        "region": {"what": "eyes on the 1 m grid whose tree-row score is within 10 % of the best",
                   "count": len(region),
                   "east": [min(e for e, _ in region), max(e for e, _ in region)] if region else None,
                   "north": [min(n for _, n in region), max(n for _, n in region)] if region else None},
        "tree_row_distance_m_p10_50_90": [round(float(x), 0) for x in np.percentile(dist_b, [10, 50, 90])],
        "true_north_from_frame_deg": round(gam, 4),
        "camera_x": [float(v) for v in x_b],
    }
    doc = load_doc()
    doc["pose"] = rec
    save_doc(doc)
    np.savez_compressed(CACHE / "pose.npz", x=x_b, sk=sk, tr=tr, cols_t=cols_t, row_t=row_t, v_t=v_b, e=e_b, n=n_b, eye=eye_b, gam=gam)
    log(f"pose: eye ({e_b:.0f}, {n_b:.0f}), {rec['from_fix_m']} m from the fix, {rec['eye_over_water_m']} m over the water; "
        f"heading {x_b[0]:.3f} pitch {x_b[1]:.3f} roll {x_b[2]:.3f} f/marked {x_b[3] / f_nom:.4f}; skyline {rec['residual']['skyline_truncated_rms_px']} px, "
        f"tree row {sc_b:.2f} px (at the fix {sc_fix:.2f})")
    return rec



# ---------------------------------------------------------------- 6. the bar's 2022 outline in his 2025 frame

def project(x, e, n, z, eye_e, eye_n, eye_z, gam):
    """Points of the gate's frame (z NAVD88) into the rendition through the camera x: u, v, in front, distance."""
    from pipeline import wyoming_island_poses as wip
    de, dn = np.asarray(e) - eye_e, np.asarray(n) - eye_n
    d = np.hypot(de, dn)
    az = (np.degrees(np.arctan2(de, dn)) + gam) % 360.0
    el = np.degrees(np.arctan2(np.asarray(z) - eye_z - d ** 2 * 0.87 / (2 * 6371000.0), d))
    u, v, front = wip.dir_to_pix(x, az, el)
    return u, v, front, d


def _contours(mask):
    from skimage import measure
    out = []
    for c in measure.find_contours(mask.astype(np.float32), 0.5):
        if len(c) < 40:
            continue
        rj, ci = c[:, 0], c[:, 1]
        out.append((GRID["west"] + rj * CELL, GRID["south"] + ci * CELL))
    return out


def photo_bar_edge(im, cols):
    """Per column, the near edge of the bar in his frame: scanning up from the water at the bottom, the first row whose
    next 6 rows are gravel (warm grey: red over blue) after at least 6 rows of water (blue over red)."""
    a = im.astype(np.float32)
    R, B = a[..., 0], a[..., 2]
    water = (B - R) > 15
    grav = ((B - R) < 6) & ((R + B) / 2 > 80)
    out = np.full(len(cols), np.nan)
    for k, x in enumerate(cols):
        w = water[:, x]
        g = grav[:, x]
        for y in range(1700, 950, -1):
            if g[y - 6:y].mean() > 0.8 and w[y:y + 8].mean() > 0.75:
                out[k] = y
                break
    return out


def outline(args=None):
    from scipy import ndimage as ndi
    from scipy.ndimage import map_coordinates
    P_ = np.load(CACHE / "pose.npz")
    x, eye_e, eye_n, eye_z, gam = P_["x"], float(P_["e"]), float(P_["n"]), float(P_["eye"]), float(P_["gam"])
    im_pil = his_band()
    im = np.asarray(im_pil)
    Hh, Ww = im.shape[:2]
    rv = np.load(CACHE / "river.npz")
    _, ground = read_heights("ground")
    gravel = read_png("gravel.png") > 127
    sv = wc.Survey()
    d_navd = wc.survey_doc("dem-1m.tif")
    to_navd = lambda e, n: map_coordinates(ground, list(LAT.ij(e, n))[::-1], order=1) + d_navd["origin_h_m"] + \
        np.asarray(n) ** 2 / (2 * d_navd["r_north_m"]) + np.asarray(e) ** 2 / (2 * d_navd["r_east_m"])
    layers = [("the water's edge, lidar 23 Sep 2022 (his flow)", rv["lidar"], (40, 160, 255), 3),
              ("the water's edge, NAIP 19 Jul 2022 (2,709 cfs)", rv["naip"], (255, 80, 200), 2),
              ("the bar (gravel mask)", gravel, (255, 230, 0), 2)]
    draw_im = im_pil.copy()
    dr = ImageDraw.Draw(draw_im)
    proj = {}
    for label, m, col, wdt in layers:
        lines = []
        for e, n in _contours(m):
            z = to_navd(e, n)
            u, v, front, dist = project(x, e, n, z, eye_e, eye_n, eye_z, gam)
            ok = front & (dist > 8) & (u > -50) & (u < Ww + 50) & (v > 0) & (v < Hh + 50)
            seg = []
            for a_, b_, k_ in zip(u, v, ok):
                if k_:
                    seg.append((float(a_), float(b_)))
                elif len(seg) > 1:
                    dr.line(seg, fill=col, width=wdt)
                    lines.append(seg)
                    seg = []
                else:
                    seg = []
            if len(seg) > 1:
                dr.line(seg, fill=col, width=wdt)
                lines.append(seg)
        proj[label] = lines
    # the crowns on the tree row, by class, at their tops
    tz = np.load(CACHE / "trees.npz")
    te, tn, th, tcls, tup = tz["east"], tz["north"], tz["height"], tz["class"], tz["up"]
    gtop = to_navd(np.clip(te, GRID["west"], GRID["east"]), np.clip(tn, GRID["south"], GRID["north"]))
    u, v, front, dist = project(x, te, tn, gtop + th, eye_e, eye_n, eye_z, gam)
    inview = front & (u >= 0) & (u < Ww) & (v >= 0) & (v < Hh) & (th >= 4) & (dist < 700)
    cc = {0: (0, 255, 120), 1: (255, 140, 0), 2: (255, 0, 255), 3: (180, 180, 180)}
    for k_ in np.flatnonzero(inview):
        r_ = 5 if dist[k_] < 300 else 3
        dr.ellipse([u[k_] - r_, v[k_] - r_, u[k_] + r_, v[k_] + r_], outline=cc[int(tcls[k_])], width=2)
    # the bar's near edge measured in his frame against the lidar water edge's projection
    cols = np.arange(760, 3190, 20)
    pe = photo_bar_edge(im, cols)
    # the lidar edge's crossing of each column nearest the edge read in his frame (within 80 px), interpolated along
    # the projected contour
    lid = np.full(len(cols), np.nan)
    for k_, cx in enumerate(cols):
        if not np.isfinite(pe[k_]):
            continue
        cand = []
        for seg in proj[layers[0][0]]:
            a_ = np.array(seg)
            for j in range(len(a_) - 1):
                (u0, v0), (u1, v1) = a_[j], a_[j + 1]
                if (u0 - cx) * (u1 - cx) <= 0 and u0 != u1:
                    cand.append(v0 + (v1 - v0) * (cx - u0) / (u1 - u0))
        cand = np.array(cand)
        if len(cand):
            j = np.argmin(np.abs(cand - pe[k_]))
            if abs(cand[j] - pe[k_]) < 80:
                lid[k_] = cand[j]
    diff = pe - lid
    okd = np.isfinite(diff)
    for k_ in np.flatnonzero(np.isfinite(pe)):
        dr.ellipse([cols[k_] - 4, pe[k_] - 4, cols[k_] + 4, pe[k_] + 4], fill=(255, 255, 255))
    # metres on the ground: a row step at the edge's distance, along the line of sight
    f = x[3]
    row_m = []
    for k_ in np.flatnonzero(okd):
        # the distance to the lidar edge's point in this column: interpolate from the projected segments
        best = None
        for seg in proj[layers[0][0]]:
            a_ = np.array(seg)
            j = np.argmin(np.hypot(a_[:, 0] - cols[k_], a_[:, 1] - lid[k_]))
            if best is None or np.hypot(*(a_[j] - [cols[k_], lid[k_]])) < best[0]:
                best = (np.hypot(*(a_[j] - [cols[k_], lid[k_]])), j, a_)
        row_m.append(cols[k_])
    med = float(np.median(diff[okd])) if okd.any() else float("nan")
    # the ground distance a pixel row stands for at the bar's edge: depression angle and range
    v_mid = float(np.nanmedian(lid))
    from pipeline import wyoming_island_poses as wip
    _, el = wip.pix_to_dir(x, np.array([Ww / 2]), np.array([v_mid]))
    dep = -float(el[0]) * math.pi / 180
    rng = (eye_z - float(np.median(ground[rv["lidar"]]) + d_navd["origin_h_m"])) / max(math.tan(dep), 1e-6)
    m_per_px = rng / (f * math.tan(dep)) if dep > 0 else float("nan")
    # each compared column's difference as metres on the water, along the line of sight: the eye's height over the water
    # over the tangent of the depression, at the lidar's row and at the photograph's
    hgt = eye_z - (float(np.median(ground[rv["lidar"]])) + d_navd["origin_h_m"])
    metres = np.full(len(cols), np.nan)
    for k_ in np.flatnonzero(okd):
        _, e1 = wip.pix_to_dir(x, np.array([float(cols[k_])]), np.array([lid[k_]]))
        _, e2 = wip.pix_to_dir(x, np.array([float(cols[k_])]), np.array([pe[k_]]))
        d1 = hgt / math.tan(-math.radians(float(e1[0])))
        d2 = hgt / math.tan(-math.radians(float(e2[0])))
        metres[k_] = d2 - d1
    doc = load_doc()
    doc["outline"] = {
        "what": ("the 2022 survey's water edges and bar projected through his pose into his frame of 8 August 2025; the bar's "
                 "near edge measured in his frame (scanning up from the water) against the lidar's water edge"),
        "columns_compared": int(okd.sum()), "of_columns": int(len(cols)),
        "photo_minus_lidar_rows_px_p10_50_90": [round(float(x_), 1) for x_ in np.percentile(diff[okd], [10, 50, 90])] if okd.any() else None,
        "by_column": [[int(c_), round(float(d_), 1), round(float(m_), 2)] for c_, d_, m_ in zip(cols[okd], diff[okd], metres[okd])],
        "by_column_what": "[column of the 3200 px rendition, photo minus lidar row (px; negative: his edge stands higher in the "
                          "frame, further out), metres along the line of sight on the water (positive: his edge further out)]",
        "photo_minus_lidar_m_along_sight_p10_50_90": [round(float(x_), 2) for x_ in np.percentile(metres[okd], [10, 50, 90])] if okd.any() else None,
        "at_the_edge": {"range_m": round(rng, 0), "depression_deg": round(math.degrees(dep), 2), "metres_per_px_along_sight": round(m_per_px, 2)},
        "verdict": ("no plain change: his 2025 edge lies on the lidar's 2022 water edge (median {:.1f} m along the line of "
                    "sight); near the bar's downstream tip (columns 760 to 980, 250 to 300 m out) his edge stands 2 to 4 m "
                    "further into the channel, about 7 px. The 2022 outline is kept; nothing is shaped from his frame"
                    ).format(float(np.median(metres[okd])) if okd.any() else float("nan")),
        "tree_classes_in_view": {"what": "lidar crowns over 4 m within 700 m whose tops fall inside his frame (circles on the sheet)",
                                 **{c: int(((tcls == k_) & inview).sum()) for k_, c in enumerate(wc.TREE_CLASSES)}},
        "frame": str(OUTLINE_JPG.relative_to(REPO)),
    }
    log(f"outline: crowns in view {doc['outline']['tree_classes_in_view']}")
    log(f"outline: {okd.sum()} columns; photo minus lidar edge rows p10/50/90 {doc['outline']['photo_minus_lidar_rows_px_p10_50_90']} px; "
        f"at the edge ~{rng:.0f} m out, {m_per_px:.2f} m a row along the line of sight")
    save_doc(doc)
    # the sheet: his frame with the overlays, and a 1:1 crop of the bar
    W = 2000
    full = draw_im.resize((W, int(Hh * W / Ww)), Image.LANCZOS)
    crop = draw_im.crop((700, 900, 3200, 1500))
    crop = crop.resize((W, int(crop.size[1] * W / crop.size[0])), Image.LANCZOS)
    sheet = Image.new("RGB", (W + 20, full.size[1] + crop.size[1] + 150), (18, 18, 18))
    d2 = ImageDraw.Draw(sheet)
    ws._text(d2, (10, 8), "The river bend: the 2022 survey through his refined pose, on his photograph of 8 August 2025, 16:08", 24, bold=True, stroke=0)
    ws._text(d2, (10, 40), "blue: the lidar's water edge (23 Sep 2022, his flow to 0.2 %); pink: NAIP's (19 Jul 2022, 2,709 cfs); yellow: the bar mask; "
             "white dots: the bar's near edge read in his frame; circles: lidar crowns over 4 m within 700 m (green conifer, orange cottonwood)", 15, (210, 210, 210), stroke=0)
    sheet.paste(full, (10, 70))
    sheet.paste(crop, (10, 80 + full.size[1]))
    ws._text(d2, (10, 90 + full.size[1] + crop.size[1]), f"lower: columns 700 to 3200, rows 900 to 1500 of the 3200 px rendition, x0.8. "
             f"His bar edge minus the lidar's, median {med:.1f} px, {float(np.nanmedian(metres)):.1f} m along the line of sight; "
             f"2 to 4 m further out only at the bar's tip", 16, (210, 210, 210), stroke=0)
    ws._fit_jpeg(sheet, OUTLINE_JPG, 1_950_000)
    return doc["outline"]


# ---------------------------------------------------------------- wind

def _wind_model(model):
    """One Open-Meteo archive model's 10 m wind at his fix on 8 August 2025 (hourly, local time), cached in
    pipeline/conditions_cache/ (conditions.fetch_cached: its URL, fetch time and sha256 kept)."""
    import urllib.parse
    from . import conditions
    q = {"latitude": "43.79999", "longitude": "-110.56055", "start_date": "2025-08-08", "end_date": "2025-08-08",
         "hourly": "wind_speed_10m,wind_direction_10m,wind_gusts_10m,temperature_2m,cloud_cover", "wind_speed_unit": "ms",
         "timezone": "America/Denver", "models": model}
    rec = conditions.fetch_cached("https://archive-api.open-meteo.com/v1/archive?" + urllib.parse.urlencode(q), "open-meteo", log=log)
    return rec


def wind(args=None):
    """The wind at his minute (16:08:21 MDT): Open-Meteo's archive at his fix, MODELLED (no anemometer at the bend).
    The ECMWF IFS analysis at 9 km (its cell's centre 3.5 km north of the fix) is the record; ERA5 at 0.25 degree is
    kept beside it. Linear in the wind's east and north components between 16:00 and 17:00."""
    doc = load_doc()
    out = {"what": ("the 10 m wind at his minute, 16:08:21 MDT on 8 August 2025, MODELLED: Open-Meteo's historical "
                    "archive at his fix, the ECMWF IFS 9 km analysis (the record) and ERA5 (beside it), linear in the "
                    "wind's east and north components between the 16:00 and 17:00 values; from_deg is where it comes from"),
           "models": {}}
    f = 8 / 60 + 21 / 3600
    for model in ("ecmwf_ifs", "era5"):
        rec = _wind_model(model)
        R = rec["response"]
        h = R["hourly"]
        i = h["time"].index("2025-08-08T16:00")

        def comp(k):
            s, d = h["wind_speed_10m"][k], h["wind_direction_10m"][k]
            return -s * math.sin(math.radians(d)), -s * math.cos(math.radians(d))  # toward east, north
        a, b = comp(i), comp(i + 1)
        te, tn = a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f
        sp = math.hypot(te, tn)
        frm = (math.degrees(math.atan2(-te, -tn)) + 360) % 360
        out["models"][model] = {
            "grid_cell": [R["latitude"], R["longitude"]], "cell_elevation_m": R.get("elevation"),
            "hours": {h["time"][k][-5:]: {"speed_ms": h["wind_speed_10m"][k], "from_deg": h["wind_direction_10m"][k],
                                          "gusts_ms": h["wind_gusts_10m"][k], "cloud_cover_pct": h["cloud_cover"][k],
                                          "temp_c": h["temperature_2m"][k]} for k in range(i - 1, i + 2)},
            "at_1608": {"speed_ms": round(sp, 3), "from_deg": round(frm, 1),
                        "toward_enu": [round(te / sp, 6), round(tn / sp, 6), 0.0]},
            "url": rec["url"], "fetched_at": rec["fetched_at"], "sha256": rec["sha256"],
        }
    rec = out["models"]["ecmwf_ifs"]
    out["at_1608"] = {**rec["at_1608"], "model": "ecmwf_ifs",
                      "gusts_ms": round(rec["hours"]["16:00"]["gusts_ms"] * (1 - f) + rec["hours"]["17:00"]["gusts_ms"] * f, 2)}
    out["why_ifs"] = ("the finer model: its 9 km cell lies over the valley floor 3.5 km north of the fix; ERA5's 0.25 degree "
                      "cell (centre 43.75, -110.5) spans the valley and the hills east of it")
    out["licence"] = ("Open-Meteo (CC BY 4.0) over ECMWF IFS and Copernicus ERA5 (Copernicus licence; contains modified "
                      "Copernicus Climate Change Service information)")
    doc["wind"] = out
    save_doc(doc)
    log(f"wind: {out['at_1608']}")


# ---------------------------------------------------------------- main

# ---------------------------------------------------------------- the bar (round three, builder W2)

# The drift wood on the bar as his frame shows it (wyoming-20250808-001 at 3200 x 1800): each piece's two ends picked
# by eye on the rendition (pixels), back-projected through his pose onto the bar (the bar cell whose projection lies
# nearest each end). Diameters from the pieces' thickness in his frame (2 to 3 px; a pixel is 3.3 cm at 75 m, 7 at 160).
DRIFT = [
    {"what": "a long bleached log on the upper bar, downstream half", "ends_px": [[2500, 1309], [2840, 1320]], "d_m": 0.14},
    {"what": "a long bleached log on the upper bar, at the frame's right edge", "ends_px": [[2945, 1330], [3199, 1342]], "d_m": 0.16},
    {"what": "a log on the bar's upstream head", "ends_px": [[865, 1095], [985, 1110]], "d_m": 0.3},
    {"what": "the drift pile at the bar's upstream tip (its long axis)", "ends_px": [[715, 1060], [830, 1068]], "d_m": 0.45},
]


def bar(args=None):
    """bar.png: the height over the river's water on and round the bar, 0..2.55 m in 1 cm (255 off the bar), and the
    drift wood's ends on the bar (bend.json `bar`). The level is the rendered river's own (surface0.bin where its depth
    over channel-bed.bin passes 1.5 cm, as river.ts's riverMesh), carried outward from the nearest wet node, so the
    material's damp band hugs the waterline the river draws."""
    from scipy import ndimage as ndi
    from scipy.ndimage import map_coordinates
    _, bed = read_heights("bed")
    ms, s0 = read_heights("surface0")
    _, chb = read_heights("channel-bed")
    wet = (s0 - chb) > 0.015
    _, (ir, ic) = ndi.distance_transform_edt(~wet, return_indices=True)
    r = ms["rect_en_m"]
    cell = (r["north"] - r["south"]) / (ms["width"] - 1)
    E, N = LAT.en()
    fj = np.clip((E - r["west"]) / cell, 0, ms["height"] - 1)
    fi = np.clip((N - r["south"]) / cell, 0, ms["width"] - 1)
    level = map_coordinates(s0[ir, ic], [fj.ravel(), fi.ravel()], order=1).reshape(E.shape)
    hand = bed - level
    gravel = read_png("gravel.png") / 255.0
    zone = ndi.binary_dilation(gravel > 0.05, iterations=12)
    a = np.where(zone, np.round(np.clip(hand, 0, 2.54) * 100), 255).astype(np.uint8)
    doc = load_doc()
    doc.setdefault("sheets", {})["bar"] = {
        **write_png("bar.png", a, "the height over the river's water on and round the bar (the gravel mask grown by 6 m), "
                    "0..2.54 m in 1 cm; 255 off the bar. The level: the rendered river's own (surface0 where its depth over "
                    "channel-bed passes 1.5 cm), carried out from the nearest wet node"),
        "values": "0..254 cm over the water; 255 off the bar", "lattice": "the bend lattice (row 0 west, column 0 south)",
        "geo": LAT.geo()}
    on = gravel > 0.5
    pct = np.percentile(hand[on], [5, 25, 50, 75, 95])
    log("bar: height over the water on the bar, p5 25 50 75 95 = " + " ".join(f"{v:.2f}" for v in pct))
    # the drift wood: each end back-projected through his pose onto the bar
    P_ = np.load(CACHE / "pose.npz")
    x, eye_e, eye_n, eye_z, gam = P_["x"], float(P_["e"]), float(P_["n"]), float(P_["eye"]), float(P_["gam"])
    d_navd = wc.survey_doc("dem-1m.tif")
    sel = zone & (hand < 3.0)
    e, n, up = E[sel], N[sel], bed[sel]
    # (bed and ground agree on the dry bar; NAVD88 = up + the survey's origin and the curvature, as outline())
    z = up + d_navd["origin_h_m"] + n ** 2 / (2 * d_navd["r_north_m"]) + e ** 2 / (2 * d_navd["r_east_m"])
    u, v, front, dist = project(x, e, n, z, eye_e, eye_n, eye_z, gam)
    ok = front & (dist > 20)
    # (each piece by its middle: the middle's pixel back-projected, the piece lying across the sight line there, its
    # length the pixels it spans across over the focal length times the distance. Its two ends' own back-projections
    # put the far pieces 20 to 30 m deep: a few pixels of the eye's pick, at 8 to 4 degrees under the horizon, are
    # tens of metres along the ground, so the depth is not read from them)
    fpx = float(x[3])
    pieces = []
    for d in DRIFT:
        (u0, v0), (u1, v1) = d["ends_px"]
        k = int(np.argmin(np.where(ok, (u - (u0 + u1) / 2) ** 2 + (v - (v0 + v1) / 2) ** 2, np.inf)))
        de, dn = e[k] - eye_e, n[k] - eye_n
        rng = float(np.hypot(de, dn))
        length = abs(u1 - u0) / fpx * float(dist[k])
        ax = (dn / rng, -de / rng)  # across the sight line (east, north)
        pieces.append({"what": d["what"], "ends_px": d["ends_px"], "d_m": d["d_m"],
                       "centre_en_up": [round(float(e[k]), 2), round(float(n[k]), 2), round(float(up[k]), 3)],
                       "axis_en": [round(ax[0], 4), round(ax[1], 4)], "length_m": round(length, 2),
                       "dist_m": round(float(dist[k]), 1), "miss_px": round(float(np.hypot(u[k] - (u0 + u1) / 2, v[k] - (v0 + v1) / 2)), 1)})
        log(f"bar: {d['what']}: {pieces[-1]['length_m']} m, {pieces[-1]['dist_m']} m away, missed by {pieces[-1]['miss_px']} px")
    doc["bar"] = {
        "what": "the gravel bar's own sheet and its drift wood (round three, builder W2): bar.png (above); the drift "
                "wood's pieces picked by eye on his frame and back-projected through his pose onto the bar (bar cells "
                "within 3 m over the water), MODELLED as bleached logs of the diameters his frame shows",
        "hand_on_bar_p5_25_50_75_95_m": [round(float(v), 2) for v in pct],
        "drift": pieces,
    }
    save_doc(doc)


STEPS = {"heights": "heights", "masks": "masks", "water": "water", "trees": "trees", "pose": "pose", "outline": "outline", "wind": "wind", "bar": "bar"}


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("step", choices=list(STEPS) + ["all"])
    a = ap.parse_args(argv)
    CACHE.mkdir(parents=True, exist_ok=True)
    for s in (list(STEPS) if a.step == "all" else [a.step]):
        globals()[STEPS[s]](a)


if __name__ == "__main__":
    main()
