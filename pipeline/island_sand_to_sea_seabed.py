"""The seabed round Cap de Formentor, from the survey's isobaths (Jack, December 7, 2026: "did we use LiDAR heights for
this seabed next to the cliffs? ... it's so shallow looking next to the cliff and there's a complete drop-off almost in
like a perfect square on the edges").

  pipeline/.venv/bin/python -m pipeline.island_sand_to_sea_seabed fetch [--zip <Mallorca_Isobaths.zip>]
  pipeline/.venv/bin/python -m pipeline.island_sand_to_sea_seabed rebed --layout cb    # a baked cape's sea, in place
  pipeline/.venv/bin/python -m pipeline.island_sand_to_sea_seabed past                 # sand-to-sea/cape-seabed.ts
  pipeline/.venv/bin/python -m pipeline.island_sand_to_sea_seabed facts [--layout cb]  # the profile; depths off the cliffs

THE SOURCE. Roca, M.; Lee, C. B.; Pertiwi, A. P.; Blume, A.; Caballero, I.; Navarro, G.; et al. (2024), "Bathymetric
isobaths from the Balearic Islands (0-40 m)", figshare, https://doi.org/10.6084/m9.figshare.27320685, CC BY 4.0: the
isobaths "retrieved from different projects across the island" that the same authors' 10 m raster interpolates
("Bathymetry Balearic Islands - 10 m raster", https://doi.org/10.6084/m9.figshare.26898310.v1, CC BY 4.0). `fetch`
reads Mallorca_Isobaths.zip (39 MB) once, keeps the lines inside BOX in terrain_cache/island-sand-to-sea/
formentor-isobaths.npz and deletes the zip. Round the cape the lines carry no depth (the attribute is 0); they come in
order, 0.48 m of depth apart, and each is dated by the raster's median along it (eight of its tiles, read by range into
the gitignored pipeline/.cache/balears-10m). The raster stops at 40 m, which holds the medians of the deepest sixteen
lines at 38 to 39 m; they take the series' own step instead (39.3 to 46.0 m).

WHERE IT IS. The lines run along the cape's south-east face and round to its tip's east face; none lies off the
north-west face within the box (1.5 km). There the bed is the same profile, measured on the other face: modelled.

WHAT IS TRUSTED. The lines from 25 m down. The shallower ones run in to the coastline the source takes as its 0 m
line; read as survey they leave 0 to 3 m of water at the foot of the tip's east face. Inside the 25 m line the bed
is the measured profile, stretched to that line.

WHAT IS DONE (Bed): on a 2 m grid in UTM 31N over BOX, the coast is IGN's MDT05 over 0.5 m (terrain_cache, CC BY 4.0).
  - the profile: the median distance from that coast to the trusted lines, by depth, through (0, 0), monotone (PCHIP);
    past the deepest line carried on at the slope of its last 6 m (measured, 0.05);
  - inside the 25 m line: the profile stretched by that line's own distance from the coast there (where it lies 30 m
    out under a cliff, 25 m is reached 30 m out);
  - from the 25 m line out: the profile plus the lines' own difference from it, carried between and past them
    (normalised convolution through a pyramid, then a 6 m blur, 40 m away from them);
  - both faded back to the plain profile over 40 to 300 m of sea from the nearest line (geodesic, round the land);
  - at the cliff foot, a fall of 2 to 9 m within about 15 m growing with the height of the cliff within 20 m of the
    coast (island_sand_to_sea_cape.cape_bed); then a blur of about a quarter of the distance from the coast, to 25 m,
    over the sea only (soften: the distance field's creases off every point of the coast go), and the bake's 1.5 m.
  The slab's coast is the slab's own (its distance field); only the stretch, the lines' difference and the fade are
  read from the grid, so the bed meets the slab's cliffs exactly. Past the slab (`past`), the same on the island's own
  coast, smoothed over 20 m more and taken every 40 m: at the slab's edges the two agree within about a metre.

NOT USED. IDEIB's 10 m isobaths (GOIB_Altimetria_IB layer 21, CC BY-SA): generalised chart lines, 10 m at 142 m from
the coast where the survey has 25 m at 64 m; the drawn profile's six numbers came from them until December 7.
EMODnet's DTM: within 1 km of the cape it is satellite-derived and saturates near 15 to 20 m. The raster itself as the
bed: its inverse-distance weighting leaves a dimple at every point, it stops at 40 m, and off the north-west face, where
there is no line, it is the interpolation's alone. MAPA's ESPACE multibeam
survey (its 2026 campaign finishes the Tramontana coast) would replace all of this; its download is behind a reCAPTCHA,
so a person fetches it.
"""

import argparse
import base64
import functools
import json
import struct
import subprocess
import sys
import zipfile

import cv2
import numpy as np

from . import paths

SITE = paths.REPO_ROOT / "site"
ISLAND = SITE / "public" / "_islands" / "sand-to-sea"
TERRAIN = paths.PIPELINE_DIR / "terrain_cache" / "island-sand-to-sea"
ISOBATHS = TERRAIN / "formentor-isobaths.npz"
MDT05 = TERRAIN / "formentor-mdt05.tif"
RASTER_URL = "https://ndownloader.figshare.com/files/48973726"
ISOBATHS_URL = "https://ndownloader.figshare.com/files/50047077"      # Mallorca_Isobaths.zip
RASTER_CACHE = paths.PIPELINE_DIR / ".cache" / "balears-10m"
SOURCE = {
    "name": "Roca, Lee, Pertiwi, Blume, Caballero, Navarro et al. (2024), Bathymetric isobaths from the Balearic Islands (0-40 m)",
    "url": "https://doi.org/10.6084/m9.figshare.27320685", "licence": "Creative Commons Attribution 4.0 International",
    "licenceUrl": "https://creativecommons.org/licenses/by/4.0/", "file": "pipeline/terrain_cache/island-sand-to-sea/formentor-isobaths.npz",
}
RASTER = {
    "name": "Roca, Lee, Pertiwi, Blume, Caballero, Navarro et al. (2024), Bathymetry Balearic Islands - 10 m raster "
            "(the depth of each unlabelled isobath: the raster's median along it)",
    "url": "https://doi.org/10.6084/m9.figshare.26898310.v1", "licence": "Creative Commons Attribution 4.0 International",
    "licenceUrl": "https://creativecommons.org/licenses/by/4.0/",
}
# The raster's index (BigTIFF; its last 438 kB) and the eight tiles round the cape (EPSG:4326, float32, tiles of 128)
IFD, END = 2388483910, 2388922122
OFFSETS, TILES, ACROSS = 146104, 36432, 276
PX, X0, Y0 = 8.996670880741638e-05, 1.1583917752756832, 40.09627205590796
ROWS, COLS = (11, 13), (176, 180)
# ETRS89 / UTM 31N metres (west, south, east, north): layout cb's past grid (water/past.ts PAST_PAD) and 300 m round it
BOX = (516714, 4421804, 519605, 4424695)
CELL = 2.0
TRUSTED = 25.0           # metres: the shallowest line read as survey
SERIES, REACH = (903, 994), 919   # the unlabelled lines round the cape, deepest first; the raster's 40 m holds those before REACH
KNOTS = (25.0, 30.0, 35.0, 40.0, 43.0, 46.0)  # the depths the profile is measured at
FADE = (40.0, 300.0)     # metres of sea from the nearest trusted line over which the bed goes over to the profile
PAST = {"x0": -810.0, "z0": -820.0, "cell": 40.0, "nx": 41, "nz": 42, "smooth": 20.0}


class SeabedError(RuntimeError):
    pass


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3 - 2 * t)


# --- fetch ----------------------------------------------------------------------------------------------------------


def _range(url, a, b):
    return subprocess.run(["curl", "-sL", "--fail", "-r", f"{a}-{b}", url], capture_output=True, check=True).stdout


def fetch_raster():
    RASTER_CACHE.mkdir(parents=True, exist_ok=True)
    want = [(r, c) for r in range(*ROWS) for c in range(*COLS) if not (RASTER_CACHE / f"{r}-{c}.f32").is_file()]
    if not want:
        return
    tail = _range(RASTER_URL, IFD, END)
    offs = struct.unpack(f"<{TILES}Q", tail[OFFSETS:OFFSETS + 8 * TILES])
    for r, c in want:
        k = r * ACROSS + c
        (RASTER_CACHE / f"{r}-{c}.f32").write_bytes(_range(RASTER_URL, offs[k], offs[k] + 4 * 128 * 128 - 1))


def raster():
    """The raster round the cape (metres, negative down; 0 is land and the sea past 40 m) and its first cell's corner."""
    a = np.block([[np.frombuffer((RASTER_CACHE / f"{r}-{c}.f32").read_bytes(), np.float32).reshape(128, 128) for c in range(*COLS)]
                  for r in range(*ROWS)])
    return a, X0 + COLS[0] * 128 * PX, Y0 - ROWS[0] * 128 * PX


def _transformer(src, dst):
    from pyproj import Transformer
    return Transformer.from_crs(src, dst, always_xy=True)


def _read_dbf(b):
    n, hl, rl = struct.unpack("<IHH", b[4:12])
    fields, p = [], 32
    while b[p] != 0x0D:
        fields.append((b[p:p + 11].split(b"\0")[0].decode(), chr(b[p + 11]), b[p + 16]))
        p += 32
    out = []
    for i in range(n):
        r, q, row = b[hl + i * rl: hl + (i + 1) * rl], 1, {}
        for name, typ, ln in fields:
            v = r[q:q + ln].decode("latin-1").strip()
            q += ln
            if typ in "NF":
                try:
                    v = float(v)
                except ValueError:
                    v = None
            row[name] = v
        out.append(row)
    return out


def _read_shp(b, box):
    """Each record's parts ([N, 2] arrays) whose bounding box meets `box`; None for the rest."""
    out, p = [], 100
    while p < len(b):
        _, cl = struct.unpack(">ii", b[p:p + 8])
        p0, p = p + 8, p + 8 + cl * 2
        if struct.unpack("<i", b[p0:p0 + 4])[0] == 0:
            out.append(None)
            continue
        xmin, ymin, xmax, ymax = struct.unpack("<4d", b[p0 + 4:p0 + 36])
        if xmax < box[0] or xmin > box[2] or ymax < box[1] or ymin > box[3]:
            out.append(None)
            continue
        npart, npt = struct.unpack("<ii", b[p0 + 36:p0 + 44])
        starts = list(np.frombuffer(b[p0 + 44:p0 + 44 + 4 * npart], "<i4")) + [npt]
        pts = np.frombuffer(b[p0 + 44 + 4 * npart:p0 + 44 + 4 * npart + 16 * npt], "<f8").reshape(npt, 2)
        out.append([pts[starts[k]:starts[k + 1]] for k in range(npart) if starts[k + 1] > starts[k]])
    return out


def fetch(zip_path=None, log=print):
    """The raster's tiles (to date the lines), then the isobaths inside BOX into ISOBATHS; the zip is deleted after
    unless it was given."""
    fetch_raster()
    given = zip_path is not None
    if not given:
        zip_path = RASTER_CACHE.parent / "balears-isobaths" / "Mallorca_Isobaths.zip"
        zip_path.parent.mkdir(parents=True, exist_ok=True)
        subprocess.run(["curl", "-sL", "--fail", "-o", str(zip_path), ISOBATHS_URL], check=True)
    with zipfile.ZipFile(zip_path) as z:
        names = z.namelist()
        shp = z.read(next(n for n in names if n.lower().endswith(".shp")))
        dbf = z.read(next(n for n in names if n.lower().endswith(".dbf")))
    recs, lines = _read_dbf(dbf), _read_shp(shp, BOX)
    del shp
    a, lon0, lat0 = raster()
    to_geo = _transformer(25831, 4326)
    margin = 50.0
    xy, starts, rec, median = [], [], [], []
    n = 0
    for i, parts in enumerate(lines):
        if not parts:
            continue
        runs = []
        for P in parts:
            k = (P[:, 0] > BOX[0] - margin) & (P[:, 0] < BOX[2] + margin) & (P[:, 1] > BOX[1] - margin) & (P[:, 1] < BOX[3] + margin)
            if k.sum() < 2:
                continue
            edges = np.flatnonzero(np.diff(np.r_[0, k.astype(np.int8), 0]))
            for s, e in zip(edges[::2], edges[1::2]):
                if e - s >= 2:
                    runs.append(P[s:e])
        if not runs or sum(len(r) for r in runs) < 10:
            continue
        Q = np.concatenate(runs)
        lon, lat = to_geo.transform(Q[:, 0], Q[:, 1])
        c, r = (np.asarray(lon) - lon0) / PX - 0.5, (lat0 - np.asarray(lat)) / PX - 0.5
        c0, r0 = np.clip(np.floor(c).astype(int), 0, a.shape[1] - 2), np.clip(np.floor(r).astype(int), 0, a.shape[0] - 2)
        fc, fr = c - c0, r - r0
        v = -((a[r0, c0] * (1 - fc) + a[r0, c0 + 1] * fc) * (1 - fr) + (a[r0 + 1, c0] * (1 - fc) + a[r0 + 1, c0 + 1] * fc) * fr)
        v = v[v > 0.05]
        med = float(np.median(v)) if len(v) >= 10 else float("nan")
        for R in runs:
            xy.append((R - (BOX[0], BOX[1])).astype(np.float32))
            starts.append(n)
            rec.append(i)
            median.append(med)
            n += len(R)
    rec, median = np.array(rec, np.int32), np.array(median, np.float32)
    label = np.array([-(recs[i]["depth"] or 0.0) for i in rec], np.float32)   # (the source's depths are negative)
    by = {int(i): float(m) for i, m in zip(rec, median)}
    lo, hi = SERIES
    step = (by[REACH] - by[hi]) / (hi - REACH)
    depth = np.where(label != 0, label,
                     np.where((rec >= lo) & (rec < REACH), by[REACH] + step * (REACH - rec), median)).astype(np.float32)
    about = {"source": SOURCE, "depthsFrom": RASTER, "box": {"utm31n": BOX, "epsg": 25831},
             "xy": "float32 metres east and north of the box's south-west corner", "starts": "first point of each run",
             "rec": "the record in Mallorca_Isobaths.shp", "median": "the raster's median depth along the record",
             "depth": f"metres: the record's label, else the raster's median; records {lo} to {REACH - 1} the series' "
                      f"step on from {REACH} ({step:.3f} m a record), the raster stopping at 40 m"}
    TERRAIN.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(ISOBATHS, xy=np.concatenate(xy), starts=np.array(starts, np.int64), rec=rec, median=median, depth=depth,
                        about=np.array(json.dumps(about)))
    if not given:
        zip_path.unlink()
    log(f"isobaths: {len(set(rec.tolist()))} lines, {len(rec)} runs, {n} points in the box; depths {depth.min():.2f} to "
        f"{depth.max():.2f} m; {ISOBATHS.relative_to(paths.REPO_ROOT)} {ISOBATHS.stat().st_size / 1e6:.2f} MB")


# --- the bed --------------------------------------------------------------------------------------------------------


def _pushpull(val, wt):
    """Values where wt > 0 carried smoothly everywhere: normalised convolution through a pyramid to one cell (whose
    value is the data's mean), then back down, each level keeping what it has and taking the rest from the one above."""
    Ws, Vs = [np.clip(wt, 0, 1).astype(np.float32)], [np.where(wt > 0, val, 0).astype(np.float32)]
    while max(Ws[-1].shape) > 1:
        W, V = Ws[-1], Vs[-1]
        h, w = W.shape
        size = ((w + 1) // 2, (h + 1) // 2)
        W2 = cv2.resize(W, size, interpolation=cv2.INTER_AREA)
        V2 = cv2.resize(W * V, size, interpolation=cv2.INTER_AREA) / np.maximum(W2, 1e-12)
        Ws.append(np.clip(W2 * 4, 0, 1))
        Vs.append(V2)
    V = np.full((1, 1), float((Ws[0] * Vs[0]).sum() / max(Ws[0].sum(), 1e-12)), np.float32)
    for lvl in range(len(Vs) - 2, -1, -1):
        h, w = Vs[lvl].shape
        V = Ws[lvl] * Vs[lvl] + (1 - Ws[lvl]) * cv2.resize(V, (w, h), interpolation=cv2.INTER_LINEAR)
    return V


class Bed:
    """The measured bed's fields over BOX (see the module's head): the profile, the stretch inside the 25 m line,
    the lines' difference from the profile, and the fade back to the profile."""

    def __init__(self, log=print):
        from scipy.interpolate import PchipInterpolator
        from skimage.graph import MCP_Geometric
        from .island_sand_to_sea import read_dem
        if not ISOBATHS.is_file():
            raise SeabedError(f"{ISOBATHS} is missing: pipeline/.venv/bin/python -m pipeline.island_sand_to_sea_seabed fetch")
        z = np.load(ISOBATHS)
        xy, starts, depth = z["xy"], list(z["starts"]) + [len(z["xy"])], z["depth"]
        self.n = n = int(round((BOX[2] - BOX[0]) / CELL))
        E = BOX[0] + (np.arange(n) + 0.5) * CELL
        N = BOX[3] - (np.arange(n) + 0.5) * CELL
        # the coast: MDT05 over 0.5 m (it ends short of the box's north and east edges, both open sea)
        dem, lon0, lat0, dlon, dlat = read_dem(MDT05)
        lon, lat = _transformer(25831, 4258).transform(*np.meshgrid(E, N))
        u = ((np.asarray(lon) - lon0) / dlon).astype(np.float32)
        v = ((lat0 - np.asarray(lat)) / dlat).astype(np.float32)
        sea = cv2.remap(dem.astype(np.float32), u, v, cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=0) <= 0.5
        dist = cv2.distanceTransform(sea.astype(np.uint8), cv2.DIST_L2, 5) * CELL
        # the trusted lines on the grid
        acc, cnt = np.zeros((n, n), np.float32), np.zeros((n, n), np.float32)
        for k, dep in enumerate(depth):
            if not dep >= TRUSTED:
                continue
            P = xy[starts[k]:starts[k + 1]].astype(np.float64)
            px = np.stack([P[:, 0] / CELL - 0.5, (BOX[3] - BOX[1] - P[:, 1]) / CELL - 0.5], 1)
            m = np.zeros((n, n), np.uint8)
            cv2.polylines(m, [np.round(px * 16).astype(np.int32)], False, 1, 1, cv2.LINE_8, 4)
            acc += m * dep
            cnt += m
        data = (cnt > 0) & sea & (dist > 1.0)
        dep = np.where(data, acc / np.maximum(cnt, 1), 0)
        # the profile: median distance to each depth, through (0, 0), monotone
        dd = []
        for t in KNOTS:
            k = data & (np.abs(dep - t) <= 0.75)
            dd.append(float(np.median(dist[k])))
        dd = np.maximum.accumulate(dd)
        self.knots = [(0.0, 0.0)] + [(round(float(a), 1), t) for a, t in zip(dd, KNOTS)]
        self.slope = (KNOTS[-1] - KNOTS[-3]) / (dd[-1] - dd[-3])
        xs, ys = [p[0] for p in self.knots], [p[1] for p in self.knots]
        self._pc = PchipInterpolator(xs, ys)
        self._last = (xs[-1], ys[-1])
        table = np.linspace(0, xs[-1], 4000)
        self._inv = (self._pc(table), table)
        self.d25 = self.inverse(TRUSTED)
        # the lines' difference from the profile, carried
        r = np.where(data, dep - self.profile(dist), 0).astype(np.float32)
        r = _pushpull(r, data)
        gd, _ = MCP_Geometric(np.where(sea, 1.0, 1e4)).find_costs(np.argwhere(data))
        gd = gd * CELL
        far = smoothstep(10.0, 120.0, gd)        # (between the lines 6 m of blur; away from them 40 m, so the pyramid's cells go)
        self.r = (cv2.GaussianBlur(r, (0, 0), 6.0 / CELL) * (1 - far) + cv2.GaussianBlur(r, (0, 0), 40.0 / CELL) * far).astype(np.float32)
        # the stretch inside the 25 m line: that line's own distance from the coast, against the profile's
        k25 = data & (dep < TRUSTED + 2.0)
        s = np.where(k25, dist / self.inverse(np.where(k25, dep, TRUSTED)), 1).astype(np.float32)
        self.s = np.clip(cv2.GaussianBlur(_pushpull(s, k25), (0, 0), 10.0 / CELL), 0.25, 4.0)
        # the fade: geodesic metres of sea to the nearest trusted line
        self.w = (1 - smoothstep(FADE[0], FADE[1], gd)).astype(np.float32)
        self.sea, self.dist, self.data, self.dep = sea, dist, data, dep
        log(f"seabed: {int(data.sum())} cells of the trusted lines; profile {self.knots}, then {self.slope:.3f} a metre; "
            f"25 m at {self.d25:.1f} m from the coast")

    def profile(self, d):
        d = np.asarray(d, np.float64)
        out = self._pc(np.minimum(d, self._last[0]))
        return np.where(d > self._last[0], self._last[1] + (d - self._last[0]) * self.slope, out)

    def inverse(self, depth):
        return np.interp(depth, *self._inv)

    def fields(self, lon, lat):
        """(stretch, difference, fade) at geographic points (ETRS89 degrees); the profile alone off the box."""
        E, N = _transformer(4258, 25831).transform(np.asarray(lon, np.float64), np.asarray(lat, np.float64))
        u = ((np.asarray(E) - BOX[0]) / CELL - 0.5).astype(np.float32)
        v = ((BOX[3] - np.asarray(N)) / CELL - 0.5).astype(np.float32)
        get = lambda a, out: cv2.remap(a.astype(np.float32), u, v, cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=out)
        return get(self.s, 1.0), get(self.r, 0.0), get(self.w, 0.0)

    def depth(self, d, s, r, w):
        """The bed (metres down, positive) at a distance d from the coast, given the fields there."""
        d = np.asarray(d, np.float64)
        s = 1 + w * (s - 1)                     # (the stretch is the lines' own: none where they are far)
        inner = self.profile(d / s)
        outer = self.profile(d) + w * r
        t = smoothstep(0.8, 1.2, d / (self.d25 * s))
        return (inner + t * (outer - inner)).astype(np.float32)


def _blur(a, sig, odd=True):
    """A Gaussian blur whose edges carry the field's trend on (the border an odd reflection, 2 f(edge) - f(mirror)),
    so a bed that deepens toward the slab's edge is not pulled shallower there."""
    p = int(np.ceil(3 * sig))
    if not odd or p < 1:
        return cv2.GaussianBlur(a, (0, 0), sig)
    p = min(p, a.shape[0] - 1, a.shape[1] - 1)
    m = cv2.copyMakeBorder(a, p, p, p, p, cv2.BORDER_REFLECT_101)
    e = cv2.copyMakeBorder(a, p, p, p, p, cv2.BORDER_REPLICATE)
    return cv2.GaussianBlur(2 * e - m, (0, 0), sig)[p:-p, p:-p]


def soften(depth, d, cell):
    """The bed rounded the further it lies from the coast (a blur of about a quarter of the distance, to 25 m, over
    the sea only): the creases a distance field draws off every point of a coast go, and the foot of a cliff stays."""
    depth = depth.astype(np.float32)
    sea = (d > 0).astype(np.float32)
    out, prev = depth, 0.0
    for sig in (4.0, 10.0, 25.0):
        k = smoothstep(4 * prev, 4 * sig, d) if prev else np.clip(d / (4 * sig), 0, 1)
        b = _blur(depth * sea, sig / cell) / np.maximum(_blur(sea, sig / cell, odd=False), 1e-3)
        out = out + k * (b - out)
        prev = sig
    return out


@functools.lru_cache(maxsize=1)
def bed():
    return Bed()


def slab_fields(frame, xx, zz):
    """The fields at slab metres (the island's Frame)."""
    lon, lat = frame.to_lonlat(np.asarray(xx, np.float64), np.asarray(zz, np.float64))
    return bed().fields(lon, lat)


def standin():
    b = bed()
    return ("Measured: the seabed off the cape's south-east face and its tip's east face, from the 2024 Balearic isobaths (Roca, Lee, "
            "Pertiwi, Blume, Caballero, Navarro et al., CC BY 4.0; the lines from 25 m down, dated by the same authors' 10 m raster): "
            f"their median distances from the coast make a profile ({', '.join(f'{t:.0f} m at {a:.0f} m' for a, t in b.knots[1:])}), "
            "stretched inside the 25 m line to its own distance there and carried past it by the lines' own departures from the "
            f"profile; past the deepest line (46 m) on at its slope ({b.slope:.2f}). Modelled from it: the north-west face, which "
            "has no line within 1.5 km (the same profile), and the water inside the 25 m line everywhere (the source's shallower "
            "lines run in to the coastline it takes as 0 m). Drawn: the shore's last 3 m (a ramp from the water to the survey's first land "
            "height) and a fall of 2 to 9 m at the cliff foot growing with the height of the cliff within 20 m of the coast. Not "
            "used: EMODnet's DTM (satellite-derived within 1 km of the cape, saturating near 15 to 20 m) and IDEIB's 10 m isobaths "
            "(generalised chart lines). Drawn: the bed off the drawn shores.")


def sources():
    return [dict(SOURCE, name=SOURCE["name"] + ": the seabed off the cape (lines from 25 m down)"), dict(RASTER)]


# --- a baked cape's sea, in place -----------------------------------------------------------------------------------


def _decode(path, meta):
    q = np.fromfile(path, "<u2").reshape(meta["height"], meta["width"])
    return q, meta["min_m"] + q.astype(np.float64) / 65535 * (meta["max_m"] - meta["min_m"])


def _encode(v, meta):
    q = np.round((np.maximum(v, meta["min_m"]) - meta["min_m"]) / (meta["max_m"] - meta["min_m"]) * 65535)
    return np.clip(q, 0, 65535).astype("<u2")


def _sha(b):
    import hashlib
    return hashlib.sha256(b).hexdigest()


def fine_ground(folder, lay):
    """The fine (0.5 m) ground of a cape layout, slab order: the window inside its rect (land as baked), and the 2 m
    heights' sea outside it (bilinear); the land mask."""
    from .island_sand_to_sea import FINE
    if lay["engine"]["far"] != "z = W":
        raise SeabedError("only slabs whose far edge is z = W")
    L, W = lay["L"], lay["W"]
    nx, nz = int(round(L / FINE)) + 1, int(round(W / FINE)) + 1
    hj = json.loads((folder / "heights.json").read_text())
    _, e2 = _decode(folder / "heights.bin", hj)
    h2 = e2[::-1, :].astype(np.float32)
    jj, ii = np.mgrid[0:nz, 0:nx].astype(np.float32) / 4          # (a fine sample i lies at 2 m sample i / 4)
    up = cv2.remap(h2, ii, jj, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    wj = json.loads((folder / "cape-heights.json").read_text())
    sr = wj["slabRect"]
    _, ew = _decode(folder / "cape-heights.bin", wj["meta"])
    win = ew[::-1, :].astype(np.float32)
    i0, j0 = int(round(sr["x0"] / FINE)), int(round(sr["z0"] / FINE))
    h = up.copy()
    h[j0:j0 + win.shape[0], i0:i0 + win.shape[1]] = win
    inside = np.zeros(h.shape, bool)
    inside[j0:j0 + win.shape[0], i0:i0 + win.shape[1]] = True
    if (h2 > 0).any() and ((up > 0) & ~inside).any():
        raise SeabedError(f"{folder}: land outside the detail window")
    return h, h > 0, (i0, j0, win.shape), hj, wj


def rebed(lid="cb", log=print):
    """The slab's sea under a baked cape layout made the measured bed, in place: the detail windows' and the 2 m
    heights' sea samples, the normals at sea, meta.json's bed and sources, the files' hashes. Land is left as baked,
    byte for byte; a sea sample is never made shallower than it was within 2 cm of the surface."""
    from PIL import Image
    from . import island_sand_to_sea as S
    from .terrain import _atomic_write_bytes, _json_bytes
    lay = S.LAYOUTS[lid]
    if lay.get("compose") != "cape":
        raise SeabedError(f"layout {lid} is not a cape layout: bake it (python -m pipeline.island_sand_to_sea bake --layout {lid})")
    folder = ISLAND / lid
    fr = S.Frame(lay)
    h, land, (i0, j0, wshape), hj, wj = fine_ground(folder, lay)
    nz, nx = h.shape
    xx = np.repeat((np.arange(nx) * S.FINE).astype(np.float32)[None, :], nz, 0)
    new, info = S.shore_and_bed(np.where(land, h, -1.0).astype(np.float32), xx, 0.0, np.ones(nx, bool), log=log, frame=fr)
    full = np.where(land, h, new).astype(np.float32)
    # the detail windows (the window, its November 6 original, and rock2's), their sea samples only
    wm = wj["meta"]
    shas = {}
    for name in ("cape-heights.bin", "cape-heights-old.bin", "cape-heights-rock2.bin"):
        f = folder / name
        if not f.is_file():
            continue
        q, e = _decode(f, wm)
        sea = e <= 0
        win_new = full[j0:j0 + wshape[0], i0:i0 + wshape[1]][::-1, :]
        v = np.minimum(win_new, np.maximum(e, -0.02))
        q2 = q.copy()
        q2[sea] = _encode(v[sea], wm)
        clamped = int((sea & (v < wm["min_m"])).sum())
        _atomic_write_bytes(f, q2.tobytes())
        shas[name] = _sha(q2.tobytes())
        log(f"{lid}/{name}: {int(sea.sum())} sea samples ({int((q2 != q).sum())} changed, {clamped} held at the file's floor "
            f"{wm['min_m']} m); land untouched")
    # the 2 m heights
    q, e = _decode(folder / "heights.bin", hj)
    old2 = e[::-1, :]
    q2 = S.quarter(full).astype(np.float64)
    v = np.where(old2 > 0, old2, np.minimum(q2, np.maximum(old2, -0.02)))[::-1, :]
    sea = e <= 0
    qn = q.copy()
    qn[sea] = _encode(v[sea], hj)
    _atomic_write_bytes(folder / "heights.bin", qn.tobytes())
    hj["bin_sha256"] = _sha(qn.tobytes())
    _atomic_write_bytes(folder / "heights.json", _json_bytes(hj))
    log(f"{lid}/heights.bin: {int(sea.sum())} sea samples ({int((qn != q).sum())} changed, "
        f"{int((sea & (v < hj['min_m'])).sum())} held at the file's floor {hj['min_m']} m)")
    # the normals at sea
    nimg = np.asarray(Image.open(folder / "normal.png").convert("RGB")).copy()
    n = S.normal_map(full, S.FINE)
    nn = np.round((n * 0.5 + 0.5) * 255).astype(np.uint8)
    if nimg.shape != nn.shape:
        raise SeabedError(f"normal.png is {nimg.shape}, the ground {nn.shape}")
    nimg[~land] = nn[~land]
    Image.fromarray(nimg, "RGB").save(folder / "normal.png", compress_level=9)
    # the hashes and the record
    wj["bin_sha256"] = shas.get("cape-heights.bin", wj.get("bin_sha256"))
    _atomic_write_bytes(folder / "cape-heights.json", _json_bytes(wj))
    r2 = folder / "rock2.json"
    if r2.is_file() and "cape-heights-rock2.bin" in shas:
        doc = json.loads(r2.read_text())
        doc["window"]["window_sha256"] = shas["cape-heights-rock2.bin"]
        r2.write_text(json.dumps(doc, indent=1))
    meta = json.loads((folder / "meta.json").read_text())
    meta["composition"]["bed"] = info
    meta["heightRange"]["min"] = round(min(float(meta["heightRange"]["min"]), float(full.min())), 2)
    meta["standIns"] = [standin() if s.startswith("Drawn: the shore's last 3 m") or s.startswith("Measured: the seabed") else s
                        for s in meta["standIns"]]
    keep = [s for s in meta["sources"] if not s["name"].startswith(("IDEIB", "Roca,"))]
    at = next(i for i, s in enumerate(keep) if s["name"].startswith("EMODnet"))
    meta["sources"] = keep[:at] + sources() + keep[at:]
    _atomic_write_bytes(folder / "meta.json", _json_bytes(meta))
    log(f"{lid}: bed {info}")
    return full, land


# --- past the slab --------------------------------------------------------------------------------------------------


def past(lid="cb", log=print):
    """site/src/islands/sand-to-sea/cape-seabed.ts: the same bed on a 40 m grid round the slab (water/past.ts), the
    island's own coast only (past the cut there is no land: past.ts deepens it from the cut)."""
    from . import island_sand_to_sea as S
    lay = S.LAYOUTS[lid]
    fr = S.Frame(lay)
    L, W = lay["L"], lay["W"]
    hj = json.loads((ISLAND / lid / "heights.json").read_text())
    _, e2 = _decode(ISLAND / lid / "heights.bin", hj)
    land2 = e2 > 0                                   # engine order: row 0 at world Z = -W/2, column 0 at X = -L/2
    g = 2.0
    X = np.arange(PAST["x0"], PAST["x0"] + (PAST["nx"] - 1) * PAST["cell"] + g / 2, g)
    Z = np.arange(PAST["z0"], PAST["z0"] + (PAST["nz"] - 1) * PAST["cell"] + g / 2, g)
    land = np.zeros((len(Z), len(X)), bool)
    ox, oz = int(round((-L / 2 - X[0]) / g)), int(round((-W / 2 - Z[0]) / g))
    land[oz:oz + land2.shape[0], ox:ox + land2.shape[1]] = land2
    d = cv2.distanceTransform((~land).astype(np.uint8), cv2.DIST_L2, 5) * g
    XX, ZZ = np.meshgrid(X, Z)
    b = bed()
    s, r, w = slab_fields(fr, XX + L / 2, W / 2 - ZZ)
    depth = np.where(land, 0, soften(b.depth(d, s, r, w), d, g)).astype(np.float32)
    depth = _blur(depth, PAST["smooth"] / g)
    step = int(round(PAST["cell"] / g))
    out = depth[::step, ::step]
    assert out.shape == (PAST["nz"], PAST["nx"]), out.shape
    byte = np.clip(np.round(out * 2), 0, 255).astype(np.uint8)
    text = (
        "// Written by pipeline/island_sand_to_sea_seabed.py (past); do not edit by hand. The seabed round the cape, half metres, a\n"
        "// byte each: row j is z = z0 + j cell, column i is x = x0 + i cell (world metres). The slab's own bed carried past it: the\n"
        "// 2024 Balearic isobaths (Roca, Lee, Pertiwi, Blume, Caballero, Navarro and others, figshare,\n"
        "// doi.org/10.6084/m9.figshare.27320685, CC BY 4.0) as that script's head says; the island's coast only, smoothed over 20 m.\n"
        f"export const CAPE_SEABED = {{\n  x0: {PAST['x0']:g},\n  z0: {PAST['z0']:g},\n  cell: {PAST['cell']:g},\n  nx: {PAST['nx']},\n"
        f"  nz: {PAST['nz']},\n  step: 0.5,\n  data:\n    '{base64.b64encode(byte.tobytes()).decode()}',\n}};\n"
    )
    (SITE / "src/islands/sand-to-sea/cape-seabed.ts").write_text(text)
    log(f"past: {byte.shape}, {byte.min() / 2} to {byte.max() / 2} m")
    return byte


def past_grid_text(text):
    """CAPE_SEABED's bytes and grid from cape-seabed.ts's text."""
    import re
    v = {k: float(re.search(rf"{k}: (-?[\d.]+)", text).group(1)) for k in ("x0", "z0", "cell", "nx", "nz", "step")}
    data = np.frombuffer(base64.b64decode(re.search(r"'([A-Za-z0-9+/=]+)'", text).group(1)), np.uint8)
    return v, data.reshape(int(v["nz"]), int(v["nx"])).astype(np.float64) * v["step"]


def catmull(g, a, x, z):
    """past.ts's `measured`: the grid's depth at world points, Catmull-Rom."""
    u = np.clip((x - g["x0"]) / g["cell"], 0, g["nx"] - 1)
    v = np.clip((z - g["z0"]) / g["cell"], 0, g["nz"] - 1)
    i, j = np.minimum(g["nx"] - 2, np.floor(u)).astype(int), np.minimum(g["nz"] - 2, np.floor(v)).astype(int)
    w = lambda t: [((2 - t) * t - 1) * t * 0.5, ((3 * t - 5) * t * t + 2) * 0.5, ((4 - 3 * t) * t + 1) * t * 0.5, (t - 1) * t * t * 0.5]
    wx, wz = w(u - i), w(v - j)
    out = 0
    for n_ in range(4):
        jj = np.clip(j + n_ - 1, 0, int(g["nz"]) - 1)
        for m_ in range(4):
            out = out + wz[n_] * wx[m_] * a[jj, np.clip(i + m_ - 1, 0, int(g["nx"]) - 1)]
    return np.maximum(out, 0)


# --- facts ----------------------------------------------------------------------------------------------------------


def _git_bytes(rel):
    return subprocess.run(["git", "-C", str(paths.REPO_ROOT), "show", f"HEAD:{rel}"], capture_output=True, check=True).stdout


def facts(lid="cb", rev=True, log=print):
    """The profile; old (git HEAD) and new depths along lines off the cliffs; the slab's edge against the past grid."""
    from . import island_sand_to_sea as S
    b = bed()
    log(f"profile: {b.knots}, then {b.slope:.3f} a metre; 25 m at {b.d25:.1f} m")
    lay = S.LAYOUTS[lid]
    folder = ISLAND / lid
    rel = folder.relative_to(paths.REPO_ROOT)

    def ground(get):
        hj = json.loads(get("heights.json"))
        wj = json.loads(get("cape-heights.json"))
        q2 = np.frombuffer(get("heights.bin"), "<u2").reshape(hj["height"], hj["width"])
        h2 = (hj["min_m"] + q2 / 65535 * (hj["max_m"] - hj["min_m"]))[::-1, :].astype(np.float32)
        wm = wj["meta"]
        qw = np.frombuffer(get("cape-heights.bin"), "<u2").reshape(wm["height"], wm["width"])
        win = (wm["min_m"] + qw / 65535 * (wm["max_m"] - wm["min_m"]))[::-1, :].astype(np.float32)
        sr = wj["slabRect"]
        return h2, win, sr

    def at(g, x, z):
        h2, win, sr = g
        u, v = (x - sr["x0"]) / S.FINE, (z - sr["z0"]) / S.FINE
        if 0 <= u < win.shape[1] - 1 and 0 <= v < win.shape[0] - 1:
            return float(cv2.getRectSubPix(win, (1, 1), (u, v))[0, 0])
        return float(cv2.getRectSubPix(h2, (1, 1), (x / 2.0, z / 2.0))[0, 0])

    new = ground(lambda n: (folder / n).read_bytes())
    old = ground(lambda n: _git_bytes(f"{rel}/{n}")) if rev else None
    L, W = lay["L"], lay["W"]
    # metres from the coast (the window's land; there is none outside it), to read each line at true distances
    h2n, win, sr = new
    land = np.zeros((int(round(W / 0.5)) + 1, int(round(L / 0.5)) + 1), np.uint8)
    i0, j0 = int(round(sr["x0"] / 0.5)), int(round(sr["z0"] / 0.5))
    land[j0:j0 + win.shape[0], i0:i0 + win.shape[1]] = win > 0
    dist = cv2.distanceTransform(1 - land, cv2.DIST_L2, 5) * 0.5
    rows = []
    for face, start, step in (("north", lambda c: (c, W), (0, -1)), ("south", lambda c: (c, 0.0), (0, 1)), ("east", lambda c: (L, c), (-1, 0))):
        for c in ((L / 2 - 200, L / 2, L / 2 + 200) if face != "east" else (W / 2 - 100, W / 2, W / 2 + 100)):
            x, z = start(c)
            while 0 <= x <= L and 0 <= z <= W and not land[int(round(z / 0.5)), int(round(x / 0.5))]:   # in to the coast
                x, z = x + step[0] * 0.5, z + step[1] * 0.5
            if not (0 <= x <= L and 0 <= z <= W):
                continue
            line, want = [], [5, 10, 20, 30, 50, 75, 100]
            px, pz = x, z
            while want and 0 <= px <= L and 0 <= pz <= W:
                px, pz = px - step[0] * 0.5, pz - step[1] * 0.5
                if 0 <= px <= L and 0 <= pz <= W and dist[int(round(pz / 0.5)), int(round(px / 0.5))] >= want[0]:
                    line.append((want.pop(0), -at(old, px, pz) if old else None, -at(new, px, pz)))
            X, Z = x - L / 2, W / 2 - z
            rows.append((face, round(X), round(Z), line))
            log(f"{face:5s} coast at world ({X:5.0f}, {Z:5.0f}), metres from the coast: old -> new depth: " + "  ".join(
                f"{dd:3d}: {'' if o is None else f'{o:4.1f}'} -> {n:4.1f}" for dd, o, n in line))
    # the slab's edge against the past grid, as past.ts reads it
    text_new = (SITE / "src/islands/sand-to-sea/cape-seabed.ts").read_text()
    for tag, h2, text in (("new", new[0], text_new),) + ((("old", old[0], _git_bytes("site/src/islands/sand-to-sea/cape-seabed.ts").decode()),) if old else ()):
        g, a = past_grid_text(text)
        nz2, nx2 = h2.shape
        ring = [(i, 0) for i in range(nx2)] + [(nx2 - 1, j) for j in range(nz2)] + [(i, nz2 - 1) for i in range(nx2)] + [(0, j) for j in range(nz2)]
        ii, jj = np.array([p[0] for p in ring]), np.array([p[1] for p in ring])
        down = -h2[jj, ii]
        X, Z = ii * 2.0 - L / 2, W / 2 - jj * 2.0
        diff = down - catmull(g, a, X, Z)
        sea = down > 1
        for side, k in (("front (z 0)", jj == 0), ("back (z W)", jj == nz2 - 1), ("tip (x L)", ii == nx2 - 1), ("cut (x 0)", ii == 0)):
            m = sea & k
            if m.any():
                log(f"edge {tag} {side}: the slab's bed less the past grid's, median {np.median(diff[m]):+5.1f} m, "
                    f"p10 {np.percentile(diff[m], 10):+5.1f}, p90 {np.percentile(diff[m], 90):+5.1f}; slab bed median {np.median(down[m]):.1f} m")
    return rows


def main(argv=None):
    ap = argparse.ArgumentParser(prog="python -m pipeline.island_sand_to_sea_seabed", description=__doc__.split("\n\n")[0])
    sub = ap.add_subparsers(dest="cmd", required=True)
    f = sub.add_parser("fetch")
    f.add_argument("--zip", default=None, help="a copy of Mallorca_Isobaths.zip already on disk (kept)")
    for name in ("rebed", "past", "facts"):
        p = sub.add_parser(name)
        p.add_argument("--layout", default="cb")
    a = ap.parse_args(argv)
    from pipeline import island_sand_to_sea_seabed as M       # (one module, so one Bed, when run as __main__)
    fetch, rebed, past, facts = M.fetch, M.rebed, M.past, M.facts
    try:
        if a.cmd == "fetch":
            from pathlib import Path
            fetch(Path(a.zip) if a.zip else None)
        elif a.cmd == "rebed":
            rebed(a.layout)
        elif a.cmd == "past":
            past(a.layout)
        else:
            facts(a.layout)
    except (SeabedError, M.SeabedError) as e:
        print(f"island_sand_to_sea_seabed: {e}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
