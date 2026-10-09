"""What a lidar crown on the Wyoming flats is: conifer, cottonwood, willow or shrub, from the crown's structure.

USE (from any bake; pipeline/wyoming_creek.py's tree step and the river bend's bake call it):

    from pipeline import wyoming_treeclass as tc

    T = tc.crowns({"west": e0, "east": e1, "south": n0, "north": n1}, log=print)
        # every crown of 1.5 m or more in a rectangle of the gate's frame (east, north metres from the ranch gate),
        # measured and classed: a dict of equal-length float arrays, one entry per crown (FIELDS below), plus
        # T["seg"] = (seg, tops, c0, r0): the crown label raster in the height model's pixels, for masks and checks.
    T["class"]   # 0 conifer, 1 cottonwood, 2 willow, 3 shrub (trees.bin's codes; CLASSES[k] is the name)
    T["conf"]    # 0..1

  or, with your own segmentation of the 0.5 m height model (same grid as chm-0.5m.tif):

    F = tc.structure(ch, seg, tops, dens)                  # height, radius, fill, gfrac, drop, ... (rasters only)
    F.update(tc.point_features(seg, c0, r0, F["height"]))  # first, base, returns (streams the LAZ tiles; optional)
    cls, conf = tc.classify(F)                             # F may also carry NAIP "nir", "nir_vis" for low crowns

  ch is the height model window (NaN where no return), seg the crown labels 1..n over it (0: not a crown), tops the
  n tops as (row, col) in the window, dens the density raster's two bands over the same window (returns kept, of
  them ground), (c0, r0) the window's corner in chm-0.5m.tif's pixels.

CLI (offline; reads only pipeline/terrain_cache/source/wyoming-survey/ and his photographs):

    pipeline/.venv/bin/python -m pipeline.wyoming_treeclass fit     re-derive the rule: label the crowns on his 007
                                                                    and 008 tree rows, fit, check on 010, the sheet
    pipeline/.venv/bin/python -m pipeline.wyoming_treeclass map W E S N   class counts in a rectangle

THE RULE (fitted October 8, 2026 on 119 crowns, checked on 106 it never saw). A crown of 4 m or more is a
cottonwood when

    s = 1.924 z(gfrac) + 1.107 z(first) + 1.463 z(fill) + 0.753  > 0,     z(x) = (x - mean) / sd over the fit's crowns

  gfrac  the share of the crown's lidar returns that are ground (density-0.5m.tif band 2 over band 1, summed over
         the crown): how much the pulse gets through. Cottonwood 0.22, the conifer forest 0.12 (mean 0.1686, sd 0.059).
  first  the share of the crown's vegetation returns (over 0.5 m) that are first returns: open, clumped foliage gives
         single returns. Cottonwood 0.71, conifer 0.57 (mean 0.6549, sd 0.0877). Needs the point cloud.
  fill   the crown's mean height over its top (the 0.5 m height model, cells over a quarter of the top): a dome on
         a trunk is full, a cone is not. Cottonwood 0.83, conifer 0.72 (mean 0.7732, sd 0.0715).

  Without the point cloud (first is NaN) the two-feature form is used: s = 2.481 z(gfrac) + 1.667 z(fill) + 0.765.
  The confidence is |2p - 1| with p = 1 / (1 + exp(-s)), times a support factor for heights the fit did not see
  (1 from 8 m, falling to 0.5 at 4 m; the labelled crowns were 10 to 32 m).

  Under 4 m (no labels exist; the round-two rule, kept): leafy in NAIP (NIR at least 160 and NIR / visible at least
  1.4, when the caller gives "nir" and "nir_vis") is willow; else a conifer-like structure (s < 0) with a pointed top
  (drop at least 0.15) is a young conifer; else, without NAIP, a broadleaf-like crown 1 m or more across is willow;
  everything else is shrub. Confidence 0.3 at most.

WHAT DID NOT SEPARATE THEM (so a reader does not try them again): height and crown radius (the forest's crowns are
taller and wider than the grove's, but young conifers on the flats are neither; on the photographs' crowns AUC 0.05 and
0.06, a confound); height over radius (AUC 0.50); the return intensity (opposite ways on 007 and 010: flight lines);
returns per square metre (0.72 on 007, 0.39 on 010); the height model's roughness (0.99 on 007's crowns, 0.51 to 0.78
elsewhere: it follows crown size); NAIP colour (round two: the grove and the forest have the same NIR, NIR / visible
and NDVI here).

THE LABELS (`fit`). His 007 ("The flat, the tree line and the range") and 008 ("Two riders on the trail toward the
trees") were taken at eyes solved from their first tree row (data/seats.json; pipeline/wyoming_treeline.py). For each
8 px column the lidar surface gives the point of the tree row that photograph column sees; the crown at that point
(within 1.5 m) is labelled by the photograph's colour 3 to 18 px under the row: yellow over blue, (R + G) / 2 - B of
8 or more, is broadleaf; -2.5 or less (and darker than 80) is conifer; between is not labelled. Haze turns distant
broadleaf blue-grey, so the conifer side is strict (the first threshold, +3, labelled the broadleaf row 1.1 km out on
010's right as conifer: its shapes are round crowns). A crown keeps the majority of its columns if three quarters
agree, and only where the lidar's row lies within 12 px of his. 007 gives 41 cottonwood and 51 conifer crowns (the
spruce-fir forest 550 to 860 m out), 008 27 cottonwood (no conifer stands on its row; a dark column there is a
shaded cottonwood, so its conifer labels are dropped).

THE CHECK, on 010 ("Two riders on the flat, the range ahead", a frame the fit never saw), 106 crowns (56 cottonwood):
0.849 agree (0.830 without the point cloud); 0.889 within 500 m; 0.895 of those labelled by two or more columns. The
misses are mostly single-column labels 0.95 to 1.4 km out in the mixed forest edge, where one crown is 5 px wide and
the seat's heading is 0.3 degrees off (one column moves 9 m sideways there). On the fit's own crowns: 0.941 (0.933
cross-validated in the probe that chose the features).

Frame: docs/photography-run/islands/frames/wyoming-treeclass-2026-10-08-labels.jpg (each labelled crown on his three
photographs, its label's colour, and the rule's call beside it).
"""

import argparse
import json
import math
import sys
from pathlib import Path

import numpy as np

from . import paths
from . import wyoming_survey as ws

REPO = paths.REPO_ROOT
SURVEY = ws.OUT
FRAMES = REPO / "docs" / "photography-run" / "islands" / "frames"
SHEET_JPG = FRAMES / "wyoming-treeclass-2026-10-08-labels.jpg"

CLASSES = ("conifer", "cottonwood", "willow", "shrub")
CONIFER, COTTONWOOD, WILLOW, SHRUB = 0, 1, 2, 3
TALL_M = 4.0
CELL = 0.5
LPC_PROJECTS = ("WY_GrandTetonNP_D22", "WY_North_Converse_2020_D20")
LPC_SOURCE_CODE = {"WY_GrandTetonNP_D22": 1, "WY_North_Converse_2020_D20": 2}   # dem-1m-source.tif's values

# the fitted rule (`fit` prints these again from the labels; see the docstring)
MODEL_POINTS = {"features": ("gfrac", "first", "fill"), "mean": (0.1686, 0.6549, 0.7732), "sd": (0.059, 0.0877, 0.0715),
                "w": (1.924, 1.107, 1.463), "b": 0.753}
MODEL_RASTER = {"features": ("gfrac", "fill"), "mean": (0.1686, 0.7732), "sd": (0.059, 0.0715),
                "w": (2.481, 1.667), "b": 0.765}

FIELDS = ("east", "north", "up", "height", "radius", "area", "base", "crown_east", "crown_north",
          "gfrac", "first", "fill", "drop", "returns", "class", "conf")


# ---------------------------------------------------------------- the measures

def structure(ch, seg, tops, dens=None, cell=CELL):
    """Per crown, from the height model (and the density raster where given): a dict of arrays, crown k at [k - 1].

    height  the highest cell (m); area (m2) and radius (m, sqrt(area / pi)); fill (mean height over the top);
    drop    how pointed the top is: the fall 1.0 to 1.5 m out from the top, over the height;
    gfrac   ground returns over all returns in the crown (NaN without dens); rpm returns per m2;
    row, col the crown's centroid in the window (fractional pixels)."""
    from scipy import ndimage as ndi
    n = len(tops)
    idx = np.arange(1, n + 1)
    h0 = np.nan_to_num(ch, nan=0.0)
    if n == 0:
        z = np.zeros(0)
        return {k: z for k in ("height", "area", "radius", "fill", "drop", "gfrac", "rpm", "row", "col")}
    area = ndi.sum(np.ones_like(h0), seg, idx) * cell * cell
    hmax = ndi.maximum(h0, seg, idx)
    fill = ndi.mean(h0, seg, idx) / np.maximum(hmax, 1e-3)
    com = np.array(ndi.center_of_mass(np.ones_like(h0), seg, idx))
    rr, cc = np.nonzero(seg)
    lbl = seg[rr, cc]
    dist = np.hypot(rr - tops[lbl - 1, 0], cc - tops[lbl - 1, 1]) * cell
    ring = (dist >= 1.0) & (dist <= 1.5)
    rs = np.bincount(lbl[ring], weights=h0[rr[ring], cc[ring]], minlength=n + 1)[1:]
    rk = np.bincount(lbl[ring], minlength=n + 1)[1:]
    drop = np.where(rk > 0, (hmax - rs / np.maximum(rk, 1)) / np.maximum(hmax, 1e-3), 0.0)
    out = {"height": hmax, "area": area, "radius": np.sqrt(area / math.pi), "fill": fill, "drop": drop,
           "row": com[:, 0], "col": com[:, 1]}
    if dens is not None:
        b1 = ndi.sum(dens[0].astype(np.float64), seg, idx)
        b2 = ndi.sum(dens[1].astype(np.float64), seg, idx)
        out["gfrac"] = np.where(b1 > 0, b2 / np.maximum(b1, 1), np.nan)
        out["rpm"] = b1 / np.maximum(area, 1e-3)
    else:
        out["gfrac"] = np.full(n, np.nan)
        out["rpm"] = np.full(n, np.nan)
    return out


def point_features(seg, c0, r0, height, log=print, projects=LPC_PROJECTS):
    """Per crown, from the lidar point cloud (raw/lpc/<project>/*.laz), streamed a tile at a time:

    first    vegetation returns (over 0.5 m above the bare earth, not ground) that are first returns, over all of them
    base     the 5th percentile of those returns' heights (m): the crown's base (NaN under eight returns)
    returns  every kept return in the crown (noise and withheld dropped)
    gfrac_points  ground returns over all (the same measure as structure's gfrac, from the points)

    seg is the crown label window over chm-0.5m.tif's pixels with its corner at (c0, r0); height the crowns' tops."""
    import laspy
    import rasterio
    from rasterio.windows import Window
    from scipy.ndimage import map_coordinates
    n = len(height)
    with rasterio.open(SURVEY / "chm-0.5m.tif") as ds:
        tf = ds.transform
    x0, y1 = tf * (c0, r0)
    x1, y0 = tf * (c0 + seg.shape[1], r0 + seg.shape[0])
    with rasterio.open(SURVEY / "dem-1m.tif") as ds:
        inv = ~ds.transform
        a, b = inv * (x0, y1)
        c, d = inv * (x1, y0)
        dc0, dr0 = int(min(a, c)) - 3, int(min(b, d)) - 3
        dc1, dr1 = int(max(a, c)) + 3, int(max(b, d)) + 3
        dem = ds.read(1, window=Window(dc0, dr0, dc1 - dc0, dr1 - dr0)).astype(np.float64)
    dem[dem <= ws.NODATA + 1] = np.nan
    # a return counts only where its own project made the bare earth (dem-1m-source.tif: 1 = D22, 2 = D20), as the
    # height model does: two flights two years apart never share a crown
    with rasterio.open(SURVEY / "dem-1m-source.tif") as ds:
        src = ds.read(1, window=Window(dc0, dr0, dc1 - dc0, dr1 - dr0))
    NB, BIN = 160, 0.25                       # 0.25 m bins of height above the earth, to 40 m
    hist = np.zeros((n + 1, NB))
    first = np.zeros(n + 1)
    nveg = np.zeros(n + 1)
    nall = np.zeros(n + 1)
    nground = np.zeros(n + 1)
    inv2 = ~tf
    tiles = 0
    for proj in projects:
        for p in sorted((SURVEY / "raw" / "lpc" / proj).glob("*.laz")):
            with laspy.open(p, laz_backend=laspy.LazBackend.Lazrs) as f:
                hd = f.header
                if hd.maxs[0] < x0 or hd.mins[0] > x1 or hd.maxs[1] < y0 or hd.mins[1] > y1:
                    continue
                tiles += 1
                for pts in f.chunk_iterator(5_000_000):
                    x, y = np.asarray(pts.x), np.asarray(pts.y)
                    cls = np.asarray(pts.classification)
                    k = (x >= x0) & (x < x1) & (y >= y0) & (y < y1) & (cls != 7) & (cls != 18) & ~np.asarray(pts.withheld, bool)
                    if not k.any():
                        continue
                    x, y, z, cls = x[k], y[k], np.asarray(pts.z)[k], cls[k]
                    rn = np.asarray(pts.return_number)[k]
                    qc, qr = inv2 * (x, y)
                    qc, qr = np.floor(qc).astype(np.int64) - c0, np.floor(qr).astype(np.int64) - r0
                    ok = (qc >= 0) & (qc < seg.shape[1]) & (qr >= 0) & (qr < seg.shape[0])
                    lbl = np.zeros(len(x), np.int64)
                    lbl[ok] = seg[qr[ok], qc[ok]]
                    m = lbl > 0
                    if not m.any():
                        continue
                    x, y, z, cls, rn, lbl = x[m], y[m], z[m], cls[m], rn[m], lbl[m]
                    pc, pr = inv * (x, y)
                    si = np.clip(np.floor(pr).astype(np.int64) - dr0, 0, src.shape[0] - 1)
                    sj = np.clip(np.floor(pc).astype(np.int64) - dc0, 0, src.shape[1] - 1)
                    own = src[si, sj] == LPC_SOURCE_CODE[proj]
                    if not own.any():
                        continue
                    x, y, z, cls, rn, lbl, pc, pr = x[own], y[own], z[own], cls[own], rn[own], lbl[own], pc[own], pr[own]
                    hag = z - map_coordinates(dem, [pr - dr0 - 0.5, pc - dc0 - 0.5], order=1, cval=np.nan)
                    np.add.at(nall, lbl, 1)
                    g = cls == 2
                    np.add.at(nground, lbl[g], 1)
                    v = ~g & np.isfinite(hag) & (hag > 0.5)
                    lv = lbl[v]
                    np.add.at(hist, (lv, np.clip((hag[v] / BIN).astype(np.int64), 0, NB - 1)), 1)
                    np.add.at(nveg, lv, 1)
                    np.add.at(first, lv, (rn[v] == 1).astype(np.float64))
            log(f"treeclass: points from {p.name}")
    cum = np.cumsum(hist[1:], 1)
    k5 = np.argmax(cum >= 0.05 * np.maximum(nveg[1:, None], 1), 1)
    base = np.where(nveg[1:] >= 8, (k5 + 0.5) * BIN, np.nan)
    log(f"treeclass: {tiles} lidar tiles, {int(nall.sum()):,} returns in {n} crowns")
    return {"first": np.where(nveg[1:] > 0, first[1:] / np.maximum(nveg[1:], 1), np.nan), "base": base,
            "returns": nall[1:], "gfrac_points": np.where(nall[1:] > 0, nground[1:] / np.maximum(nall[1:], 1), np.nan)}


# ---------------------------------------------------------------- the rule

def score(F):
    """The cottonwood score s (> 0 cottonwood) of each crown; the point-cloud form where `first` is known."""
    n = len(F["height"])
    gfrac = np.asarray(F["gfrac"], np.float64)
    if "gfrac_points" in F:
        gfrac = np.where(np.isnan(gfrac), np.asarray(F["gfrac_points"], np.float64), gfrac)
    G = {"gfrac": np.nan_to_num(gfrac, nan=MODEL_RASTER["mean"][0]),
         "fill": np.nan_to_num(np.asarray(F["fill"], np.float64), nan=MODEL_RASTER["mean"][1]),
         "first": np.asarray(F.get("first", np.full(n, np.nan)), np.float64)}

    def lin(M):
        s = np.full(n, M["b"], np.float64)
        for k, name in enumerate(M["features"]):
            s += M["w"][k] * (G[name] - M["mean"][k]) / M["sd"][k]
        return s
    has = np.isfinite(G["first"])
    return np.where(has, lin(MODEL_POINTS), lin(MODEL_RASTER)) if has.any() else lin(MODEL_RASTER)


def classify(F):
    """(class, confidence) per crown: 0 conifer, 1 cottonwood, 2 willow, 3 shrub (CLASSES), confidence 0..1.

    F needs "height", "gfrac", "fill" (structure); "first" (point_features) makes it surer; "drop" and, for crowns
    under 4 m, NAIP's "nir" and "nir_vis" (over the crown, 0..255) are used where given. See the module's docstring."""
    h = np.asarray(F["height"], np.float64)
    n = len(h)
    if n == 0:
        return np.zeros(0, np.int32), np.zeros(0)
    s = score(F)
    p = 1.0 / (1.0 + np.exp(-np.clip(s, -30, 30)))
    support = np.clip(0.5 + 0.5 * (h - TALL_M) / (8.0 - TALL_M), 0.5, 1.0)
    cls = np.where(s > 0, COTTONWOOD, CONIFER).astype(np.int32)
    conf = np.abs(2 * p - 1) * support
    low = h < TALL_M
    if low.any():
        drop = np.asarray(F.get("drop", np.zeros(n)), np.float64)
        rad = np.asarray(F.get("radius", np.ones(n)), np.float64)
        have = "nir" in F and "nir_vis" in F
        if have:
            nir, nv = np.asarray(F["nir"], np.float64), np.asarray(F["nir_vis"], np.float64)
            leafy = (nir >= 160) & (nv >= 1.4)
            margin = np.minimum(np.abs(nir - 160) / 20, np.abs(nv - 1.4) / 0.15)
        else:
            leafy = (s > 0) & (rad >= 0.5)
            margin = np.abs(s) / 2
        young = ~leafy & (s < 0) & (drop >= 0.15)
        cls[low & leafy] = WILLOW
        cls[low & young] = CONIFER
        cls[low & ~leafy & ~young] = SHRUB
        conf[low] = np.clip(margin[low], 0, 1) * 0.3
    return cls, conf


# ---------------------------------------------------------------- crowns in a rectangle

def crowns(rect, points=True, log=print):
    """Every crown of 1.5 m or more in rect (gate frame: west, east, south, north), measured and classed.

    The tops and crowns are wyoming_creek.segment_crowns's (a height-dependent window, watershed of the smoothed model).
    Returns a dict of arrays (FIELDS: the top's east, north and the bare earth's `up` under it in the gate's frame,
    height, radius, area, base, the crown's centroid, gfrac, first, fill, drop, returns, class, conf), and "seg":
    (seg, tops, c0, r0), the label window over chm-0.5m.tif's pixels."""
    import rasterio
    from rasterio.windows import Window
    from . import wyoming_creek as wc
    ch, (c0, r0), _tf, d = wc._chm_window(rect)
    with rasterio.open(SURVEY / "density-0.5m.tif") as ds:
        dens = ds.read(window=Window(c0, r0, ch.shape[1], ch.shape[0])).astype(np.float32)
    tops, seg, _hs = wc.segment_crowns(ch)
    log(f"treeclass: {len(tops)} crowns in {rect}")
    F = structure(ch, seg, tops, dens)
    if points and len(tops):
        F.update(point_features(seg, c0, r0, F["height"], log))
    else:
        F["first"] = np.full(len(tops), np.nan)
        F["base"] = np.full(len(tops), np.nan)
        F["returns"] = np.full(len(tops), np.nan)
    e, n = wc._native_to_en(d, tops[:, 1] + c0 + 0.5, tops[:, 0] + r0 + 0.5)
    ce, cn = wc._native_to_en(d, F["col"] + c0 + 0.5, F["row"] + r0 + 0.5)
    sv = wc.Survey()
    gh = sv.ground_h(e, n, order=3) if len(e) else np.zeros(0)
    F["up"] = wc.up_of(gh, e, n, wc.survey_doc("dem-1m.tif")) if len(e) else np.zeros(0)
    F["east"], F["north"], F["crown_east"], F["crown_north"] = e, n, ce, cn
    cls, conf = classify(F)
    F["class"], F["conf"] = cls.astype(np.float64), conf
    keep = (e >= rect["west"]) & (e <= rect["east"]) & (n >= rect["south"]) & (n <= rect["north"])
    T = {k: np.asarray(F[k])[keep] for k in FIELDS}
    T["seg"] = (seg, tops, c0, r0)
    T["kept"] = keep
    return T


def counts(T):
    c = np.asarray(T["class"]).astype(int)
    return {name: int((c == k).sum()) for k, name in enumerate(CLASSES)}


# ---------------------------------------------------------------- the fit (labels from his photographs)

LABEL_FRAMES = {"treeline": "fit", "trail": "fit", "flat": "check"}   # data/seats.json slugs: 007, 008, 010
VIEWS = {"west": -900.0, "east": 1700.0, "south": -1100.0, "north": 600.0}   # every crown the three rows can see
BROAD_Y, CONIFER_Y, CONIFER_LUM, ROW_AGREE_PX = 8.0, -2.5, 80.0, 12.0


def _labels(T, log=print):
    """{slug: {crown index: (1 cottonwood | 0 conifer, columns)}} from his photographs' first tree row."""
    from . import wyoming_treeline as tl
    from . import wyoming_creek as wc
    from .wyoming_island_poses import pix_to_dir, dir_to_pix
    seg, tops, c0, r0 = T["seg"]
    S = tl.Surface()
    seats = json.loads(tl.SEATS_JSON.read_text())["seats"]
    to = ws.ToNative(wc.survey_doc("chm-0.5m.tif"))
    d = np.concatenate([np.arange(6.0, 100.0, 0.5), np.geomspace(100.0, 3000.0, 900)])
    height = np.full(seg.max() + 1, 0.0)
    out, rowinfo = {}, {}
    for slug in LABEL_FRAMES:
        s = seats[slug]
        x, _ = tl.pose_x(slug)
        e, n = s["eye"]["east_m"], s["eye"]["north_m"]
        im = tl.photo(s["id"])
        veg = tl.veg_mask(im)
        pc, pt = tl.load_rows(slug)
        az, _ = pix_to_dir(x, pc.astype(float), np.full(len(pc), x[5]))
        a, dist, (pe, pn) = S.silhouette(e, n, az, d)
        _, v, _ = dir_to_pix(x, az, a)
        c, r = to(pe, pn)
        ci, ri = np.floor(c).astype(int) - c0, np.floor(r).astype(int) - r0
        votes = {}
        for k in range(len(pc)):
            if not np.isfinite(pt[k]) or abs(v[k] - pt[k]) > ROW_AGREE_PX:
                continue
            r0_, c0_ = int(pt[k]) + 3, int(pc[k]) - 3
            box, vm = im[r0_:r0_ + 15, c0_:c0_ + 7].reshape(-1, 3), veg[r0_:r0_ + 15, c0_:c0_ + 7].ravel()
            if vm.sum() < 5:
                continue
            R, G, B = np.median(box[vm], 0)
            yel, lum = (R + G) / 2 - B, (R + G + B) / 3
            lab = 1 if yel >= BROAD_Y else 0 if (yel <= CONIFER_Y and lum < CONIFER_LUM) else -1
            if lab < 0:
                continue
            best, bh = 0, -1.0
            for dr in range(-3, 4):
                for dc in range(-3, 4):
                    i, j = ri[k] + dr, ci[k] + dc
                    if 0 <= i < seg.shape[0] and 0 <= j < seg.shape[1] and seg[i, j]:
                        hh = np.hypot(dr, dc)
                        if bh < 0 or hh < bh:
                            best, bh = seg[i, j], hh
            if best:
                votes.setdefault(int(best) - 1, []).append((lab, float(dist[k]), float(pc[k])))
        L = {}
        for c_, vv in votes.items():
            m = np.mean([w[0] for w in vv])
            if m >= 0.75 or m <= 0.25:
                L[c_] = (int(round(m)), len(vv), float(np.median([w[1] for w in vv])), float(np.median([w[2] for w in vv])))
        if slug == "trail":   # 008 shows no conifer on its row; its few dark columns are shaded cottonwoods
            L = {k: v for k, v in L.items() if v[0] == 1}
        out[slug] = L
        log(f"treeclass: {slug} ({s['id']}): {len(L)} crowns labelled, {sum(v[0] for v in L.values())} cottonwood")
    return out


def _fit_logistic(X, y, lam=1.0):
    mu, sd = X.mean(0), X.std(0) + 1e-9
    Z = np.c_[(X - mu) / sd, np.ones(len(X))]
    w = np.zeros(Z.shape[1])
    for _ in range(100):
        p = 1 / (1 + np.exp(-Z @ w))
        reg = lam * np.r_[np.ones(len(w) - 1), 0]
        w -= np.linalg.solve((Z * (p * (1 - p))[:, None]).T @ Z + np.diag(reg), Z.T @ (p - y) + reg * w)
    return {"mean": tuple(np.round(mu, 4)), "sd": tuple(np.round(sd, 4)), "w": tuple(np.round(w[:-1], 3)), "b": round(float(w[-1]), 3)}


def fit(args=None, log=print):
    T = crowns(VIEWS, points=True, log=log)
    seg, tops, c0, r0 = T["seg"]
    # every crown in the window (not only those inside VIEWS) keeps its index: rebuild the full feature table
    keep = T["kept"]
    L = _labels(T, log)
    full = {k: np.full(len(keep), np.nan) for k in ("gfrac", "first", "fill", "height", "drop", "radius")}
    for k in full:
        full[k][keep] = T[k]
    rows = lambda slugs: [(i, v) for s in slugs for i, v in L[s].items() if keep[i]]
    tr, te = rows([s for s, w in LABEL_FRAMES.items() if w == "fit"]), rows([s for s, w in LABEL_FRAMES.items() if w == "check"])
    report = {}
    for name, M in (("points", MODEL_POINTS), ("raster", MODEL_RASTER)):
        X = lambda R: np.stack([[full[f][i] for f in M["features"]] for i, _ in R])
        y = lambda R: np.array([v[0] for _, v in R], float)
        refit = _fit_logistic(X(tr), y(tr))
        Ft = {k: full[k][[i for i, _ in te]] for k in full}
        if name == "raster":
            Ft["first"] = np.full(len(te), np.nan)
        cls, _ = classify(Ft)
        agree = (cls == y(te)).astype(float)
        dist = np.array([v[2] for _, v in te])
        multi = np.array([v[1] >= 2 for _, v in te])
        Ftr = {k: full[k][[i for i, _ in tr]] for k in full}
        if name == "raster":
            Ftr["first"] = np.full(len(tr), np.nan)
        report[name] = {"refit": refit, "fit_crowns": len(tr), "fit_agree": round(float((classify(Ftr)[0] == y(tr)).mean()), 3),
                        "check_crowns": len(te), "check_cottonwood": int(y(te).sum()), "check_agree": round(float(agree.mean()), 3),
                        "check_agree_within_500m": round(float(agree[dist < 500].mean()), 3) if (dist < 500).any() else None,
                        "check_agree_two_columns_or_more": round(float(agree[multi].mean()), 3) if multi.any() else None}
        log(f"treeclass: {name}: {json.dumps(report[name])}")
    _sheet(T, L, full, log)
    return report


def _sheet(T, L, full, log=print):
    from PIL import Image, ImageDraw
    from . import wyoming_treeline as tl
    from . import wyoming_creek as wc
    from .wyoming_island_poses import dir_to_pix
    seg, tops, c0, r0 = T["seg"]
    d = wc.survey_doc("chm-0.5m.tif")
    te_, tn_ = wc._native_to_en(d, tops[:, 1] + c0 + 0.5, tops[:, 0] + r0 + 0.5)
    S = tl.Surface()
    seats = json.loads(tl.SEATS_JSON.read_text())["seats"]
    cls, _ = classify(full)
    panels = []
    for slug, role in LABEL_FRAMES.items():
        s = seats[slug]
        x, _ = tl.pose_x(slug)
        e, n = s["eye"]["east_m"], s["eye"]["north_m"]
        eye = float(S.ground(e, n)) + 2.4
        im = Image.open(tl.PHOTOS / s["id"] / "2200.webp").convert("RGB")
        dr = ImageDraw.Draw(im)
        ys = []
        for i, (lab, nv, dist, col) in L[slug].items():
            dd = math.hypot(te_[i] - e, tn_[i] - n)
            up = float(S.ground(te_[i], tn_[i])) + full["height"][i]
            az = math.degrees(math.atan2(te_[i] - e, tn_[i] - n)) % 360
            el = math.degrees(math.atan((up - eye) / dd))
            _u, v, _f = dir_to_pix(x, np.array([az]), np.array([el]))
            u, v = col, float(v[0])
            ys.append(v)
            ring = (90, 255, 90) if lab == 1 else (255, 150, 0)
            dr.ellipse([u - 10, v - 10, u + 10, v + 10], outline=ring, width=3)
            call = "C" if cls[i] == COTTONWOOD else "K" if cls[i] == CONIFER else CLASSES[cls[i]][0]
            ok = (cls[i] == COTTONWOOD) == (lab == 1)
            ws._text(dr, (u, v - 16), call, 22, fill=(255, 255, 255) if ok else (255, 40, 40), bold=True, anchor="mb", stroke=3)
        lo = int(max(0, np.percentile(ys, 5) - 170)) if ys else 400
        hi = min(im.size[1], lo + 520)
        ws._text(dr, (16, lo + 10), f"{s['id'][-3:]} ({role}): rings his colour's label (green broadleaf, orange conifer); "
                 f"letters the rule's call (C cottonwood, K conifer; red where they differ)", 24, bold=True, stroke=3)
        panels.append(im.crop((0, lo, im.size[0], hi)))
    W = 2200
    sheet = Image.new("RGB", (W, sum(p.size[1] for p in panels) + 8 * (len(panels) - 1)), (16, 16, 16))
    y = 0
    for p in panels:
        sheet.paste(p, (0, y))
        y += p.size[1] + 8
    FRAMES.mkdir(parents=True, exist_ok=True)
    ws._fit_jpeg(sheet, SHEET_JPG, 1_800_000)
    log(f"treeclass: {SHEET_JPG}")


def main(argv=None):
    ap = argparse.ArgumentParser(prog="wyoming_treeclass")
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("fit")
    m = sub.add_parser("map")
    for k in ("west", "east", "south", "north"):
        m.add_argument(k, type=float)
    m.add_argument("--no-points", action="store_true")
    a = ap.parse_args(argv)
    if a.cmd == "fit":
        print(json.dumps(fit(), indent=1))
    elif a.cmd == "map":
        T = crowns({"west": a.west, "east": a.east, "south": a.south, "north": a.north}, points=not a.no_points)
        print(json.dumps(counts(T)))


if __name__ == "__main__":
    sys.exit(main())
