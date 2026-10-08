"""Sand to sea island: the cape from Spain's 2024 50 cm survey, for pipeline/island_sand_to_sea.py's bake.

    pipeline/.venv/bin/python -m pipeline.island_sand_to_sea_cape facts
        offline: prints what the survey says at the lighthouse, how far OpenStreetMap sits from it, and the land

The survey is PNOA-LiDAR's third coverage (flown 2024; IGN/CNIG, CC BY 4.0, "MDT50cm-cob3 2022-2025 CC-BY 4.0
scne.es"): the bare-earth model MDT50CM (0.5 m cells, float, EPSG:3043, orthometric metres) and the surface model
MDS50CM (the same grid, with buildings, walls and trees), four sheets each of MTN50 sheet 0645, which a person
downloads from the CNIG centre (a reCAPTCHA stands in front of it) into terrain_cache/island-sand-to-sea/.

What is done here:
  - the four sheets are mosaicked over a window round the cape (1,750 m square, 12 M cells) and read on any slab
    grid through the slab's own frame (true north, the vantage at a stated place), projected to UTM 31N by pyproj,
    and interpolated by a cubic B-spline (exact at the samples, C2 between them, so normals carry no grid). Outside
    the window the island's older 5 m cape (MDT05) is read instead, feathered over 40 m; nothing the island shows at
    full weight lies there.
  - Land and sea. The model codes the open sea 0 where no pulse came back and carries the water's own returns
    elsewhere, smoothly interpolated, at 0.9 to 2.1 m (a datum and sea-surface bias, not ground). Land is ground
    over 2.4 m or rough; the rest is sea. No land under 2.4 m is kept (the cape's shore is cliff and boulders).
  - Canopy height: the surface model less the bare earth, on land (trees over about 1.5 m, shrubs 0.3 to 1.5 m).
  - OpenStreetMap's registration on the survey: its road centrelines are shifted to where the survey's road bench is
    flattest across (a search over +-6 m); the house and annex agree within a metre. The shift is applied to the
    road and building masks, not to the lighthouse's node (the lighthouse's plan is registered by its own builder).
  - The seabed off the cape (modelled; neither source below can be used as it stands):
      EMODnet's DTM (CC BY 4.0, 1/16 arc-minute) within a kilometre of the cape is EOMAP's satellite-derived band,
      which saturates near 15 to 20 m: it reads 0 to -12 m where the charts' isobaths read -10 to -60 m, so a bed
      that fell to it would put a lagoon at the foot of 180 m cliffs. It is sampled and reported, not used.
      IDEIB's 10 m isobaths (GOIB_Altimetria_IB layer 21; licence not confirmed) are used only as numbers, as a
      guide to the profile's shape: the median distance from the survey's coast to each isobath round the cape.
    The bed is a profile of the distance from the coast through those distances, with a steep fall at the cliff
    foot whose depth grows with the height of the cliff above it.
"""

import argparse
import json
import math
import sys
from pathlib import Path

import cv2
import numpy as np

from . import paths
from .terrain import metres_per_degree

CACHE = paths.PIPELINE_DIR / "terrain_cache" / "island-sand-to-sea"
SHEETS = ("0645-1-2", "0645-1-3", "0645-2-2", "0645-2-3")
MDT = "MDT50CM-ETRS89-H31-{}-COB3-V1.tif"
MDS = "MDS50CM-ETRS89-H31-{}-COB3-V1.tif"
SURVEY = {
    "dataset": "PNOA-LiDAR third coverage: MDT50CM (bare earth) and MDS50CM (surface), MTN50 sheet 0645 (IGN/CNIG)",
    "flown": "2024",
    "grid": "0.5 m, float32, EPSG:3043 (ETRS89 / UTM 31N), orthometric metres",
    "licence": "Creative Commons Attribution 4.0 International",
    "licence_url": "https://creativecommons.org/licenses/by/4.0/",
    "notice": "MDT50cm-cob3 2022-2025 CC-BY 4.0 scne.es; MDS50cm-cob3 2022-2025 CC-BY 4.0 scne.es",
    "source": "https://centrodedescargas.cnig.es/CentroDescargas/modelo-digital-terreno-mdt50cm",
}
EPSG_SHEET = 3043
EPSG_GEO = 4258                      # ETRS89 geographic (OpenStreetMap's WGS84 differs by under a metre here)
# The window the sheets are read over (UTM 31N metres): every layout's cape and 450 m of ground behind the cut.
WINDOW = (517250.0, 4422330.0, 519000.0, 4424080.0)   # west, south, east, north
CELL = 0.5
LAND_ABOVE = 2.4                     # metres: the water's own returns lie under this
FEATHER = 40.0                       # metres over which the 50 cm hands over to the 5 m outside the window
# The isobaths' median distance from the survey's coast round the cape (metres to each depth), measured once from
# IDEIB's layer 21 (scratch probe, October 8; the polygons are not kept: their licence is not confirmed).
ISOBATHS = ((0.0, 0.0), (142.0, 10.0), (202.0, 20.0), (292.0, 30.0), (365.0, 40.0), (430.0, 50.0), (490.0, 60.0))
EMODNET = {
    "file": "emodnet-mean-formentor.tif",
    "dataset": "EMODnet Bathymetry DTM, coverage emodnet__mean (1/16 arc-minute)",
    "url": "https://ows.emodnet-bathymetry.eu/wcs?service=WCS&version=2.0.1&request=GetCoverage&coverageId=emodnet__mean"
           "&subset=Lat(39.90,40.02)&subset=Long(3.10,3.32)&format=image/tiff",
    "licence": "Creative Commons Attribution 4.0 International",
}


def sheet_paths(kind=MDT):
    return [CACHE / kind.format(s) for s in SHEETS]


def available():
    return all(p.is_file() for p in sheet_paths(MDT))


def mosaic(kind=MDT, window=WINDOW):
    """The sheets merged over the window at 0.5 m: (array [row, col] north row first, transform)."""
    import rasterio
    from rasterio.merge import merge
    ds = [rasterio.open(p) for p in sheet_paths(kind)]
    try:
        arr, tr = merge(ds, bounds=window, res=CELL, nodata=-32767)
    finally:
        for d in ds:
            d.close()
    a = arr[0].astype(np.float32)
    a[a < -1000] = 0.0
    return a, tr


def classify_land(h):
    """Land on the survey: over LAND_ABOVE, or rough (the water's returns are smooth). Small specks of either go."""
    mu = cv2.blur(h, (7, 7))
    sd = np.sqrt(np.maximum(cv2.blur(h * h, (7, 7)) - mu * mu, 0))
    land = (h > LAND_ABOVE) | ((h > 1.2) & (sd > 0.35))
    land = cv2.morphologyEx(land.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    n, lab, st, _ = cv2.connectedComponentsWithStats(land, connectivity=8)
    small = np.isin(lab, [k for k in range(1, n) if st[k, cv2.CC_STAT_AREA] < 16])     # under 4 m2
    land = land.astype(bool) & ~small
    n, lab, st, _ = cv2.connectedComponentsWithStats((~land).astype(np.uint8), connectivity=4)
    holes = np.isin(lab, [k for k in range(1, n) if st[k, cv2.CC_STAT_AREA] < 64])      # pools under 16 m2 inland
    return land | holes


class Cape50:
    """The 50 cm survey, sampled on any slab grid through its Frame, with the 5 m cape outside the window."""

    def __init__(self, fallback=None, log=print):
        from pipeline.island_sand_to_sea import bspline_coefficients
        from pyproj import Transformer
        t0 = __import__("time").time()
        self.h, self.tr = mosaic(MDT)
        self.land = classify_land(self.h)
        # the sea is read at 0 and the land as surveyed; the spline runs through the water's own returns near the
        # shore (they sit at about a metre, so no cliff foot is dragged down to a false zero)
        self.coef = bspline_coefficients(self.h)
        self.fallback = fallback
        self.to_utm = Transformer.from_crs(EPSG_GEO, EPSG_SHEET, always_xy=True)
        self.to_geo = Transformer.from_crs(EPSG_SHEET, EPSG_GEO, always_xy=True)
        self.surface = None
        nz, nx = self.h.shape
        land_h = self.h[self.land]
        log(f"cape: 50 cm survey {nx} x {nz} over E {WINDOW[0]:.0f} to {WINDOW[2]:.0f}, N {WINDOW[1]:.0f} to {WINDOW[3]:.0f}; "
            f"land {land_h.min():.2f} to {land_h.max():.2f} m, {self.land.mean() * 100:.0f}% of the window "
            f"({__import__('time').time() - t0:.1f} s)")

    def _rowcol(self, frame, xs, zs):
        X, Z = np.meshgrid(np.asarray(xs, np.float64), np.asarray(zs, np.float64))
        lon, lat = frame.to_lonlat(X, Z)
        E, N = self.to_utm.transform(lon, lat)
        col = ((E - self.tr.c) / CELL - 0.5).astype(np.float32)
        row = ((self.tr.f - N) / CELL - 0.5).astype(np.float32)
        return col, row

    def inside(self, col, row):
        """1 deep inside the window, 0 outside, feathered over FEATHER metres."""
        nz, nx = self.h.shape
        d = np.minimum.reduce([col, row, nx - 1 - col, nz - 1 - row]) * CELL
        t = np.clip((d - 8.0) / FEATHER, 0, 1)
        return t * t * (3 - 2 * t)

    def sample(self, frame, xs, zs):
        """(height, land) on the grid xs x zs of slab metres. Sea cells read whatever lies under the water."""
        from pipeline.island_sand_to_sea import bspline_eval
        col, row = self._rowcol(frame, xs, zs)
        k = self.inside(col, row)
        h = bspline_eval(self.coef, np.clip(col, 0, self.h.shape[1] - 1), np.clip(row, 0, self.h.shape[0] - 1))
        ind = cv2.remap(self.land.astype(np.float32), col, row, cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=0)
        land = ind > 0.5
        if self.fallback is not None and (k < 1).any():
            h5, land5 = self.fallback.sample(frame, xs, zs)
            h = (h5 + k * (h - h5)).astype(np.float32)
            land = np.where(k > 0.5, land, land5)
        return h.astype(np.float32), land

    def canopy(self, frame, xs, zs):
        """Metres of canopy over the bare earth (MDS - MDT), on land inside the window; 0 elsewhere."""
        if self.surface is None:
            s, _ = mosaic(MDS)
            chm = np.where(self.land, np.clip(s - self.h, 0, 40), 0).astype(np.float32)
            self.surface = chm
        col, row = self._rowcol(frame, xs, zs)
        c = cv2.remap(self.surface, col, row, cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=0)
        return (c * (self.inside(col, row) > 0.99)).astype(np.float32)

    def surface_at(self, E, N, radius=0.0):
        """The surface model's highest reading within `radius` metres of a UTM point (or at it)."""
        s, tr = mosaic(MDS, (E - radius - 2, N - radius - 2, E + radius + 2, N + radius + 2))
        return float(s.max()) if radius > 0 else float(s[s.shape[0] // 2, s.shape[1] // 2])

    def ground_at(self, E, N):
        col, row = (E - self.tr.c) / CELL - 0.5, (self.tr.f - N) / CELL - 0.5
        return float(cv2.remap(self.h, np.float32([[col]]), np.float32([[row]]), cv2.INTER_LINEAR)[0, 0])


# --- measured relief for drawn hills ------------------------------------------------------------

# A mountainside of the Formentor peninsula 2.4 km south-west of the cape (ridges and ravines falling south-east to
# Cala Figuera), all land within 450 m of this point: the source of the drawn hills' relief on layout t.
RELIEF_SOURCE = (515700.0, 4422150.0)
RELIEF_SIGMA = 40.0                  # metres: the relief is the survey less its Gaussian blur at this sigma
RELIEF_TURN = -90.0                  # degrees added to a target bearing to find the source's (its south-east falls west)


def relief_transplant(frame, xs, zs, anchor, source=RELIEF_SOURCE, sigma=RELIEF_SIGMA, turn=RELIEF_TURN):
    """The survey's own relief finer than `sigma` (metres: ground less its blur) and its canopy height, read from a
    real mountainside about `source` (UTM 31N) and laid on the slab grid xs x zs about `anchor` (slab metres),
    turned by `turn` degrees so that the source's fall line runs the way the drawn hills fall. The hills' form stays
    drawn; this gives them the survey's rock, ravines and scrub at 50 cm instead of a smooth surface."""
    reach = 0.75 * math.hypot(xs[-1] - xs[0], zs[-1] - zs[0]) + 4 * sigma
    win = (source[0] - reach, source[1] - reach, source[0] + reach, source[1] + reach)
    h, tr = mosaic(MDT, win)
    s, _ = mosaic(MDS, win)
    land = classify_land(h)
    low = cv2.GaussianBlur(h, (0, 0), sigma / CELL)
    res = (h - low).astype(np.float32)
    chm = np.where(land, np.clip(s - h, 0, 40), 0).astype(np.float32)
    X, Z = np.meshgrid(np.asarray(xs, np.float64) - anchor[0], np.asarray(zs, np.float64) - anchor[1])
    e = X * frame.xe + Z * frame.ze
    n = X * frame.xn + Z * frame.zn
    a = math.radians(turn)
    # a vector at bearing b in the slab is read at bearing b + turn in the source
    es = e * math.cos(a) + n * math.sin(a)
    ns = -e * math.sin(a) + n * math.cos(a)
    col = ((source[0] + es - tr.c) / CELL - 0.5).astype(np.float32)
    row = ((tr.f - (source[1] + ns)) / CELL - 0.5).astype(np.float32)
    r = cv2.remap(res, col, row, cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT)
    c = cv2.remap(chm, col, row, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
    dry = cv2.remap(land.astype(np.float32), col, row, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
    return r * np.clip(dry, 0, 1), c * (dry > 0.5), {"source": list(source), "sigma": sigma, "turn": turn,
                                                       "landShare": round(float((dry > 0.5).mean()), 3),
                                                       "rms": round(float(np.sqrt(np.mean(r * r))), 2)}


# --- OpenStreetMap on the survey --------------------------------------------------------------


def osm_shift(cape, osm, search=6.0, step=0.5, log=print):
    """Metres (east, north) that move OpenStreetMap's roads onto the survey's road bench: the shift at which the
    survey's ground is flattest along the centrelines (median slope), searched over +-`search` m."""
    pts = []
    for e in osm["elements"]:
        if e["type"] != "way" or e.get("tags", {}).get("highway") not in ("tertiary", "unclassified", "secondary", "service"):
            continue
        p = np.array([cape.to_utm.transform(q["lon"], q["lat"]) for q in e.get("geometry", [])])
        if len(p) < 2:
            continue
        seg = np.hypot(*np.diff(p, axis=0).T)
        s = np.concatenate([[0], np.cumsum(seg)])
        si = np.arange(0, s[-1], 1.0)
        pts.append(np.stack([np.interp(si, s, p[:, 0]), np.interp(si, s, p[:, 1])], 1))
    if not pts:
        return (0.0, 0.0), None
    P = np.concatenate(pts)
    w, s_, e_, n_ = WINDOW
    P = P[(P[:, 0] > w + 20) & (P[:, 0] < e_ - 20) & (P[:, 1] > s_ + 20) & (P[:, 1] < n_ - 20)]
    g = cv2.GaussianBlur(cape.h, (0, 0), 3.0)
    gy, gx = np.gradient(g, CELL)
    slope = np.hypot(gx, gy)
    best, zero = None, None
    for dn in np.arange(-search, search + step / 2, step):
        for de in np.arange(-search, search + step / 2, step):
            c = ((P[:, 0] + de - cape.tr.c) / CELL - 0.5).astype(np.float32)
            r = ((cape.tr.f - (P[:, 1] + dn)) / CELL - 0.5).astype(np.float32)
            v = float(np.median(cv2.remap(slope, c[None], r[None], cv2.INTER_LINEAR)[0]))
            if best is None or v < best[0]:
                best = (v, float(de), float(dn))
            if de == 0 and dn == 0:
                zero = v
    log(f"cape: OpenStreetMap's roads lie flattest on the survey moved {best[1]:+.1f} m east, {best[2]:+.1f} m north "
        f"(median slope along them {zero:.3f} unmoved, {best[0]:.3f} moved; {len(P)} samples)")
    return (best[1], best[2]), {"samples": int(len(P)), "medianSlopeUnmoved": round(zero, 4), "medianSlopeMoved": round(best[0], 4)}


# --- the seabed -------------------------------------------------------------------------------


def isobath_profile(d):
    """Depth (positive, metres) at a distance d from the coast through the isobaths' median distances, carried on
    past the last at its last slope."""
    xs, ys = np.array([p[0] for p in ISOBATHS]), np.array([p[1] for p in ISOBATHS])
    out = np.interp(d, xs, ys)
    k = d > xs[-1]
    out = np.where(k, ys[-1] + (d - xs[-1]) * (ys[-1] - ys[-2]) / (xs[-1] - xs[-2]), out)
    return out


def cape_bed(d, cliff):
    """The bed off the cape, metres below the sea (positive): the isobaths' profile, and at the cliff foot a fall
    to 2 m (a low rocky shore) to 9 m (under a cliff 120 m or more) within the first 15 m or so, held until the
    profile passes it. `d` is the distance from the coast, `cliff` the height of the land at the coast near it."""
    k = np.clip((cliff - 8.0) / 112.0, 0, 1)
    k = k * k * (3 - 2 * k)
    foot = (2.0 + 7.0 * k) * (1 - np.exp(-d / 6.0))
    prof = isobath_profile(d)
    # a soft maximum over about 2 m, so the shelf at the foot runs into the slope without a crease
    a, b, s = foot, prof, 2.0
    return (0.5 * (a + b + np.sqrt((a - b) ** 2 + s * s)) - 0.5 * s).astype(np.float32)


def emodnet_at(frame, xs, zs):
    """EMODnet's mean depth (metres, negative under the sea) on a slab grid, bilinear on its own cells; for report only."""
    import rasterio
    with rasterio.open(CACHE / EMODNET["file"]) as d:
        a = d.read(1).astype(np.float32)
        tr = d.transform
    X, Z = np.meshgrid(np.asarray(xs, np.float64), np.asarray(zs, np.float64))
    lon, lat = frame.to_lonlat(X, Z)
    col = ((lon - tr.c) / tr.a - 0.5).astype(np.float32)
    row = ((lat - tr.f) / tr.e - 0.5).astype(np.float32)
    return cv2.remap(a, col, row, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)


# --- the lighthouse's numbers from the survey --------------------------------------------------


def lighthouse_facts(cape, lat, lon, log=print):
    """What the survey says round the lighthouse's OpenStreetMap node: the tower's top and where it stands (the
    surface model's peak within 20 m), the bare earth under the house (the model's ground there is interpolated
    under the building: the house's floor), and the house's roof (the surface model's median over the 19.7 m
    square round the tower, the tower left out)."""
    E, N = cape.to_utm.transform(lon, lat)
    s, tr = mosaic(MDS, (E - 30, N - 30, E + 30, N + 30))
    g, _ = mosaic(MDT, (E - 30, N - 30, E + 30, N + 30))
    nz, nx = s.shape
    jj, ii = np.mgrid[0:nz, 0:nx]
    cE, cN = tr.c + (ii + 0.5) * CELL, tr.f - (jj + 0.5) * CELL
    near = np.hypot(cE - E, cN - N) < 20
    top = float(s[near].max())
    crown = near & (s > top - 2.0)
    tE, tN = float(cE[crown].mean()), float(cN[crown].mean())
    house = (np.abs(cE - tE) < 8.5) & (np.abs(cN - tN) < 8.5) & (np.hypot(cE - tE, cN - tN) > 3.5)
    floor = float(np.median(g[np.hypot(cE - tE, cN - tN) < 8]))
    roof = float(np.median(s[house]))
    tlon, tlat = cape.to_geo.transform(tE, tN)
    out = {
        "towerTopY": round(top, 2), "towerUtm3043": [round(tE, 2), round(tN, 2)], "towerLatLon": [round(tlat, 7), round(tlon, 7)],
        "towerFromOsmNodeM": [round(tE - E, 2), round(tN - N, 2)],
        "houseFloorY": round(floor, 2), "houseRoofY": round(roof, 2),
        "note": "From the 50 cm survey (MDS50CM, MDT50CM). The charted focal plane (210 m) is about 12 m over the "
                "surveyed top of the tower; the survey is the island's height. The floor is the bare-earth model "
                "under the house (interpolated there)."
    }
    log(f"cape: tower top {top:.2f} m at {out['towerFromOsmNodeM']} m (E, N) from OSM's node; house floor {floor:.2f} m, roof {roof:.2f} m")
    return out


# --- the lighthouse's terraces on the engine's 2 m ground ---------------------------------------------------

PLAN = paths.REPO_ROOT / "site" / "src" / "islands" / "sand-to-sea" / "lighthouse-plan.json"


def _seg_dist(px, pz, x0, z0, x1, z1):
    dx, dz = x1 - x0, z1 - z0
    L2 = dx * dx + dz * dz
    t = np.clip(((px - x0) * dx + (pz - z0) * dz) / max(L2, 1e-9), 0, 1)
    return np.hypot(px - (x0 + t * dx), pz - (z0 + t * dz))


def _inside(poly, px, pz):
    c = np.zeros(px.shape, bool)
    n = len(poly)
    for i in range(n):
        x0, z0 = poly[i]
        x1, z1 = poly[(i + 1) % n]
        cross = ((z0 > pz) != (z1 > pz)) & (px < (x1 - x0) * (pz - z0) / ((z1 - z0) if z1 != z0 else 1e-9) + x0)
        c ^= cross
    return c


def seat_complex(h2, cell, node_x, node_z, plan=None, near=2.6, log=print):
    """Seat the lighthouse's terraces (lighthouse-plan.json, its builder's) on the engine's 2 m ground, in place.

    A 2 m mesh draws a terrace wall's foot as a ramp: averaged, the ground banks up the wall's outer face; left as
    it is, a triangle across the wall's line floats over the ground and leaves a gap under the wall. So, on the
    vertices round the complex (h2[j, i] is slab x = i * cell, z = j * cell; the plan's x runs along slab x, its z
    against slab z, from OpenStreetMap's node):
      - inside a terrace: under its deck (its level less 0.15 m; the deck is the lighthouse's mesh), and within
        `near` metres of one of its walls, down to the wall's bottom (the deck hides it);
      - outside, within `near` metres of a wall: never over the wall's foot (or its bottom, where the wall stops
        short of the ground: a wall is built at most 4.5 m deep, the rock the face below), and on the nearest ring
        lifted toward it by up to 4 m, so the ground meets the wall without building a shelf over a cliff.
    Returns what it did, for meta.json."""
    import json as _json
    plan = plan or _json.loads(PLAN.read_text(encoding="utf-8"))
    terr = plan["terraces"]
    nz, nx = h2.shape
    i0, i1 = max(0, int((node_x - 80) / cell)), min(nx, int((node_x + 80) / cell) + 1)
    j0, j1 = max(0, int((node_z - 80) / cell)), min(nz, int((node_z + 80) / cell) + 1)
    if i1 <= i0 or j1 <= j0:
        return None
    jj, ii = np.mgrid[j0:j1, i0:i1]
    px = ii * cell - node_x                    # the plan's frame
    pz = -(jj * cell - node_z)
    sub = h2[j0:j1, i0:i1].copy()
    before = sub.copy()
    top = np.full(sub.shape, -1e9)
    for t in terr:
        inn = _inside(t["poly"], px, pz)
        top = np.where(inn, np.maximum(top, t["level"]), top)
    # the walls: outside first, then inside (a lower terrace's deck caps whatever an upper wall's foot asked for)
    cap = np.full(sub.shape, np.inf)
    lift = np.full(sub.shape, -np.inf)
    for t in terr:
        poly, level = t["poly"], t["level"]
        inn = _inside(poly, px, pz)
        n = len(poly)
        for k, e in enumerate(t["edges"]):
            x0, z0 = poly[k]
            x1, z1 = poly[(k + 1) % n]
            if math.hypot(x1 - x0, z1 - z0) < 0.05:
                continue
            d = _seg_dist(px, pz, x0, z0, x1, z1)
            wall = e["drop"] > 0.5
            bottom = level - (min(e["drop"] + 0.5, 4.5) if wall else 0.8)
            out = (~inn) & (d < near) & (top < -1e8)
            target = max(e["foot"], bottom)
            # never banked over the target; lifted to it by at most 4 m, and only on the nearest ring (over a cliff
            # the rock below is the face, as the lighthouse's builder left it)
            cap = np.where(out, np.minimum(cap, target), cap)
            lift = np.where(out & (d < 1.6), np.maximum(lift, np.minimum(target, before + 4.0)), lift)
            sub = np.where(inn & (d < near), np.minimum(sub, bottom), sub)
    sub = np.where(np.isfinite(cap), np.minimum(np.maximum(sub, lift), cap), sub)
    sub = np.where(top > -1e8, np.minimum(sub, top - 0.15), sub)
    h2[j0:j1, i0:i1] = sub
    moved = np.abs(sub - before) > 0.01
    info = {"vertices": int(moved.sum()), "raisedMax": round(float(np.max(sub - before)), 2), "loweredMax": round(float(np.max(before - sub)), 2),
            "plan": "site/src/islands/sand-to-sea/lighthouse-plan.json (terraces, edges[].foot)"}
    log(f"cape: the lighthouse's terraces seated on the 2 m ground: {info['vertices']} vertices, lowered up to {info['loweredMax']} m, raised up to {info['raisedMax']} m")
    return info


def main(argv=None):
    ap = argparse.ArgumentParser(prog="python -m pipeline.island_sand_to_sea_cape", description=__doc__.split("\n\n")[0])
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("facts")
    args = ap.parse_args(argv)
    if not available():
        print(f"island_sand_to_sea_cape: the 50 cm sheets are not in {CACHE}", file=sys.stderr)
        return 1
    cape = Cape50()
    osm = json.loads((CACHE / "formentor-osm.json").read_text(encoding="utf-8"))
    osm_shift(cape, osm)
    lighthouse_facts(cape, 39.9613679, 3.212287)
    return 0


if __name__ == "__main__":
    sys.exit(main())
