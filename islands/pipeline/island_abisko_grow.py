"""The grown cuts of the Abisko island (round four): the 66 m cut kept as an inset inside a square of lake and shore
hundreds of metres across. Called by pipeline/island_abisko.py (--cuts grow,grow640,grow800); the formats are the
round-four contract (GROW-SPEC): data/<cut>.json, site/public/_islands/abisko/<cut>-band.bin and <cut>-lake.bin.

  grow     700 m: x -567..133, z -33..667 in the 66 m cut's frame (the slab grown on its two lake sides; the islet's tip)
  grow640  640 m: x -507..133, z -33..607 (no islet)
  grow800  900 m: x -767..133, z -33..867 (his fishing hole, about (-737, 575), 30 m inside the left face; the name is
           the switch's, the side is what that takes with the back and right faces kept)

Frames. A point p66 of the 66 m cut lies at p66 + off on a grown slab (off = minus the slab's centre in the 66 m frame);
the 60 m frame (where everything is drawn by place) at p60 = p66 - (3, -3). The inset (the 66 m cut) is centred at off.

Layers, each wins over the next: the inset (shore.json, shore66.bin, unchanged), the band (0.25 m rasters over the land
and 40 m of lake round it, in rects), the lake (1 m over the whole slab).

  Ground. The 66 m cut's own rules (island_abisko.surface, "shore"): the DEM laid back to 0.45 within 17 m of the
  pine, its smoothing, the land at the laid-back DEM's 5.4 cm, its shore distance with the drawn meander, the land's
  snow (drifts, hummocks, the shore's pushed ice), all at the band's 0.25 m with every size in metres.
  Drawn fields. Made over one padded grid that covers every grown slab (0.5 m, 64 m of pad: nothing wraps), so the
  three sizes draw the same ground where they overlap. Within 8 m of the inset each is the variance-preserving blend
  (w a + (1-w) b) / sqrt(w^2 + (1-w)^2) of the 66 m cut's own (periodic) field a, which is what the inset holds at its
  border, and the open field b; a last correction (faded over the same 8 m) takes the heights, the shore distance and
  the snow to the inset's own values on its border, to the float.
  The lake's snow. island/shore.ts shapeLake's rules ported to the letter (its gradient noise, by place in the 60 m
  frame; tails down the wind off the bank with their fetch, the drift against the bank, the wind-packed fields far out),
  so where the grown slab meets the inset the lake's snow is the one the inset draws. Beyond the inset its fields are
  thresholded against the lake's real cover: Sentinel-2's red band of 12 March 2025 (eight days before his first
  night; the clear scene nearest his trip), unmixed between bare ice and snow, the tracks and the 25 m of the shore
  (the bank's shadow at 19 degrees of sun) taken out and filled from the ice round them. Drift lines run down the
  wind over the bare ice. From 130 m to 55 m round the pine the cover fades to shapeLake's own.
"""

import json
import math
import subprocess
from pathlib import Path

import cv2
import numpy as np

from . import island_abisko as A

CELL = 0.25  # the band's cell
LAKE_CELL = 1.0
SHORE_RANGE = 64.0  # the band's shore distance: x / 64 m * 127 + 128
MARGIN = 40.0  # lake round the land in a band rect
BLEND_M = 8.0  # the inset's handover
INSET = 66.0
# each grown cut: (side, x0, z0 in the 66 m frame)
GROW = {
    "grow": (700.0, -567.0, -33.0),
    "grow640": (640.0, -507.0, -33.0),
    "grow800": (900.0, -767.0, -33.0),
}
# the drawn fields' common grid (66 m frame): the union of the grown slabs, padded
UNION = (-767.0, 133.0, -33.0, 867.0)
FIELD_CELL = 0.5
FIELD_PAD = 64.0
OPEN_SEED = 20251009

S2_ID = "S2C_34WDA_20250312_0_L2A"
S2_URL = "https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs/34/W/DA/2025/3/S2C_34WDA_20250312_0_L2A/B04.tif"
S2_CACHE = A.REPO / "pipeline" / "terrain_cache" / "abisko-s2"
RHO_ICE, RHO_SNOW = 0.12, 0.80  # red reflectance of bare lake ice and of wind-packed snow (endmembers of the unmixing)
SHORE_MASK_M = 25.0


def remap(src, mx, my, interp, **kw):
    """cv2.remap for map arrays of any shape (cv2 caps a map's side at 32767): flattened into rows of 4096."""
    shape = np.shape(mx)
    fx = np.asarray(mx, dtype=np.float32).ravel()
    fy = np.asarray(my, dtype=np.float32).ravel()
    k = fx.size
    if k == 0:
        return np.zeros(shape, np.float32)
    w = 4096
    rows = -(-k // w)
    px = np.zeros(rows * w, np.float32)
    py = np.zeros(rows * w, np.float32)
    px[:k], py[:k] = fx, fy
    out = cv2.remap(src, px.reshape(rows, w), py.reshape(rows, w), interp, **kw)
    return out.ravel()[:k].reshape(shape)


# ---------------------------------------------------------------- shore.ts / ground-tex.ts, ported to the letter
_GRAD = np.array([[math.cos(i / 256 * math.pi * 2 + 0.11), math.sin(i / 256 * math.pi * 2 + 0.11)] for i in range(256)],
                 dtype=np.float32).astype(np.float64)


def _lat(ix, iy, seed):
    ix = ix.astype(np.int64).astype(np.uint32)
    iy = iy.astype(np.int64).astype(np.uint32)
    with np.errstate(over="ignore"):
        h = (ix * np.uint32(0x27D4EB2D)) ^ (iy * np.uint32(0x165667B1)) ^ np.uint32(seed)
        h = (h ^ (h >> np.uint32(15))) * np.uint32(0x2C1B3C6D)
        h = (h ^ (h >> np.uint32(12))) * np.uint32(0x297A2D39)
    return ((h ^ (h >> np.uint32(15))) & np.uint32(255)).astype(np.int64)


def noise(x, y, seed):
    """ground-tex.ts noise(x, y, seed) (open lattice): 2D gradient noise, about -1..1."""
    x = np.asarray(x, dtype=np.float64)
    y = np.asarray(y, dtype=np.float64)
    x, y = np.broadcast_arrays(x, y)
    xf, yf = np.floor(x), np.floor(y)
    fx, fy = x - xf, y - yf
    x0, y0 = xf.astype(np.int64), yf.astype(np.int64)
    a, b, c, d = _lat(x0, y0, seed), _lat(x0 + 1, y0, seed), _lat(x0, y0 + 1, seed), _lat(x0 + 1, y0 + 1, seed)
    u = fx * fx * fx * (fx * (fx * 6 - 15) + 10)
    v = fy * fy * fy * (fy * (fy * 6 - 15) + 10)
    na = _GRAD[a, 0] * fx + _GRAD[a, 1] * fy
    nb = _GRAD[b, 0] * (fx - 1) + _GRAD[b, 1] * fy
    nc = _GRAD[c, 0] * fx + _GRAD[c, 1] * (fy - 1)
    nd = _GRAD[d, 0] * (fx - 1) + _GRAD[d, 1] * (fy - 1)
    return (na + (nb - na) * u + (nc + (nd - nc) * u - (na + (nb - na) * u)) * v) * 1.5


def _sm(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


FETCH, STEP = 26.0, 0.15


def dune_noise(along, across):
    """the snow's patches (unit-ish): ten to forty metres, long down the wind (the satellite's spots are 20-40 m; his
    photographs from the ice show fields of snow tens of metres across against the black ice), their edges broken
    by dunes a few metres across and finer"""
    return (0.55 * noise(along / 26.0, across / 12.0, 51) + 0.3 * noise(along / 8.0, across / 3.6, 52)
            + 0.14 * noise(along / 2.4, across / 1.0, 53) + 0.07 * noise(along / 0.7, across / 0.3, 54))


def lake_snow(x60, z60, F, G, bias, cover, q):
    """shapeLake's depth (m) at 60 m frame places, with its fetch F (upwind to the bank, FETCH if none) and G
    (downwind to the bank, 9 if none); bias and cover: the lake's real cover (0 = shapeLake's own); q: how far it is
    in (cover_in: 0 at the inset). Returns (depth, field, tail)."""
    wx, wz = WIND
    across = -x60 * wz + z60 * wx
    along = x60 * wx + z60 * wz
    wander = (1.3 * noise(along / 9, 5.5, 31) + 0.45 * noise(along / 3.1, 8.1, 32)) * np.minimum(1, F / 5)
    ac = across + wander
    streak = 0.5 + 0.32 * noise(ac / 6.5, 3.1, 11) + 0.2 * noise(ac / 2.3, 7.7, 12) + 0.1 * noise(ac / 0.9 + along / 17, 1.3, 13)
    feather = (0.12 * noise(along / 1.1, ac / 0.18, 14) + 0.06 * noise(along / 0.35, ac / 0.07, 15)) * (0.35 + np.minimum(1, F / 7))
    lay = noise(along / 2.6, ac / 1.3, 33) + 0.5 * noise(along / 1.1, ac / 0.5, 34)
    tail = _sm(0.5, 0.55, streak + feather + 0.12 * np.exp(-F / 0.8) - F * 0.011) * _sm(-0.32, -0.02, lay + 0.3 * np.exp(-F / 2.5)) * (F < FETCH)
    tailD = tail * (0.03 + 0.11 * np.exp(-F / 4.5)) * (0.65 + 0.5 * streak)
    drift = np.where(G < 9, np.power(np.maximum(0, 1 - G / 2.4), 1.6) * (0.1 + 0.05 * noise(across / 2, 0.5, 15)), 0)
    fn = (noise(along / 11, across / 2.6, 21) * 0.6 + noise(along / 4, across / 1.1, 22) * 0.3 + noise(x60 / 7, z60 / 7, 23) * 0.25
          + noise(along / 1.2, across / 0.3, 24) * 0.11 + noise(along / 0.4, across / 0.1, 25) * 0.05)
    mask = noise(along / 2.2, across / 1.1, 26) + 0.5 * noise(along / 0.9, across / 0.4, 27)
    field = _sm(0.43, 0.5, fn) * _sm(-0.3, 0.0, mask)
    fieldD = field * (0.02 + 0.03 * _sm(0.5, 0.9, fn))
    # beyond the inset, the lake's real cover (q: 0 at the inset, 1 from 48 m out): snow lying in patches ten to forty
    # metres across and long down the wind, white on the black ice, as much of it to a place as the satellite saw
    # there (bias: the threshold that gives the patches that share of the ice); thickest in their middles
    dn = dune_noise(along, across)
    dz = dn + bias
    duneD = _sm(0.0, 0.05, dz) * (0.03 + 0.08 * _sm(0.02, 0.45, dz)) * q
    # drift lines down the wind over the bare ice (his telephoto across the lake to the hut): long, a metre or two
    # across, a few centimetres, broken; they lie where the lake was bare
    sl = noise(along / 60, across / 2.2, 41) * 0.75 + noise(along / 17, across / 0.9, 42) * 0.25
    line = _sm(0.40, 0.47, sl) * _sm(-0.15, 0.2, noise(along / 35, across / 11, 43)) * q * np.clip(1.2 - cover * 1.4, 0, 1)
    lineD = line * (0.018 + 0.012 * _sm(0.47, 0.6, sl))
    fieldD = np.maximum(fieldD, duneD)
    field = np.maximum(field, _sm(0.0, 0.05, dz) * q)
    k = 0.02
    d = np.maximum(np.maximum(np.maximum(tailD, drift), fieldD), lineD)
    d = d + (k * np.exp(-np.abs(tailD - fieldD) / k)) * np.minimum(tail, field) * 0.5
    return d, field, tail


# ---------------------------------------------------------------- frames and fields
def _wind_local():
    d_to = math.radians(A.WIND_FROM_DEG + 180.0 - A.BACK_DEG)
    return math.degrees(math.atan2(-math.cos(d_to), math.sin(d_to)))


WIND_LOCAL = _wind_local()
WIND = (math.cos(math.radians(round(WIND_LOCAL, 2))), math.sin(math.radians(round(WIND_LOCAL, 2))))  # terrain.ts windToward


def field_open(rng, nz, nx, cell, along_m, across_m, deg, pad):
    """island_abisko.field over an open (padded) grid: the same spectrum, no wrap inside the crop."""
    mz, mx = nz + 2 * pad, nx + 2 * pad
    w = rng.standard_normal((mz, mx)).astype(np.float32)
    f = np.fft.rfft2(w)
    kz = np.fft.fftfreq(mz, d=cell).astype(np.float32)[:, None]
    kx = np.fft.rfftfreq(mx, d=cell).astype(np.float32)[None, :]
    t = math.radians(deg)
    ka = kx * math.cos(t) + kz * math.sin(t)
    kc = -kx * math.sin(t) + kz * math.cos(t)
    g = np.exp(-((ka * along_m) ** 2 + (kc * across_m) ** 2) * (math.pi ** 2) / 2)
    out = np.fft.irfft2(f * g, s=(mz, mx)).astype(np.float32)
    out /= out.std() + 1e-9
    return out[pad:pad + nz, pad:pad + nx]


# the drawn fields, in the pipeline's draw order (surface(): the meander, the drifts' two, hummocks, the ridge's
# along and its own, the lake's dunes' two)
DRAWN_KEYS = [("wob", 14, 14, 0), ("drift1", 22, 7, None), ("drift2", 9, 3.2, None), ("hum", 2.6, 2.6, 0),
              ("along", 11, 11, 0), ("ridge", 2.5, 2.5, 0)]


class Fields:
    """The 66 m cut's periodic drawn fields (a) and the open ones over the union (b)."""

    def __init__(self):
        rng = np.random.default_rng(A.SEED)
        cell0 = A.SIZE_M / (A.N - 1)
        self.periodic = {}
        for key, al, ac, deg in DRAWN_KEYS:
            self.periodic[key] = A.field(rng, A.N, cell0, al, ac, WIND_LOCAL if deg is None else deg)
        x0, x1, z0, z1 = UNION
        self.nx = int(round((x1 - x0) / FIELD_CELL)) + 1
        self.nz = int(round((z1 - z0) / FIELD_CELL)) + 1
        pad = int(FIELD_PAD / FIELD_CELL)
        rng = np.random.default_rng(OPEN_SEED)
        self.open = {}
        for key, al, ac, deg in DRAWN_KEYS:
            self.open[key] = field_open(rng, self.nz, self.nx, FIELD_CELL, al, ac, WIND_LOCAL if deg is None else deg, pad)

    def a(self, key, X60, Z60):
        cell0 = A.SIZE_M / (A.N - 1)
        mx = ((X60 + A.SIZE_M / 2) / cell0).astype(np.float32)
        mz = ((Z60 + A.SIZE_M / 2) / cell0).astype(np.float32)
        return cv2.remap(self.periodic[key], mx, mz, cv2.INTER_CUBIC, borderMode=cv2.BORDER_WRAP)

    def b(self, key, X66, Z66):
        mx = ((X66 - UNION[0]) / FIELD_CELL).astype(np.float32)
        mz = ((Z66 - UNION[2]) / FIELD_CELL).astype(np.float32)
        return cv2.remap(self.open[key], mx, mz, cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT)


def vp_blend(a, b, w):
    return (w * a + (1 - w) * b) / np.sqrt(w * w + (1 - w) * (1 - w))


def cover_in(X66, Z66):
    """how far the lake's real cover is in (0..1): round the pine, not the inset's square (a bare halo the inset's
    shape would show from above), from 55 to 130 m, its edge wandering by place; nothing of it on the inset's border"""
    r = np.hypot(X66 - 10.0, Z66 + 9.0) + 22.0 * noise(X66 / 70.0, Z66 / 70.0, 61)
    return _sm(55.0, 130.0, r) * _sm(0.0, 12.0, outside(X66, Z66))


def outside(X66, Z66):
    """distance outside the inset (0 inside), 66 m frame"""
    h = INSET / 2
    dx = np.maximum(np.abs(X66) - h, 0)
    dz = np.maximum(np.abs(Z66) - h, 0)
    return np.hypot(dx, dz)


# ---------------------------------------------------------------- the lake's real cover (Sentinel-2)
def _s2_raster():
    """The red band round the site, warped to latitude and longitude (cached): (array of reflectance, lat0, lon0, dlat, dlon)."""
    S2_CACHE.mkdir(parents=True, exist_ok=True)
    geo = S2_CACHE / f"{S2_ID}-B04-wgs84.tif"
    if not geo.exists():
        utm = S2_CACHE / f"{S2_ID}-B04.tif"
        # the union of the slabs with 400 m round it, in UTM 34N
        x0, x1, z0, z1 = UNION
        pts = [A.to_geo(x - 3.0, z + 3.0) for x in (x0 - 400, x1 + 400) for z in (z0 - 400, z1 + 400)]
        out = subprocess.run(["gdaltransform", "-s_srs", "EPSG:4326", "-t_srs", "EPSG:32634"],
                             input="\n".join(f"{lon} {lat}" for lat, lon in pts), capture_output=True, text=True, check=True).stdout.split("\n")
        e = [float(s.split()[0]) for s in out if s.strip()]
        n = [float(s.split()[1]) for s in out if s.strip()]
        subprocess.run(["gdal_translate", "-q", "-projwin", str(min(e)), str(max(n)), str(max(e)), str(min(n)), "/vsicurl/" + S2_URL, str(utm)], check=True)
        subprocess.run(["gdalwarp", "-q", "-t_srs", "EPSG:4326", "-r", "bilinear", "-tr", "0.00012", "0.00005", "-ot", "UInt16", str(utm), str(geo)], check=True)
    info = json.loads(subprocess.run(["gdalinfo", "-json", str(geo)], capture_output=True, text=True, check=True).stdout)
    gt = info["geoTransform"]
    a = cv2.imread(str(geo), cv2.IMREAD_UNCHANGED).astype(np.float32) / 10000.0  # (boa offset applied: earth-search)
    return a, gt[3], gt[0], -gt[5], gt[1]


class Cover:
    """The lake's snow cover (0 bare ice .. 1 snow) on a 2 m grid over the union, 66 m frame; and the tracks found."""

    CELL = 2.0

    def __init__(self, m):
        x0, x1, z0, z1 = UNION
        pad = 200.0
        self.x0, self.z0 = x0 - pad, z0 - pad
        nx = int((x1 - x0 + 2 * pad) / self.CELL) + 1
        nz = int((z1 - z0 + 2 * pad) / self.CELL) + 1
        xs = self.x0 + np.arange(nx) * self.CELL
        zs = self.z0 + np.arange(nz) * self.CELL
        X, Z = np.meshgrid(xs.astype(np.float32), zs.astype(np.float32))
        lat, lon = A.to_geo(X - 3.0, Z + 3.0)
        rho = A.sample(_s2_raster(), lat, lon, cv2.INTER_LINEAR)
        zr = A.sample(m, lat, lon) - A.LAKE_M
        land = zr > 0.25
        dist = cv2.distanceTransform((~land).astype(np.uint8), cv2.DIST_L2, cv2.DIST_MASK_PRECISE) * self.CELL
        c = np.clip((rho - RHO_ICE) / (RHO_SNOW - RHO_ICE), 0, 1).astype(np.float32)
        self.rho_lake = rho[(dist > SHORE_MASK_M)]
        # tracks: long straight bright lines (a fan of them from the station's launch): what survives an opening by a
        # line 120 m long, at any of 36 angles, of the snow's local excess (the dunes' spots do not)
        v = np.clip(c - cv2.GaussianBlur(c, (0, 0), 12), 0, None)
        L = 61
        resp = np.zeros_like(v)
        for k in range(36):
            ang = math.radians(k * 5.0)
            ker = np.zeros((L, L), np.uint8)
            cv2.line(ker, (int(round(L // 2 - 30 * math.cos(ang))), int(round(L // 2 - 30 * math.sin(ang)))),
                     (int(round(L // 2 + 30 * math.cos(ang))), int(round(L // 2 + 30 * math.sin(ang)))), 1, 1)
            resp = np.maximum(resp, cv2.morphologyEx(v, cv2.MORPH_OPEN, ker))
        lake = dist > SHORE_MASK_M
        tracks = (resp > 0.05) & lake
        tracks = cv2.dilate(tracks.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0
        self.tracks = tracks
        lines = cv2.HoughLinesP(((resp > 0.05) & lake).astype(np.uint8) * 255, 1, np.pi / 180, 80, minLineLength=100, maxLineGap=10)
        lines = np.zeros((0, 4)) if lines is None else np.asarray(lines).reshape(-1, 4)
        self.lines = [(float(self.x0 + l[0] * self.CELL), float(self.z0 + l[1] * self.CELL),
                       float(self.x0 + l[2] * self.CELL), float(self.z0 + l[3] * self.CELL)) for l in lines]
        bad = (~lake) | tracks
        c8 = np.round(c * 255).astype(np.uint8)
        c8 = cv2.inpaint(c8, bad.astype(np.uint8), 12, cv2.INPAINT_TELEA)
        cf = c8.astype(np.float32) / 255
        # (a touch of smoothing: the 10 m pixels' edges are not the snow's)
        self.c = cv2.GaussianBlur(cf, (0, 0), 3.0)
        self.c_raw = c

    def at(self, X66, Z66):
        mx = ((X66 - self.x0) / self.CELL).astype(np.float32)
        mz = ((Z66 - self.z0) / self.CELL).astype(np.float32)
        return np.clip(remap(self.c, mx, mz, cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE), 0, 1)


def bias_table():
    """The dunes' threshold bias for a cover: P(dune_noise + b > 0) by b, sampled over the open lake."""
    rng = np.random.default_rng(7)
    al = rng.uniform(-4000, 4000, 200000)
    ac = rng.uniform(-4000, 4000, 200000)
    dn = dune_noise(al, ac)
    bs = np.linspace(-1.2, 1.2, 97)
    cov = np.array([float((dn + b > 0.025).mean()) for b in bs])
    return bs, np.maximum.accumulate(cov)


# ---------------------------------------------------------------- the ground on a grid
def ground(m, F, X66, Z66, cell, cover, btab):
    """The 66 m cut's rules over a regular grid of 66 m frame places (X66, Z66 meshgrids, cell metres). Returns
    float fields: top, sd, snow, real, land, and the drawn heights (for the checks)."""
    X60, Z60 = X66 - 3.0, Z66 + 3.0
    vx, vz = A.VANTAGE
    dx, dz = X60 - vx, Z60 - vz
    r = np.hypot(dx, dz)
    ux = np.where(r > 1e-6, dx / np.maximum(r, 1e-6), 0)
    uz = np.where(r > 1e-6, dz / np.maximum(r, 1e-6), 0)
    lat0, lon0 = A.to_geo(vx + ux * A.NEAR_M, vz + uz * A.NEAR_M)
    H0 = np.maximum(A.sample(m, lat0, lon0) - A.LAKE_M, 0)
    lat, lon = A.to_geo(X60, Z60)
    zr = A.sample(m, lat, lon) - A.LAKE_M
    zc = zr - r * r * (1 - 0.13) / (2 * A.R_EARTH)
    far = A.GROUND_SCALE * H0 + (zc - H0)
    h = np.where(r <= A.NEAR_M, A.GROUND_SCALE * zc, np.where(zc > H0, far, A.GROUND_SCALE * zc))
    base = np.maximum(np.where(zr > 0.25, h, 0.0), 0).astype(np.float32)
    base = A.smooth(base, 5.0 / cell)
    land = base > 0.12 * A.GROUND_SCALE
    k = max(1, int(round(0.585 / cell)))
    land = cv2.morphologyEx(land.astype(np.uint8), cv2.MORPH_OPEN, np.ones((k, k), np.uint8)).astype(bool)
    count, labels, stats, _ = cv2.connectedComponentsWithStats(land.astype(np.uint8), connectivity=8)
    for i in range(1, count):
        if stats[i, cv2.CC_STAT_AREA] * cell * cell < 900 * (A.SIZE_M / (A.N - 1)) ** 2:
            land[labels == i] = False
    d_in = cv2.distanceTransform(land.astype(np.uint8), cv2.DIST_L2, cv2.DIST_MASK_PRECISE)
    d_out = cv2.distanceTransform((~land).astype(np.uint8), cv2.DIST_L2, cv2.DIST_MASK_PRECISE)
    sd = ((d_in - d_out) * cell).astype(np.float32)

    # the drawn fields: the inset's own within 8 m of it, handed over to the open ones
    out = outside(X66, Z66)
    w = (1 - _sm(0, BLEND_M, out)).astype(np.float32)
    dr = {key: vp_blend(F.a(key, X60, Z60), F.b(key, X66, Z66), w) for key, *_ in DRAWN_KEYS}
    sd = A.smooth(sd + dr["wob"] * 2.2, (2 * A.SIZE_M / (A.N - 1)) / cell)
    land = sd > 0
    ramp = np.clip(sd / 3.0, 0, 1)
    gnd = np.where(land, base * ramp + 0.18 * ramp, 0.0)
    drifts = dr["drift1"] * 0.20 + dr["drift2"] * 0.09
    hummock = np.maximum(dr["hum"], -0.3) * 0.028
    along = np.clip(dr["along"] * 0.9 + 0.35, 0, 1)
    ridge = np.exp(-((sd - 1.4) / 1.1) ** 2) * (0.07 + 0.2 * along) * (1 + 0.5 * dr["ridge"])
    snow_land = drifts + hummock + ridge
    tr = np.hypot(X60 - vx, Z60 - vz)
    cw, sw = math.cos(math.radians(WIND_LOCAL)), math.sin(math.radians(WIND_LOCAL))
    lee = (X60 - vx) * cw + (Z60 - vz) * sw
    cross = -(X60 - vx) * sw + (Z60 - vz) * cw
    well = -0.22 * np.exp(-(tr / 1.3) ** 2) + 0.16 * np.exp(-((lee - 3.2) / 2.6) ** 2 - (cross / 1.2) ** 2)
    top_land = gnd + snow_land + well
    return {"top_land": top_land.astype(np.float32), "sd": sd.astype(np.float32), "snow_land": snow_land.astype(np.float32),
            "real": np.clip(zr, 0, None).astype(np.float32), "drawn": (drifts + hummock).astype(np.float32)}


def fetch(sd, cell, wind, sign, reach, step=STEP):
    """shapeLake's march: for each lake cell of the grid (sd < 0.2), the distance along sign*wind to the first land
    (sd > 0), reach if none."""
    nz, nx = sd.shape
    out = np.full(sd.shape, reach if sign < 0 else 9.0, dtype=np.float32)
    idx = np.nonzero((sd < 0.2) & (sd > -(reach + 1.0)))
    if len(idx[0]) == 0:
        return out
    cz, cx = idx[0].astype(np.float32), idx[1].astype(np.float32)
    found = np.full(cz.shape, np.nan, dtype=np.float32)
    t = step
    lim = reach
    while t < lim:
        live = np.isnan(found)
        if not live.any():
            break
        px = (cx[live] + sign * wind[0] * t / cell).reshape(1, -1)
        pz = (cz[live] + sign * wind[1] * t / cell).reshape(1, -1)
        v = remap(sd, px, pz, cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=-99.0)[0]
        hit = v > 0
        li = np.nonzero(live)[0]
        found[li[hit]] = t
        t += step
    res = np.where(np.isnan(found), reach if sign < 0 else 9.0, found)
    out[idx] = res
    return out


# ---------------------------------------------------------------- the inset's own values
def inset_values(m):
    """The 66 m cut as shore66.bin holds it (decoded) and as floats (for the handover): dict of (565, 565) arrays."""
    kind, bin_name, size, n, (ox, oz) = A.CUTS["shore"]
    g = A.surface(kind, m, grid=(size, n, (ox, oz)))
    raw = (A.BIN_OUT / f"{bin_name}.bin").read_bytes()
    doc = json.loads((A.OUT / "shore.json").read_text())
    h16 = np.frombuffer(raw[: n * n * 2], dtype="<u2").reshape(n, n).astype(np.float64)
    meta = np.frombuffer(raw[n * n * 2:], dtype=np.uint8).reshape(n, n, 4)
    top = doc["min_m"] + h16 / 65535 * (doc["max_m"] - doc["min_m"])
    return {"n": n, "size": size, "top": top.astype(np.float32), "meta": meta, "f_top": g["top"], "f_sd": g["sd"].astype(np.float32),
            "f_snow": g["snow"].astype(np.float32), "f_land": g["land"]}


def sample_inset(arr, X66, Z66, n=565, interp=cv2.INTER_LINEAR):
    cell = INSET / (n - 1)
    mx = ((X66 + INSET / 2) / cell).astype(np.float32)
    mz = ((Z66 + INSET / 2) / cell).astype(np.float32)
    return remap(arr.astype(np.float32), mx, mz, interp, borderMode=cv2.BORDER_REPLICATE)


# ---------------------------------------------------------------- one grown cut
def land_rects(m, size, x0, z0, off):
    """The band's rects (grow frame): each piece of land on the slab with MARGIN of lake round it, integer metres."""
    n = int(size) + 1
    xs = x0 + np.arange(n, dtype=np.float32)
    zs = z0 + np.arange(n, dtype=np.float32)
    X, Z = np.meshgrid(xs, zs)
    lat, lon = A.to_geo(X - 3.0, Z + 3.0)
    land = (A.sample(m, lat, lon) - A.LAKE_M) > 0.2
    land[(np.abs(X) <= INSET / 2) & (np.abs(Z) <= INSET / 2)] = True
    grow = cv2.dilate(land.astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * int(MARGIN + 6) + 1,) * 2))
    count, labels, stats, _ = cv2.connectedComponentsWithStats(grow, connectivity=8)
    rects = []
    for i in range(1, count):
        cx, cz, w, h, area = stats[i]
        rects.append([x0 + cx + off[0], z0 + cz + off[1], x0 + cx + w - 1 + off[0], z0 + cz + h - 1 + off[1]])
    # merge overlapping boxes
    merged = True
    while merged:
        merged = False
        for i in range(len(rects)):
            for j in range(i + 1, len(rects)):
                a, b = rects[i], rects[j]
                if a[0] <= b[2] and b[0] <= a[2] and a[1] <= b[3] and b[1] <= a[3]:
                    rects[i] = [min(a[0], b[0]), min(a[1], b[1]), max(a[2], b[2]), max(a[3], b[3])]
                    rects.pop(j)
                    merged = True
                    break
            if merged:
                break
    half = size / 2
    out = []
    for r in rects:
        r = [max(-half, math.floor(r[0])), max(-half, math.floor(r[1])), min(half, math.ceil(r[2])), min(half, math.ceil(r[3]))]
        out.append({"x0": float(r[0]), "z0": float(r[1]), "x1": float(r[2]), "z1": float(r[3]),
                    "nx": int(round((r[2] - r[0]) / CELL)) + 1, "nz": int(round((r[3] - r[1]) / CELL)) + 1})
    # the inset's rect first, then the rest by size
    ix, iz = off
    out.sort(key=lambda r: (not (r["x0"] <= ix - INSET / 2 and r["x1"] >= ix + INSET / 2 and r["z0"] <= iz - INSET / 2 and r["z1"] >= iz + INSET / 2),
                            -(r["nx"] * r["nz"])))
    return out


def build(name, m, F, cov, btab, ins, bin_dir, debug=None):
    size, x0, z0 = GROW[name]
    off = (-(x0 + size / 2), -(z0 + size / 2))
    origin = (3.0 + off[0], -3.0 + off[1])
    vantage = (A.VANTAGE[0] + origin[0], A.VANTAGE[1] + origin[1])
    rects = land_rects(m, size, x0, z0, off)
    bs, bcov = btab
    shape_cover = 0.0

    def bias_of(c):
        # the bias that gives the dunes the lake's real cover
        return np.interp(np.clip(c, bcov[0], bcov[-1]), bcov, bs)

    bands = []
    for rc in rects:
        pad = 20.0
        nxp = rc["nx"] + int(2 * pad / CELL)
        nzp = rc["nz"] + int(2 * pad / CELL)
        xs = (rc["x0"] - pad + np.arange(nxp) * CELL - off[0]).astype(np.float64)
        zs = (rc["z0"] - pad + np.arange(nzp) * CELL - off[1]).astype(np.float64)
        X66, Z66 = np.meshgrid(xs, zs)
        g = ground(m, F, X66, Z66, CELL, cov, btab)
        sd = g["sd"]
        Fu = fetch(sd, CELL, WIND, -1, FETCH)
        Gd = fetch(sd, CELL, WIND, +1, 2.6)
        c = cov.at(X66, Z66)
        q = cover_in(X66, Z66)
        depth, _, _ = lake_snow(X66 - 3.0, Z66 + 3.0, Fu, Gd, bias_of(c), c, q)
        blend = np.clip(sd / 1.2 + 0.5, 0, 1)
        land = sd > 0
        # (the land's drifts dip below the ice where the land runs out: over hundreds of metres of shore they cut a
        # trench along it, so the land's side of the blend stands no lower than the ice)
        top = np.maximum(g["top_land"], depth) * blend + depth * (1 - blend)
        top = np.where(land, np.maximum(top, 0.02), top).astype(np.float32)
        snow = np.where(land, 0.45 + g["snow_land"], depth).astype(np.float32)
        # the handover's last step: on the inset's border the heights (land side), the shore distance and the land's
        # snow are the inset's own floats; the difference fades over 8 m
        h = INSET / 2
        PX, PZ = np.clip(X66, -h, h), np.clip(Z66, -h, h)
        o = outside(X66, Z66)
        fade = (1 - _sm(0, BLEND_M, o)) * (o > 0)
        bandAt = lambda a: cv2.remap(a, ((PX - xs[0]) / CELL).astype(np.float32), ((PZ - zs[0]) / CELL).astype(np.float32), cv2.INTER_LINEAR)
        landK = np.clip(sample_inset(ins["f_sd"], PX, PZ) / 1.2 + 0.5, 0, 1)
        top = top + fade * landK * (sample_inset(ins["f_top"], PX, PZ) - bandAt(top))
        snow = snow + fade * landK * (sample_inset(ins["f_snow"], PX, PZ) - bandAt(snow))
        sd = sd + fade * (sample_inset(ins["f_sd"], PX, PZ) - bandAt(sd))
        # crop the pad
        p = int(pad / CELL)
        crop = lambda a: a[p:p + rc["nz"], p:p + rc["nx"]]
        b = {"top": crop(top), "sd": crop(sd), "snow": crop(snow), "real": crop(g["real"]), "X66": crop(X66), "Z66": crop(Z66),
             "drawn": crop(g["drawn"]), "c": crop(c), "depth": crop(depth)}
        # inside the inset: shore66.bin, resampled
        inn = (np.abs(b["X66"]) <= h + 1e-6) & (np.abs(b["Z66"]) <= h + 1e-6)
        b["inset"] = inn
        if inn.any():
            Xi, Zi = b["X66"][inn], b["Z66"][inn]
            S = lambda a: sample_inset(a, Xi.reshape(1, -1), Zi.reshape(1, -1))[0]
            b["top"][inn] = S(ins["top"])
            mt = ins["meta"].astype(np.float32)
            b["sd"][inn] = (S(mt[..., 0]) - 128) / 127 * 32
            b["snow"][inn] = S(mt[..., 3]) / 255
            b["real"][inn] = (S(mt[..., 2]) / 255) ** 2 * A.REAL_MAX_M
        bands.append(b)

    lo = min(float(b["top"].min()) for b in bands) - 0.01
    hi = max(float(b["top"].max()) for b in bands) + 0.01
    chunks_h, chunks_m = [], []
    for rc, b in zip(rects, bands):
        h16 = np.round((b["top"] - lo) / (hi - lo) * 65535).astype("<u2")
        meta = np.zeros(b["top"].shape + (4,), dtype=np.uint8)
        meta[..., 0] = np.clip(np.round(b["sd"] / SHORE_RANGE * 127 + 128), 0, 255)
        meta[..., 1] = 255
        meta[..., 2] = np.clip(np.round(np.sqrt(np.clip(b["real"], 0, A.REAL_MAX_M) / A.REAL_MAX_M) * 255), 0, 255)
        meta[..., 3] = np.clip(np.round(b["snow"] * 255), 0, 255)
        # inside the inset the bytes are shore66.bin's own, resampled (R re-scaled to 64 m)
        inn = b["inset"]
        if inn.any():
            Xi, Zi = b["X66"][inn].reshape(1, -1), b["Z66"][inn].reshape(1, -1)
            mt = ins["meta"].astype(np.float32)
            meta[..., 1][inn] = np.round(sample_inset(mt[..., 1], Xi, Zi)[0])
            meta[..., 2][inn] = np.round(sample_inset(mt[..., 2], Xi, Zi)[0])
            meta[..., 3][inn] = np.round(sample_inset(mt[..., 3], Xi, Zi)[0])
        chunks_h.append(h16.tobytes())
        chunks_m.append(meta.tobytes())
        b["h16"], b["meta"] = h16, meta
    band_bytes = b"".join(h + mm for h, mm in zip(chunks_h, chunks_m))

    # ---- the lake: 1 m over the whole slab
    n = int(size) + 1
    half = size / 2
    gx = -half + np.arange(n, dtype=np.float64)
    GX, GZ = np.meshgrid(gx, gx)
    X66, Z66 = GX - off[0], GZ - off[1]
    land1 = np.zeros((n, n), bool)
    sd1 = np.zeros((n, n), np.float32)
    top1 = np.zeros((n, n), np.float32)
    snow1 = np.zeros((n, n), np.float32)
    inband = np.zeros((n, n), bool)
    for rc, b in zip(rects, bands):
        # 1 m samples inside the rect: the band's, box-filtered over the metre round each (5 x 5 at 0.25 m)
        i0 = int(round(rc["x0"] + half))
        j0 = int(round(rc["z0"] + half))
        ni = int(round(rc["x1"] - rc["x0"])) + 1
        nj = int(round(rc["z1"] - rc["z0"])) + 1
        k = np.array([0.5, 1, 1, 1, 0.5], np.float32)
        k /= k.sum()
        box = lambda a: cv2.sepFilter2D(a.astype(np.float32), -1, k, k, borderType=cv2.BORDER_REPLICATE)[::4, ::4][:nj, :ni]
        lnd = b["sd"] > 0
        sl = (slice(j0, j0 + nj), slice(i0, i0 + ni))
        sd1[sl] = b["sd"][::4, ::4][:nj, :ni]
        top1[sl] = np.maximum(box(np.where(lnd, b["top"], 0.0)), 0)
        snow1[sl] = box(b["snow"])
        land1[sl] = sd1[sl] > 0
        inband[sl] = True
    # beyond the rects: the distance to the land, and the lake's snow (2 x 2 samples a metre)
    dist = cv2.distanceTransform((~land1).astype(np.uint8), cv2.DIST_L2, cv2.DIST_MASK_PRECISE)
    sd1 = np.where(inband, sd1, -dist)
    lake_only = ~inband
    jj, ii = np.nonzero(lake_only)
    acc = np.zeros(len(jj), np.float64)
    c1 = cov.at(X66[jj, ii].reshape(1, -1).astype(np.float32), Z66[jj, ii].reshape(1, -1).astype(np.float32))[0]
    q1 = cover_in(X66[jj, ii], Z66[jj, ii])
    for sx in (-0.25, 0.25):
        for sz in (-0.25, 0.25):
            xx, zz = X66[jj, ii] + sx, Z66[jj, ii] + sz
            d, _, _ = lake_snow(xx - 3.0, zz + 3.0, np.full(xx.shape, FETCH), np.full(xx.shape, 9.0), bias_of(c1), c1, q1)
            acc += d
    snow1[jj, ii] = acc / 4
    flags = (land1.astype(np.uint8) | ((outside(X66, Z66) == 0).astype(np.uint8) << 1) | (inband.astype(np.uint8) << 2))
    sd_dm = np.clip(np.round(sd1 * 10), -32767, 32767).astype("<i2")
    h_mm = np.clip(np.round(top1 * 1000), 0, 65535).astype("<u2")
    s_cm = np.clip(np.round(snow1 * 100), 0, 255).astype(np.uint8)
    lake_bytes = sd_dm.tobytes() + h_mm.tobytes() + s_cm.tobytes() + flags.astype(np.uint8).tobytes()

    bin_dir.mkdir(parents=True, exist_ok=True)
    (bin_dir / f"{name}-band.bin").write_bytes(band_bytes)
    (bin_dir / f"{name}-lake.bin").write_bytes(lake_bytes)

    # ---- the document
    shore = json.loads((A.OUT / "shore.json").read_text())
    lat, lon = A.to_geo(-origin[0], -origin[1])
    land_share = float(land1.mean())
    doc = {
        "$comment": "Written by pipeline/island_abisko.py (island_abisko_grow.py); do not edit by hand.",
        "cut": name, "bin": f"{name}-lake.bin", "n": n, "size_m": size,
        "min_m": round(lo, 4), "max_m": round(hi, 4), "lake_m": A.LAKE_M,
        "site": {"lat": round(lat, 7), "lon": round(lon, 7),
                 "basis": f"the 60 m cut's centre ({A.SITE['lat']} N {A.SITE['lon']} E; {A.SITE['basis']}) moved {abs(origin[0]):g} m to the slab's left and {abs(origin[1]):g} m to its front, with the slab"},
        "back_deg": A.BACK_DEG, "vantage": {"x": vantage[0], "z": vantage[1]},
        "origin": {"x": origin[0], "z": origin[1], "about": shore["origin"]["about"]},
        "frame66": {"x0": x0, "z0": z0, "x1": x0 + size, "z1": z0 + size, "about": "the slab in the 66 m cut's frame; a point p66 of it lies at p66 + inset (x, z) here"},
        "near_m": None, "rim_km": None, "real_max_m": A.REAL_MAX_M,
        "wind_from_deg": A.WIND_FROM_DEG, "wind_local_deg": round(WIND_LOCAL, 2),
        "ice_share": round(1 - land_share, 3),
        "inset": {"x": off[0], "z": off[1], "size": INSET, "cut": "shore"},
        "band": {"cell": CELL, "bin": f"{name}-band.bin", "min_m": round(lo, 4), "max_m": round(hi, 4), "shore_range_m": SHORE_RANGE,
                 "rects": rects,
                 "layout": "for each rect: u16le heights nx*nz over min_m..max_m (row 0 at z0, column 0 at x0), then rgba8 nx*nz: shore distance (x/64 m*127+128, land positive), sqrt scale (255: true scale), sqrt real elevation/real_max_m, snow depth m*255; on the lake the height is the lake's snow (as in shore66.bin)"},
        "lake": {"cell": LAKE_CELL, "n": n, "bin": f"{name}-lake.bin",
                 "layout": "N*N int16le shore distance dm (land positive), N*N uint16le ground height mm above the ice (0 on the lake), N*N uint8 snow depth cm (on the lake: the snow on the ice, its whole depth; on land the pack, shore66.bin's A in cm), N*N uint8 flags (1 land, 2 inside the inset, 4 inside a band rect); row 0 at z = -size/2, column 0 at x = -size/2, samples on the borders"},
        "lake_snow": {
            "rules": "island/shore.ts shapeLake, ported to the letter (its gradient noise by place in the 60 m frame, its fetch and drift); beyond the inset (fading in from 55 to 130 m round the pine) snow dunes long down the wind, as many to a place as the lake's real cover, and drift lines down the wind over the bare ice",
            "cover": f"Copernicus Sentinel-2 L2A {S2_ID} (12 March 2025, 10:42 UTC, sun 18.8 deg), band 4 (red, 10 m), unmixed between bare ice ({RHO_ICE}) and wind-packed snow ({RHO_SNOW}); the 25 m by every shore and the bright straight lines (tracks) filled from the ice round them",
            "notice": "contains modified Copernicus Sentinel data 2025",
                        "tracks": [[round(v, 1) for v in (l[0] + off[0], l[1] + off[1], l[2] + off[0], l[3] + off[1])] for l in cov.lines
                       if max(abs(l[0] + off[0]), abs(l[2] + off[0])) < half + 50 and max(abs(l[1] + off[1]), abs(l[3] + off[1])) < half + 50],
        },
        "layout": "see band.layout and lake.layout",
        "drawn": A.DRAWN + "; beyond the inset the drawn fields are made over one open grid for every grown cut (no wrap), handed over within 8 m of the inset by the variance-preserving blend; the lake's snow as lake_snow",
        "dataset": shore["dataset"],
    }
    (A.OUT / f"{name}.json").write_text(json.dumps(doc, indent=1) + "\n", encoding="utf-8")
    if debug is not None:
        debug.mkdir(parents=True, exist_ok=True)
        np.savez_compressed(debug / f"{name}.npz", sd1=sd1, top1=top1, snow1=snow1, flags=flags,
                            band_top=bands[0]["top"], band_sd=bands[0]["sd"], band_snow=bands[0]["snow"], band_drawn=bands[0]["drawn"],
                            band_inset=bands[0]["inset"], band_c=bands[0]["c"], band_depth=bands[0]["depth"],
                            cover=cov.c, cover_raw=cov.c_raw, tracks=cov.tracks, cover_x0=cov.x0, cover_z0=cov.z0)
    return doc


def run(names, m, bin_dir, debug=None):
    F = Fields()
    cov = Cover(m)
    btab = bias_table()
    ins = inset_values(m)
    docs = []
    for name in names:
        docs.append(build(name, m, F, cov, btab, ins, bin_dir, debug))
    return docs
