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


# The survey's combs (traced October 9, scratchpad stripes/ and stripefix/): on its own north-up grid MDT50CM carries
# one-sample stair steps on sloping ground, strongest along its rows (one column against the next) and weaker along
# its columns, growing with the slope (the coherent alternation from one sample to the next, median over the window's
# land: 1 cm on flat ground, 4 cm at 25 to 35 degrees, 24 cm on faces over 65 degrees, against 1, 3 and 18 cm across
# the other axis). Read on the slab's grid, turned 45 degrees, they are the diagonal striping on every slope, the
# teeth on the road's walls and the shading's combs. They live at 0.3 to 0.5 cycles a sample; the ledges and gullies
# that make the limestone are at 0.03 to 0.15.
DESTRIPE_SLOPE = (20.0, 35.0)        # degrees: untouched below the first, the whole filter from the second
_HALF_BAND = np.float32([-1, 0, 9, 16, 9, 0, -1]) / 32


def destripe(h, cell=CELL, slope=DESTRIPE_SLOPE):
    """The survey with its one-sample combs taken out, in its own frame: a half-band low-pass along each axis (zero
    at one cycle in two samples, 0.95 of the amplitude kept at 0.12, 0.28 at 0.3), held inside the range of each
    sample's 3 x 3 neighbours so a cliff's lip and foot do not ring, and blended in by the slope (a smoothstep from
    DESTRIPE_SLOPE[0] to [1] degrees, the slope read over about a metre). A planar slope passes unchanged and flat
    ground is not touched. `h` is a float32 array on the survey's grid (any window of mosaic(MDT)), `cell` its
    sample in metres; the same shape comes back."""
    h = np.asarray(h, np.float32)
    g = cv2.sepFilter2D(h, -1, _HALF_BAND, _HALF_BAND, borderType=cv2.BORDER_REFLECT)
    k = np.ones((3, 3), np.uint8)
    g = np.clip(g, cv2.erode(h, k, borderType=cv2.BORDER_REFLECT), cv2.dilate(h, k, borderType=cv2.BORDER_REFLECT))
    gy, gx = np.gradient(cv2.GaussianBlur(h, (0, 0), 0.75 / cell), cell)
    deg = np.degrees(np.arctan(np.hypot(gx, gy)))
    t = np.clip((deg - slope[0]) / (slope[1] - slope[0]), 0, 1)
    w = (t * t * (3 - 2 * t)).astype(np.float32)
    return (h + w * (g - h)).astype(np.float32)


class Cape50:
    """The 50 cm survey, sampled on any slab grid through its Frame, with the 5 m cape outside the window."""

    def __init__(self, fallback=None, log=print):
        from pipeline.island_sand_to_sea import bspline_coefficients
        from pyproj import Transformer
        t0 = __import__("time").time()
        self.raw, self.tr = mosaic(MDT)
        self.land = classify_land(self.raw)
        # the sea is read at 0 and the land as surveyed; the spline runs through the water's own returns near the
        # shore (they sit at about a metre, so no cliff foot is dragged down to a false zero)
        # the survey's own sea (its open water's returns, about 1.6 m in its heights): the island's heights are the
        # survey's less this, so its waterline is where the survey puts it (the 5 m model outside the window has its
        # sea at 0 and stands within a few decimetres of the survey so taken down)
        self.sea = survey_sea(self.raw, self.land, log=log)
        # the heights every reader takes (the 2 m ground, the 0.5 m window, the terraces' and the crowns' seats): the
        # survey with its combs out (land, sea and the canopy are read off the survey as flown)
        self.h = destripe(self.raw, CELL)
        self.coef = bspline_coefficients(self.h - self.sea)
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
        """(height above the survey's sea, land) on the grid xs x zs of slab metres. Sea cells read whatever lies under
        the water."""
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
            chm = np.where(self.land, np.clip(s - self.raw, 0, 40), 0).astype(np.float32)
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


def _lower_decks(terr):
    """For each terrace's edges, the lowest deck of a lower terrace just outside it (5 points along the edge, 0.35 m
    out), or None: a wall's foot, and the ground under the terrace beside it, go 0.3 m under that deck (lighthouse.ts's
    walls since E14 round four, night of November 6-7; the plan measured some drops to the survey's ground, which
    stands over the deck seated below)."""
    out = []
    for t in terr:
        poly, level = t["poly"], t["level"]
        n = len(poly)
        area = sum(poly[i][0] * poly[(i + 1) % n][1] - poly[(i + 1) % n][0] * poly[i][1] for i in range(n))
        sign = 1 if area < 0 else -1
        lows = []
        for k in range(n):
            x0, z0 = poly[k]
            x1, z1 = poly[(k + 1) % n]
            L = math.hypot(x1 - x0, z1 - z0)
            if L < 0.05:
                lows.append(None)
                continue
            ox, oz = -(z1 - z0) / L * sign, (x1 - x0) / L * sign
            lowest = None
            for f in (0.1, 0.3, 0.5, 0.7, 0.9):
                sx, sz = x0 + (x1 - x0) * f + ox * 0.35, z0 + (z1 - z0) * f + oz * 0.35
                top = None
                for u in terr:
                    if u["level"] < level - 0.05 and (top is None or u["level"] > top) and _inside(u["poly"], np.array([sx]), np.array([sz]))[0]:
                        top = u["level"]
                if top is not None:
                    lowest = top if lowest is None else min(lowest, top)
            lows.append(lowest)
        out.append(lows)
    return out


def seat_complex(h2, cell, node_x, node_z, plan=None, near=2.6, sea=0.0, log=print, under_lower=True):
    """Seat the lighthouse's terraces (lighthouse-plan.json, its builder's) on the engine's 2 m ground, in place.

    A 2 m mesh draws a terrace wall's foot as a ramp: averaged, the ground banks up the wall's outer face; left as
    it is, a triangle across the wall's line floats over the ground and leaves a gap under the wall. So, on the
    vertices round the complex (h2[j, i] is slab x = i * cell, z = j * cell; the plan's x runs along slab x, its z
    against slab z, from OpenStreetMap's node):
      - inside a terrace: under its deck (its level less 0.15 m; the deck is the lighthouse's mesh), and within
        `near` metres of one of its walls, down to the wall's bottom (the deck hides it), and at least 0.3 m under
        the deck of a lower terrace just outside that wall (`under_lower`; night of November 6-7: the garden wall's
        foot in the east walk was seated to its plan drop, 0.46 m over the car park's flags, and the 0.5 m window's
        triangles from it to the flags drew a jagged earth bank along the wall);
      - outside, within `near` metres of a wall: never over the wall's foot (or its bottom, where the wall stops
        short of the ground: a wall is built at most 4.5 m deep, the rock the face below), and on the nearest ring
        lifted toward it by up to 4 m, so the ground meets the wall without building a shelf over a cliff.
    The plan's heights are the survey's; `sea` (the survey's open water) is taken off them, as off the ground.
    Returns what it did, for meta.json."""
    import json as _json
    plan = plan or _json.loads(PLAN.read_text(encoding="utf-8"))
    terr = [{**t, "level": t["level"] - sea, "edges": [{**e, "foot": e["foot"] - sea} for e in t["edges"]]} for t in plan["terraces"]]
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
    lows = _lower_decks(terr) if under_lower else [[None] * len(t["poly"]) for t in terr]
    for t, tlows in zip(terr, lows):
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
            if tlows[k] is not None:
                bottom = min(bottom, tlows[k] - 0.3)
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
            "plan": "site/src/islands/sand-to-sea/lighthouse-plan.json (terraces, edges[].foot)", "planHeightsLess": sea}
    log(f"cape: the lighthouse's terraces seated on the 2 m ground: {info['vertices']} vertices, lowered up to {info['loweredMax']} m, raised up to {info['raisedMax']} m")
    return info


def reseat_window(folder, log=print):
    """The 0.5 m window already baked (cape-heights.bin in a layout's folder) with only the seat's `under_lower` rule
    laid on it, as the next full bake will (write_cape_heights seats it with seat_complex): no vertex inside a terrace
    within 2.6 m of a wall stands less than 0.3 m under the deck of a lower terrace just outside that wall. Lowers only;
    the rest of the file is as baked. Writes cape-heights.bin, the baked one kept as cape-heights-old.bin (def.ts's
    `?wallbank=old`). Returns the vertices moved."""
    import json as _json
    folder = Path(folder)
    doc = _json.loads((folder / "cape-heights.json").read_text(encoding="utf-8"))
    meta, sr = doc["meta"], doc["slabRect"]
    lay = _json.loads((folder / "meta.json").read_text(encoding="utf-8"))
    if lay.get("engine", {}).get("vectorFromSlab") != "(vx, vy, -vz)":
        raise SystemExit(f"{folder}: not laid as layout a (the window's rows would need turning)")
    node_x, node_z = lay["lighthouse"]["x"], lay["lighthouse"]["z"]
    sea = (lay.get("surveySea") or {}).get("m", 0.0)
    src = folder / "cape-heights-old.bin"
    if not src.is_file():
        src = folder / "cape-heights.bin"
    raw = np.frombuffer(src.read_bytes(), "<u2").reshape(meta["height"], meta["width"])
    lo, hi = meta["min_m"], meta["max_m"]
    e = lo + raw.astype(np.float64) / 65535 * (hi - lo)
    sub = e[::-1, :]                                   # the slab's rows: z = z0 + j * cell
    cell = sr["cell"]
    jj, ii = np.mgrid[0:sub.shape[0], 0:sub.shape[1]]
    px = sr["x0"] + ii * cell - node_x
    pz = -(sr["z0"] + jj * cell - node_z)
    plan = _json.loads(PLAN.read_text(encoding="utf-8"))
    terr = [{**t, "level": t["level"] - sea} for t in plan["terraces"]]
    box = (np.abs(px) < 80) & (np.abs(pz) < 80)
    out = sub.copy()
    for t, tlows in zip(terr, _lower_decks(terr)):
        poly = t["poly"]
        inn = _inside(poly, px, pz) & box
        n = len(poly)
        for k, low in enumerate(tlows):
            if low is None:
                continue
            x0, z0 = poly[k]
            x1, z1 = poly[(k + 1) % n]
            d = _seg_dist(px, pz, x0, z0, x1, z1)
            out = np.where(inn & (d < 2.6), np.minimum(out, low - 0.3), out)
    moved = int((out < sub - 0.005).sum())
    q = np.round((out[::-1, :] - lo) / (hi - lo) * 65535).clip(0, 65535).astype("<u2")
    if src.name == "cape-heights.bin":
        (folder / "cape-heights-old.bin").write_bytes(src.read_bytes())
    (folder / "cape-heights.bin").write_bytes(np.ascontiguousarray(q).tobytes())
    log(f"{folder.name}: the window reseated under the lower decks: {moved} vertices lowered, by up to {float(np.max(sub - out)):.2f} m")
    return moved


# --- the survey's own sea -----------------------------------------------------------------------------------


def survey_sea(h=None, land=None, log=print):
    """The survey's open-water height: the median of the water's own returns more than 40 m from land (metres in the
    survey's heights). The bare-earth model carries them at 0.9 to 2.1 m; their median, about 1.6 m, is where the
    survey puts the sea, so the island's waterline is drawn there (the slab's datum)."""
    if h is None:
        h, _ = mosaic(MDT)
        land = classify_land(h)
    d = cv2.distanceTransform((~land).astype(np.uint8), cv2.DIST_L2, 5) * CELL
    m = (~land) & (d > 40.0) & (h > 0.05)
    sea = float(np.median(h[m]))
    log(f"cape: the survey's open water stands at {sea:.2f} m (median of {int(m.sum())} returns over 40 m from land; "
        f"p10 {np.percentile(h[m], 10):.2f}, p90 {np.percentile(h[m], 90):.2f})")
    return round(sea, 2)


# --- the cape's ground from the orthophoto -------------------------------------------------------------------

ORTHO_DIR = CACHE / "ortho"
ORTHO = {
    "dataset": "PNOA 2024 orthophoto of the Balearic Islands, 25 cm (IGN/CNIG and the Govern de les Illes Balears), "
               "IDEIB ImageServer imatges/PNOA_2024_BAL_22_25cm",
    "flown": "30 May to 3 June 2024, near midday",
    "grid": "0.25 m, RGB 8-bit, EPSG:25831 (ETRS89 / UTM 31N)",
    "licence": "Creative Commons Attribution 4.0 International",
    "licence_url": "https://creativecommons.org/licenses/by/4.0/",
    "notice": "Orto 2024 - www.scne.es",
    "url": "https://ideib.caib.es/geoserveis/rest/services/imatges/PNOA_2024_BAL_22_25cm/ImageServer/exportImage"
           "?bbox=<xmin,ymin,xmax,ymax>&bboxSR=25831&imageSR=25831&size=1000,1000&format=tiff&pixelType=U8"
           "&interpolation=RSP_NearestNeighbor&f=image (250 m tiles, ortho/fetch.sh)",
}
# The tiles' union (UTM 31N): every layout's cape, from 60 m behind the cut to the slab's end, and the sea round it.
ORTHO_BOX = (517400.0, 4422500.0, 519000.0, 4424000.0)   # west, south, east, north
FLIGHT_DAY = "2024-06-01"


def srgb_to_linear(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4).astype(np.float32)


def linear_to_srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055).astype(np.float32)


def ortho_mosaic(box=ORTHO_BOX, log=print):
    """The 25 cm tiles merged over the box and averaged to the survey's 0.5 m cells in linear light:
    (rgb float32 [row, col, 3] 0..1 linear, north row first; the grid is the survey's own over the box)."""
    import rasterio
    from rasterio.merge import merge
    files = sorted(ORTHO_DIR.glob("pnoa2024-25cm-*.tif"))
    if not files:
        raise SystemExit(f"island_sand_to_sea_cape: no orthophoto tiles in {ORTHO_DIR} (ortho/fetch.sh)")
    ds = [rasterio.open(p) for p in files]
    try:
        arr, tr = merge(ds, bounds=box, res=0.25, nodata=0)
    finally:
        for d in ds:
            d.close()
    rgb = srgb_to_linear(np.moveaxis(arr[:3].astype(np.float32) / 255.0, 0, -1))
    nz, nx = rgb.shape[0] // 2, rgb.shape[1] // 2
    rgb = rgb[:nz * 2, :nx * 2].reshape(nz, 2, nx, 2, 3).mean(axis=(1, 3))
    hole = (arr[:3].sum(0) == 0)[:nz * 2, :nx * 2].reshape(nz, 2, nx, 2).any(axis=(1, 3))
    log(f"cape ground: orthophoto {len(files)} tiles, {nx} x {nz} cells of 0.5 m, {hole.mean() * 100:.1f}% empty")
    return rgb.astype(np.float32), hole


def surface_normals(z, sigma_cells):
    """Unit normals (east, north, up) of a raster of heights (north row first, 0.5 m cells), smoothed by sigma."""
    g = cv2.GaussianBlur(z.astype(np.float32), (0, 0), sigma_cells) if sigma_cells > 0 else z.astype(np.float32)
    dz_drow, dz_dcol = np.gradient(g, CELL)
    ne, nn = -dz_dcol, dz_drow                      # rows run south: d/dnorth = -d/drow
    n = np.stack([ne, nn, np.ones_like(g)], -1)
    return (n / np.linalg.norm(n, axis=-1, keepdims=True)).astype(np.float32)


def sun_vector(az, el):
    a, e = math.radians(az), math.radians(el)
    return np.array([math.sin(a) * math.cos(e), math.cos(a) * math.cos(e), math.sin(e)], np.float32)


def cast_light(dsm, az, el, reach=90.0, soft=0.6):
    """1 where the surface sees the sun, 0 in a neighbour's shadow (a march toward the sun over the surface model),
    softened over `soft` metres of clearance."""
    a, t = math.radians(az), math.tan(math.radians(el))
    nz, nx = dsm.shape
    jj, ii = np.mgrid[0:nz, 0:nx].astype(np.float32)
    worst = np.full(dsm.shape, -1e9, np.float32)
    d = CELL
    while d <= reach:
        c = ii + math.sin(a) * d / CELL
        r = jj - math.cos(a) * d / CELL
        other = cv2.remap(dsm, c, r, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
        worst = np.maximum(worst, other - dsm - d * t)
        d += CELL if d < 12 else (1.0 if d < 40 else 2.0)
    return np.clip(1 - (worst + 0.15) / soft, 0, 1).astype(np.float32)


def fit_flight_sun(Y, surf, land, chm, slope, hole, log=print):
    """The flight's sun from the picture itself: along the sun's path over the cape on the flight's day, the minute
    whose cast shadows (the surface model marched toward the sun) fall where the picture's bare ground is darkest
    against its lit neighbours. (A fit to the shading of bare ground alone agrees within the hour but is weak: the
    stone's own albedo varies more than its shading.) Judged on a block of the cape inland of the cliffs."""
    from datetime import datetime, timedelta, timezone
    from .island_sand_to_sea import solar_position
    blk = (slice(900, 2300), slice(500, 1900))
    Yb, sb, lb, cb, slb, hb = Y[blk], surf[blk], land[blk], chm[blk], slope[blk], hole[blk]
    bare = lb & (cb < 0.08) & ~hb & (slb < 30)
    day = datetime.fromisoformat(FLIGHT_DAY + "T00:00:00+00:00")

    def contrast(minute):
        az, el = solar_position(day + timedelta(minutes=minute), 39.9614, 3.2123)
        lit = cast_light(sb, az, el, reach=25.0)
        sh = bare & (lit < 0.2)
        li = bare & (lit > 0.95)
        ws, wl = cv2.GaussianBlur(sh.astype(np.float32), (0, 0), 6), cv2.GaussianBlur(li.astype(np.float32), (0, 0), 6)
        ms = cv2.GaussianBlur(Yb * sh, (0, 0), 6) / np.maximum(ws, 1e-6)
        ml = cv2.GaussianBlur(Yb * li, (0, 0), 6) / np.maximum(wl, 1e-6)
        both = (ws > 0.1) & (wl > 0.1)
        return (float(np.median(ms[both] / ml[both])) if both.sum() > 100 else 9.0), az, el

    coarse = {m: contrast(m) for m in range(7 * 60, 13 * 60 + 1, 20)}
    m0 = min(coarse, key=lambda m: coarse[m][0])
    fine = {m: contrast(m) for m in range(m0 - 15, m0 + 16, 5)}
    best = min(fine, key=lambda m: fine[m][0])
    r, az, el = fine[best]
    when = f"{best // 60:02d}:{best % 60:02d} UTC"
    log(f"cape ground: the flight's sun from its cast shadows: {when} on {FLIGHT_DAY}, azimuth {az:.1f}, elevation {el:.1f} "
        f"(shaded bare ground at {r:.2f} of its lit neighbours there; {coarse[7 * 60][0]:.2f} at 07:00, {coarse[13 * 60][0]:.2f} at 13:00)")
    return az, el, r, when


def ground_rasters(log=print):
    """Everything about the cape's ground on the survey's 0.5 m grid over ORTHO_BOX, in UTM: the orthophoto with the
    flight's shading taken out (albedo, linear), the cover (vegetation, walls), the canopy's height."""
    t0 = __import__("time").time()
    rgb, hole = ortho_mosaic(log=log)
    h, tr = mosaic(MDT, ORTHO_BOX)
    s, _ = mosaic(MDS, ORTHO_BOX)
    nz, nx = min(h.shape[0], rgb.shape[0]), min(h.shape[1], rgb.shape[1])
    h, s, rgb, hole = h[:nz, :nx], s[:nz, :nx], rgb[:nz, :nx], hole[:nz, :nx]
    land = classify_land(h)
    chm = np.where(land, np.clip(s - h, 0, 40), 0).astype(np.float32)
    # the bare earth's slope and how sharply it breaks: the surface model's lip on a cliff edge reads as canopy
    gy, gx = np.gradient(cv2.GaussianBlur(h, (0, 0), 2.0), CELL)
    slope = np.degrees(np.arctan(np.hypot(gx, gy))).astype(np.float32)
    Y = (0.2126 * rgb[..., 0] + 0.7152 * rgb[..., 1] + 0.0722 * rgb[..., 2]).astype(np.float32)
    # the surface the camera saw: the surface model, lightly smoothed (its single returns are noisy)
    surf = np.where(land, s, h).astype(np.float32)
    nrm = surface_normals(surf, 1.0)
    az, el, ratio, when = fit_flight_sun(Y, surf, land, chm, slope, hole, log=log)
    sun = sun_vector(az, el)
    cosv = np.clip(nrm @ sun, 0, 1)
    lit = cast_light(surf, az, el)
    # the sky's share of the light, per channel: ground in a neighbour's shadow against lit bare ground of the same
    # tilt round it (the lower third of the ratios: a shadow's soft edge and the few decimetres between the picture and
    # the survey lift the rest)
    c_flat = math.sin(math.radians(el))
    sh = land & (lit < 0.1) & (chm < 0.3) & (slope < 30) & ~hole
    li = land & (lit > 0.95) & (chm < 0.1) & (slope < 30) & (np.abs(cosv - c_flat) < 0.12) & ~hole
    sig = 3.0 / CELL
    wl = cv2.GaussianBlur(li.astype(np.float32), (0, 0), sig)
    both = sh & (wl > 0.1)
    amb = []
    for k in range(3):
        ml = cv2.GaussianBlur(rgb[..., k] * li, (0, 0), sig) / np.maximum(wl, 1e-6)
        r = float(np.percentile((rgb[..., k] / np.maximum(ml, 1e-4))[both], 33)) if both.sum() > 200 else 0.3
        amb.append(r * c_flat / (1 - r + r * c_flat))
    amb = np.array(amb, np.float32)
    log(f"cape ground: the sky's share of the light (r, g, b) {amb.round(3).tolist()} from {int(both.sum())} cells by a shadow's edge")
    # shading relative to level ground in full sun: albedo is the picture divided by it
    shade = (amb + (1 - amb) * (cosv * lit)[..., None]) / (amb + (1 - amb) * c_flat)
    # (a face the smoothed surface model turns from the sun often caught some of it: the division is held to twice,
    # and a neighbour's cast shadow, where the march is sure, is filled below instead)
    alb = rgb / np.maximum(shade, np.where(lit[..., None] < 0.5, 0.05, 0.5))
    # in a neighbour's shadow the picture is the sky's light only, noisy and blue: take the neighbours' albedo there
    w = (lit > 0.9).astype(np.float32) * (~hole)
    fill = np.stack([cv2.GaussianBlur(alb[..., k] * w, (0, 0), 1.2 / CELL) for k in range(3)], -1) / \
        np.maximum(cv2.GaussianBlur(w, (0, 0), 1.2 / CELL), 1e-4)[..., None]
    deep = np.clip((0.9 - lit) / 0.6, 0, 1)[..., None] * 0.65
    alb = alb * (1 - deep) + fill * deep
    log(f"cape ground: shading taken out ({__import__('time').time() - t0:.1f} s); {float((lit < 0.5)[land].mean()) * 100:.1f}% of the land "
        f"was in a neighbour's shadow")
    return {"tr": tr, "h": h, "s": s, "land": land, "chm": chm, "slope": slope, "rgb": rgb, "alb": alb.astype(np.float32),
            "lit": lit, "cos": cosv, "hole": hole, "sun": {"azimuth": round(az, 1), "elevation": round(el, 1), "time": when, "day": FLIGHT_DAY,
                                                           "shadeToLit": round(ratio, 3)},
            "ambient": amb.round(4).tolist()}


def classify_cover(G, log=print):
    """What stands on the ground, on the UTM grid: the maquis (cover 0..1: standing over the bare earth and dark,
    green-grey in the picture, or dark enough to be scrub lower than the survey parts from the ground), the stone that
    stands (rubble walls, the terraces' faces: standing, and stone-coloured), and the canopy's height for relief."""
    alb, chm, land, slope = G["alb"], G["chm"], G["land"], G["slope"]
    Y = 0.2126 * alb[..., 0] + 0.7152 * alb[..., 1] + 0.0722 * alb[..., 2]
    tot = alb.sum(-1) + 1e-4
    gr = alb[..., 1] / tot                      # green's share
    bl = alb[..., 2] / tot
    # the bare stone's own brightness round each cell: the median of the brighter half within 12 m, carried by a blur
    bright = land & (chm < 0.1)
    w = bright.astype(np.float32)
    ref = cv2.GaussianBlur(Y * w, (0, 0), 12 / CELL) / np.maximum(cv2.GaussianBlur(w, (0, 0), 12 / CELL), 1e-4)
    ref = np.where(cv2.GaussianBlur(w, (0, 0), 12 / CELL) > 0.02, ref, float(np.median(Y[bright])))
    # (round three, B7: 0 at 62% of the stone found maquis on 10 to 14% of the knoll round the lighthouse, where 29 to 42%
    # of the picture there is darker than 70 of 255 and his 013 shows the knoll under dense maquis; at 72% the clumps'
    # paler, sunlit crowns and the low scrub are taken too)
    dark = np.clip((0.72 - Y / np.maximum(ref, 1e-3)) / 0.3, 0, 1)               # 0 at 72% of the stone, 1 under 42%
    green = np.clip((gr - 0.335) / 0.03, 0, 1) * np.clip((0.34 - bl) / 0.04, 0, 1)
    stands = np.clip((chm - 0.12) / 0.3, 0, 1)         # (the surface model reads bare rock at 0.1 to 0.3 m in stripes)
    # the surface model's lip on a cliff's edge is not a plant: a steep bare earth, a tall reading, a stone colour
    lip = np.clip((slope - 42) / 12, 0, 1) * (1 - green)
    veg = np.clip(np.maximum(stands * np.maximum(dark, green * 0.8), dark * 0.85 * (Y < 0.58 * ref)), 0, 1) * (1 - lip) * land
    veg = cv2.GaussianBlur(veg.astype(np.float32), (0, 0), 0.6)
    stone = np.clip((chm - 0.4) / 0.4, 0, 1) * (1 - np.maximum(dark, green)) * (1 - lip) * (chm < 4.5) * land
    stone = cv2.morphologyEx(stone.astype(np.float32), cv2.MORPH_OPEN, np.ones((2, 2), np.uint8))
    relief = np.where(lip > 0.5, 0, np.clip(chm - 0.15, 0, 6.0)) * land * np.maximum(np.clip(veg * 1.5, 0, 1), stone)
    relief = cv2.GaussianBlur(relief.astype(np.float32), (0, 0), 0.7)
    log(f"cape ground: maquis on {float((veg > 0.5)[land].mean()) * 100:.1f}% of the land, standing stone on "
        f"{float((stone > 0.5)[land].mean()) * 100:.1f}%; bare stone's median albedo (relative) {float(np.median(Y[bright & (veg < 0.2)])):.3f}")
    return veg.astype(np.float32), stone.astype(np.float32), relief.astype(np.float32)


def find_trees(G, veg, log=print):
    """What stands tall enough to be modelled near the camera, in UTM metres: (E, N, height, crown radius, kind).
      - Trees (kind 1): crowns of the canopy over 3.5 m (local maxima of the canopy height smoothed over half a metre,
        none within 3 m of a taller one), on maquis and off the cliffs' lips; the radius is the mean distance, over
        eight bearings, to where the canopy falls under half its top. Aleppo pines on the cape.
      - Shrubs (kind 0): the maquis' clumps as the picture shows them. The survey's canopy misses most of the maquis
        (half its dark clumps read under 0.11 m over the bare earth: the bare-earth model keeps low scrub), so the clumps
        are found in the cover itself: each a local maximum of the distance into the maquis (circles packed into its
        patches, 0.6 m and over), its height the canopy's where the survey sees one, else 0.45 of its width (0.5 to
        2.2 m: mastic, wild olive, dwarf palm, rosemary in his frames)."""
    chm, land, slope = G["chm"], G["land"], G["slope"]
    tr = G["tr"]
    out = []
    c = cv2.GaussianBlur(np.where(veg > 0.3, np.clip(chm - 0.1, 0, 40), 0).astype(np.float32), (0, 0), 1.0)
    mx = cv2.dilate(c, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (13, 13)))
    for r, k in np.argwhere((c >= mx - 1e-4) & (c > 3.5) & land & (slope < 50) & (veg > 0.45)):
        top = float(c[r, k])
        rad = []
        for a in range(8):
            dr, dk = -math.cos(a * math.pi / 4), math.sin(a * math.pi / 4)
            d = 1
            while d < 16:
                rr, kk = int(round(r + dr * d)), int(round(k + dk * d))
                if not (0 <= rr < c.shape[0] and 0 <= kk < c.shape[1]) or c[rr, kk] < 0.5 * top:
                    break
                d += 1
            rad.append(d * CELL)
        out.append((tr.c + (k + 0.5) * CELL, tr.f - (r + 0.5) * CELL, top + 0.1, float(np.clip(np.mean(rad), 1.0, 7.0)), 1))
    n_trees = len(out)
    # the shrubs: circles packed into the maquis (away from the trees' crowns)
    m = ((veg > 0.5) & land & (slope < 55)).astype(np.uint8)
    for (E, N, top, rad, _) in out:
        cv2.circle(m, (int((E - tr.c) / CELL), int((tr.f - N) / CELL)), int(rad / CELL), 0, -1)
    D = cv2.distanceTransform(m, cv2.DIST_L2, 5) * CELL
    Ds = cv2.GaussianBlur(D, (0, 0), 0.7)
    peak = (Ds >= cv2.dilate(Ds, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))) - 1e-4) & (D >= 0.6)
    tall = cv2.dilate(chm.astype(np.float32), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5)))
    for r, k in np.argwhere(peak):
        rad = float(D[r, k]) * 1.15
        seen = float(tall[r, k]) - 0.1
        hgt = seen if seen > 0.5 else 0.45 * 2 * rad
        out.append((tr.c + (k + 0.5) * CELL, tr.f - (r + 0.5) * CELL, float(np.clip(hgt, 0.5, 3.4)), float(np.clip(rad, 0.5, 4.0)), 0))
    # nothing grows in the lighthouse's house or tower: the survey's tower and the house's dark roof and solar panels
    # read as crowns (a 13.7 m "pine" stood 3 m from the tower once the maquis' threshold was let out; round three, B7).
    # The tower's place is lighthouse_facts' (meta.json lighthouse.survey.towerUtm3043); the house is 19.7 m across.
    tE, tN = 518128.91, 4423494.63
    keep = [o for o in out if math.hypot(o[0] - tE, o[1] - tN) > 12.0]
    n_trees -= sum(1 for o in out[:n_trees] if math.hypot(o[0] - tE, o[1] - tN) <= 12.0)
    out = keep
    hs = np.array([o[2] for o in out[n_trees:]]) if len(out) > n_trees else np.zeros(1)
    log(f"cape ground: {n_trees} trees over 3.5 m and {len(out) - n_trees} shrubs (heights p50 {np.median(hs):.1f} m, p90 "
        f"{np.percentile(hs, 90):.1f} m)")
    return out


def cape_rect(lay):
    """The measured cape's rectangle on a layout's slab, slab metres (x0, x1, z0, z1): from 40 m behind where the
    measured ground begins (on a 2 m step) to the slab's end, the whole depth; 0.5 m samples on its edges. What
    bake_ground lays its sheets over (its lines below say the same) and what the bake's detail window is cut from
    (island_sand_to_sea.write_cape_heights)."""
    from .island_sand_to_sea import TRUE_BEHIND_VANTAGE
    xc = lay["vantage"][0] - lay.get("behind", TRUE_BEHIND_VANTAGE)
    return max(0.0, math.floor((xc - 40) / 2) * 2), float(lay["L"]), 0.0, float(lay["W"])


def bake_ground(layouts="all", out=None, preview=None, log=print):
    """Per layout, beside its heights: cape-albedo.webp (the orthophoto's colour with the flight's shading out, 0.5 m,
    over the measured cape), cape-cover.png (0.5 m: R maquis, G the canopy's height for relief, B standing stone),
    cape-tones.png (2 m: the bare stone's colour and the maquis' colour, each carried under the other), cape-trees.json
    (the crowns over 1.5 m) and cape.json (what each holds and where it lies on the slab)."""
    from PIL import Image
    from pyproj import Transformer
    from .island_sand_to_sea import DEFAULT_LAYOUTS, LAYOUTS, OUT, TRUE_BEHIND_VANTAGE, Frame
    from .terrain import _atomic_write_bytes, _json_bytes
    out = Path(out) if out else OUT
    lids = list(DEFAULT_LAYOUTS) if layouts == "all" else [layouts]
    G = ground_rasters(log=log)
    veg, stone, relief = classify_cover(G, log=log)
    trees = find_trees(G, veg, log=log)
    tr, land = G["tr"], G["land"]
    # the albedo's scale: the bare stone's median (relative) is set to the limestone's albedo under the island's light,
    # matched to his day frame (008: the lit cliffs at a median of 141 135 125 against the island's render of them)
    Y = 0.2126 * G["alb"][..., 0] + 0.7152 * G["alb"][..., 1] + 0.0722 * G["alb"][..., 2]
    bare_med = float(np.median(Y[land & (veg < 0.15) & (G["chm"] < 0.1)]))
    gain = GROUND_ALBEDO["stone"] / bare_med
    alb = G["alb"] * gain
    # under the sea (and in the tiles' holes) the land's colour carried out, so no blue bleeds in at the coast
    keep = (land & ~G["hole"]).astype(np.float32)
    carry = np.stack([cv2.GaussianBlur(alb[..., k] * keep, (0, 0), 6) for k in range(3)], -1) / \
        np.maximum(cv2.GaussianBlur(keep, (0, 0), 6), 1e-4)[..., None]
    alb = np.where(keep[..., None] > 0.5, alb, carry)
    # the two tones under the detail near the camera: bare stone and maquis, each carried under the other over 4 m
    tones = []
    for wgt in (np.clip(1 - veg * 1.6, 0, 1) * keep, np.clip(veg * 1.6 - 0.6, 0, 1) * keep):
        tw = cv2.GaussianBlur(wgt.astype(np.float32), (0, 0), 4 / CELL)
        tones.append(np.stack([cv2.GaussianBlur(alb[..., k] * wgt, (0, 0), 4 / CELL) for k in range(3)], -1) / np.maximum(tw, 1e-4)[..., None])
        far = np.stack([cv2.GaussianBlur(alb[..., k] * wgt, (0, 0), 30 / CELL) for k in range(3)], -1) / \
            np.maximum(cv2.GaussianBlur(wgt.astype(np.float32), (0, 0), 30 / CELL), 1e-4)[..., None]
        tones[-1] = np.where(tw[..., None] > 0.05, tones[-1], far)
    to_utm = Transformer.from_crs(EPSG_GEO, EPSG_SHEET, always_xy=True)
    report = {}
    for lid in lids:
        lay = LAYOUTS[lid]
        fr = Frame(lay)
        L, W = lay["L"], lay["W"]
        xc = fr.xv - lay.get("behind", TRUE_BEHIND_VANTAGE)
        x0 = max(0.0, math.floor((xc - 40) / 2) * 2)
        if lay.get("compose") == "cape":
            # (the cape alone, cut at x = 0: the sheets start 40 m past the cut, as t's start 40 m behind its own, so the
            # site's fade-in (cape-ground.ts capeInside, over its first 8 m) lies off the slab and the cut's lip is the cape's)
            x0 = math.floor((xc - 40) / 2) * 2
        xs, zs = np.arange(x0, L + 0.25, 0.5), np.arange(0, W + 0.25, 0.5)
        X, Z = np.meshgrid(xs, zs)
        lon, lat = fr.to_lonlat(X, Z)
        E, N = to_utm.transform(lon, lat)
        col = ((E - tr.c) / CELL - 0.5).astype(np.float32)
        row = ((tr.f - N) / CELL - 0.5).astype(np.float32)
        rm = lambda a, interp=cv2.INTER_LINEAR: cv2.remap(a.astype(np.float32), col, row, interp, borderMode=cv2.BORDER_REPLICATE)
        a_s = np.stack([rm(alb[..., k]) for k in range(3)], -1)
        v_s, s_s, r_s, l_s = rm(veg), rm(stone), rm(relief), rm(land.astype(np.float32))
        lay_dir = out / lid
        lay_dir.mkdir(parents=True, exist_ok=True)
        Image.fromarray(np.round(linear_to_srgb(a_s) * 255).astype(np.uint8), "RGB").save(lay_dir / "cape-albedo.webp", quality=88, method=6)
        cover = np.stack([np.clip(v_s, 0, 1), np.clip(r_s / 6.0, 0, 1), np.clip(s_s, 0, 1)], -1)
        Image.fromarray(np.round(cover * 255).astype(np.uint8), "RGB").save(lay_dir / "cape-cover.png", optimize=True)
        # the tones at 2 m, side by side: bare stone on the left, maquis on the right
        xs2, zs2 = np.arange(x0, L + 1, 2.0), np.arange(0, W + 1, 2.0)
        X2, Z2 = np.meshgrid(xs2, zs2)
        lon2, lat2 = fr.to_lonlat(X2, Z2)
        E2, N2 = to_utm.transform(lon2, lat2)
        c2 = ((E2 - tr.c) / CELL - 0.5).astype(np.float32)
        r2 = ((tr.f - N2) / CELL - 0.5).astype(np.float32)
        t2 = [np.stack([cv2.remap(t[..., k].astype(np.float32), c2, r2, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE) for k in range(3)], -1) for t in tones]
        Image.fromarray(np.round(linear_to_srgb(np.concatenate(t2, 1)) * 255).astype(np.uint8), "RGB").save(lay_dir / "cape-tones.png", optimize=True)
        # the crowns on this slab, in slab metres
        rows = []
        if trees:
            to_geo = Transformer.from_crs(EPSG_SHEET, EPSG_GEO, always_xy=True)
            te, tn = np.array([t[0] for t in trees]), np.array([t[1] for t in trees])
            tlon, tlat = to_geo.transform(te, tn)
            tx, tz = fr.to_slab(tlat, tlon)
            keep_t = (tx > xc + 2) & (tx < L - 1) & (tz > 1) & (tz < W - 1)
            from .island_sand_to_sea_tinfou import cut_inland
            inland = cut_inland(lay, tx, tz)
            if inland is not None:      # (a cut whose hill's front lobe went to sea: no crowns off its new coast)
                keep_t &= inland > 4.0
            # none on the road (the bake's graded road.json, written before this runs): a shrub stood through the asphalt
            from .island_sand_to_sea_road import off_road
            on_road = ~off_road(lay_dir / "road.json", tx, tz, np.array([t[3] for t in trees]))
            if on_road.any():
                log(f"{lid}: {int((keep_t & on_road).sum())} crowns on the road left out")
            keep_t &= ~on_road
            # each crown's own colour from above: the picture's albedo over its crown (sRGB 0..255)
            ce = ((te - tr.c) / CELL - 0.5).astype(int)
            cn = ((tr.f - tn) / CELL - 0.5).astype(int)
            soft = np.stack([cv2.GaussianBlur(alb[..., k], (0, 0), 1.5) for k in range(3)], -1)
            col = np.round(linear_to_srgb(soft[np.clip(cn, 0, soft.shape[0] - 1), np.clip(ce, 0, soft.shape[1] - 1)]) * 255).astype(int)
            rows = [[round(float(tx[i]), 2), round(float(tz[i]), 2), round(trees[i][2], 2), round(trees[i][3], 2), trees[i][4], *col[i].tolist()]
                    for i in np.flatnonzero(keep_t)]
        _atomic_write_bytes(lay_dir / "cape-trees.json", _json_bytes({"crowns": rows, "fields": ["x", "z", "height", "radius", "kind (0 shrub, 1 tree)", "r", "g", "b (the crown's colour from above, sRGB)"],
                                                                       "says": "slab metres (x along the arc, z across from the front edge), metres"}))
        meta = {
            "$comment": "Written by pipeline/island_sand_to_sea_cape.py ground; do not edit by hand.",
            "rect": {"x0": float(xs[0]), "x1": float(xs[-1]), "z0": 0.0, "z1": float(zs[-1]), "cell": 0.5, "nx": int(len(xs)), "nz": int(len(zs))},
            "order": "row j is z = j * cell from the front edge (image row 0 is z = 0); column i is x = x0 + i * cell; samples on the rectangle's edges",
            "albedo": {"file": "cape-albedo.webp", "encoding": "sRGB albedo under the island's light (the flight's shading divided out)",
                       "gain": round(gain, 4), "stoneAlbedo": GROUND_ALBEDO["stone"]},
            "cover": {"file": "cape-cover.png", "channels": {"R": "maquis cover 0..1", "G": "metres standing over the bare earth / 6 (relief)", "B": "standing stone (walls) 0..1"}},
            "tones": {"file": "cape-tones.png", "cell": 2.0, "nx": int(len(xs2)), "nz": int(len(zs2)),
                      "says": "two images side by side, each nx wide: the bare stone's colour (left) and the maquis' (right), sRGB, carried under each other"},
            "trees": {"file": "cape-trees.json", "count": len(rows)},
            "flightSun": G["sun"], "skyShare": G["ambient"], "capeFromX": xc,
            "source": ORTHO, "survey": SURVEY,
        }
        _atomic_write_bytes(lay_dir / "cape.json", _json_bytes(meta))
        sizes = {f: round((lay_dir / f).stat().st_size / 1e6, 2) for f in ("cape-albedo.webp", "cape-cover.png", "cape-tones.png", "cape-trees.json")}
        log(f"{lid}: cape ground {len(xs)} x {len(zs)} from x = {x0:.0f}; {len(rows)} crowns; {sizes} MB")
        report[lid] = sizes
        if preview:
            pv = Path(preview)
            pv.mkdir(parents=True, exist_ok=True)
            Image.fromarray(np.round(linear_to_srgb(a_s) * 255).astype(np.uint8)[::-1]).save(pv / f"{lid}-albedo.jpg", quality=88)
    if preview:
        pv = Path(preview)
        crop = (slice(850, 1550), slice(850, 1650))   # the knoll, the lighthouse and his hill
        for name, img in (("ortho", G["rgb"]), ("albedo", alb), ("lit", np.repeat(G["lit"][..., None], 3, -1)),
                          ("veg", np.stack([veg, stone, np.clip(relief / 6, 0, 1)], -1))):
            v = img[crop]
            v = linear_to_srgb(v) if name in ("ortho", "albedo") else np.clip(v, 0, 1)
            Image.fromarray(np.round(v * 255).astype(np.uint8)).save(pv / f"utm-{name}.jpg", quality=90)
    return 0


# The albedos the cape's ground is calibrated to (linear): the bare limestone's median, from his day frame 008.
GROUND_ALBEDO = {"stone": 0.22}


def main(argv=None):
    ap = argparse.ArgumentParser(prog="python -m pipeline.island_sand_to_sea_cape", description=__doc__.split("\n\n")[0])
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("facts")
    g = sub.add_parser("ground")
    g.add_argument("--layout", default="all")
    g.add_argument("--out", default=None, help="the folder that holds one folder per layout (default: the site's)")
    g.add_argument("--preview", default=None, help="a folder for look-at images")
    args = ap.parse_args(argv)
    if not available():
        print(f"island_sand_to_sea_cape: the 50 cm sheets are not in {CACHE}", file=sys.stderr)
        return 1
    if args.cmd == "ground":
        return bake_ground(args.layout, args.out, args.preview)
    cape = Cape50()
    osm = json.loads((CACHE / "formentor-osm.json").read_text(encoding="utf-8"))
    osm_shift(cape, osm)
    lighthouse_facts(cape, 39.9613679, 3.212287)
    return 0


if __name__ == "__main__":
    sys.exit(main())
