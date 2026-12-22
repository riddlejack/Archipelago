"""Cut the Abisko island's ground from the Copernicus DEM. Run from the repo root:

    PIPELINE_MODULE=pipeline.island_abisko pipeline/run.sh [--preview DIR] [--cuts shore,shore60,fells] [--bin-dir DIR]

Writes site/public/_islands/abisko/<bin>.bin (gitignored: this script reproduces them from the cached tiles;
CUTS names each cut's file) and site/src/islands/abisko/data/<cut>.json for three cuts of one site:

  shore    66 m square at true scale (round three: Jack wanted it slightly larger, the director's call 50). The
           60 m cut grown by 6 m on its two lake sides (-x and +z): the pine keeps its distance to the two land
           edges behind it, and most of the 756 m2 gained is lake. The DEM (23 x 31 m cells here) gives its tilt
           and its shoreline; everything finer (drifts, the shore's ridge, hummocks, the snow on the ice) is drawn.
  shore60  the 60 m square it grew from (rounds one and two), kept as ?cut=shore60.
  shore100 (round five) the 66 m cut grown evenly to 100 m a side about the same centre, ?cut=shore100.
  grow, grow640, grow800  (round four) the 66 m cut kept as an inset in a slab of lake and shore 700, 640 and 900 m
           across, with band and lake rasters: island_abisko_grow.py.
  fells  the same ground within NEAR_M of the vantage; beyond it distance is squeezed along each
         bearing from the vantage so the slab's rim stands 14 km out, and ground that rises above the
         near flat is scaled by the same ratio (slab distance / real distance), so every fell keeps
         the elevation angle it has from the vantage (times FELL_RISE, 1 unless stated in the JSON).
         The lake stays flat and open to the cut on its side. The squeeze is spent early (the first
         2 km take the band's inner half), so the fells from 2 to 14 km stand in its outer half with
         room for a front and a back; the far shore comes out of the ice as a low slope.
         The near ground is the first squeeze's (surface() with beyond=None), kept as it stood: the pine,
         the scrub and the vantage camera are on it. far_ground() builds everything beyond it.

Local frame (three.js): x right, y up, z toward the default camera; -z is bearing BACK_DEG.
Every cut is worked out in the 60 m frame (SITE its centre, VANTAGE the pine's place in it, the drawn fields on its
N x N grid). A cut's slab is centred on its own middle; `origin` is where the 60 m frame's centre lies on it
(cut x = frame x + origin x), written to the JSON so the island can lay what it draws by place in the same frame.
The drawn fields are periodic over the 60 m frame's grid and are read with wrap-around beyond it, so the 66 m cut
has, on the 60 m square, the 60 m cut's own drifts, hummocks and lake snow to the cell, and the strips it gains
continue them without a seam (they repeat ground 60 m off that lies under land in one and ice in the other).
The .bin is n*n uint16 little-endian heights (row 0 at z = -half, column 0 at x = -half), then n*n
RGBA8: R signed distance to the shore (land positive), G scale (slab distance / real distance, sqrt),
B real elevation above the lake (sqrt, to REAL_MAX_M), A snow depth over ice or ground.
"""

import argparse
import json
import math
import sys
from pathlib import Path

import cv2
import numpy as np

from . import terrain

REPO = Path(__file__).resolve().parents[1]
OUT = REPO / "site" / "src" / "islands" / "abisko" / "data"
BIN_OUT = REPO / "site" / "public" / "_islands" / "abisko"
SOURCE = REPO / "pipeline" / "terrain_cache" / "source"

# The slab's centre: 2 m inland of the DEM's shoreline where it comes nearest the phone-aurora spot
# (IMG_1315, 68.35249 N 18.83916 E; the shore is 218 m from it on bearing 10). A stand-in until Jack
# says where the lone tree stands.
SITE = {"lat": 68.35440, "lon": 18.84007, "basis": "stand-in: the lake's shore nearest the phone-aurora spot (IMG_1315)"}
BACK_DEG = 165.0  # -z looks this way; Lapporten (149 from the phone-aurora spot) is 16 degrees left of it
LAKE_M = 340.5
# the 60 m frame (see the head): its side, its samples a side, and the tree's place in it (x, z), metres
SIZE_M = 60.0
N = 513
VANTAGE = (7.0, -6.0)
# Each cut: (its ground, the file its raster goes to, its side in metres, its samples a side (the 60 m frame's
# 11.7 cm cell), and its origin: where the 60 m frame's centre lies on its slab, (x, z) metres added to a frame position).
# In the 66 m cut the pine is at VANTAGE + (3, -3) = (10, -9): 23 m to the right edge and 24 m to the back, as before.
CUTS = {
    "shore": ("shore", "shore66", 66.0, 565, (3.0, -3.0)),
    "shore60": ("shore", "shore60", 60.0, 513, (0.0, 0.0)),
    # (round five: Jack's ruling of October 9, every side pushed out evenly, 1.5 times as long and as wide, at most 100 or 120 m a side: the 66 m cut grown 17 m on every side about the same centre,
    # so the pine stands 40 m from the right edge and 41 m from the back, and everything laid by place keeps its ground)
    "shore100": ("shore", "shore100", 100.0, 865, (3.0, -3.0)),
    "fells": ("fells", "fells", SIZE_M, N, (0.0, 0.0)),
}
NEAR_M = 17.0
GROUND_SCALE = 0.45
RIM_KM = 14.0
FELL_RISE = 1.5  # squeezed relief above the near flat, times this (1: the true elevation angle from the vantage)
JOIN_M = 2.5  # the near ground's own smooth rise runs into the squeezed ground over this distance
FAR_SHORE_M = 7.0  # the far shore climbs out of the ice over this distance on the slab
MID_S = (0.36, 0.56)  # shares of the squeezed band: inside the first the ground has no relief of its own, beyond the second all of the DEM's
APRON_M = 0.5  # the smoothing along the ray that makes the rise to the fells' foot
FACE = 0.9  # the steepest a squeezed face may stand along its ray (rise over run on the slab)
CREST_M = 0.2  # crests are rounded over this distance along the ray
DRIFT_REACH_M = 5.5  # the drawn drifts fade out over this distance beyond the true-scale ground
REAL_MAX_M = 1400.0
WIND_FROM_DEG = 278.0  # Open-Meteo, night of 20 March 2025 at the night-one site (weather.json)
R_EARTH = 6371000.0
SEED = 20250320


DRAWN = "drifts, hummocks, the shore's ridge, the hollow at the tree, the snow on the ice, the shoreline's meander; the true-scale ground's rise is laid back to 0.45 of the DEM's"
FELLS_DRAWN = (
    "; beyond 17 m of the tree the squeeze: every fell keeps the elevation angle it has from the tree"
    + ("" if FELL_RISE == 1.0 else f", times {FELL_RISE:g}")
    + "; the first 2 km are smoothed to a single rise (their own relief is left out), no squeezed face stands steeper than 0.9 along its ray,"
    " crests are rounded over 0.2 m, land beyond open ice is left out, and toward a far shore the ground runs down to the ice from the true-scale ground's edge"
)


def mosaic():
    """N68 E018 and E019 side by side: (array, lat0, lon0, dlat, dlon)."""
    a = terrain.read_dem(SOURCE / "Copernicus_DSM_COG_10_N68_00_E018_00_DEM.tif")
    b = terrain.read_dem(SOURCE / "Copernicus_DSM_COG_10_N68_00_E019_00_DEM.tif")
    za = np.array(a.values, dtype=np.float32).reshape(a.height, a.width)
    zb = np.array(b.values, dtype=np.float32).reshape(b.height, b.width)
    return np.hstack([za, zb]), a.lat0, a.lon0, a.dlat, a.dlon


def sample(m, lat, lon, interp=cv2.INTER_CUBIC):
    z, lat0, lon0, dlat, dlon = m
    mx = ((lon - lon0) / dlon).astype(np.float32)
    my = ((lat0 - lat) / dlat).astype(np.float32)
    return cv2.remap(z, mx, my, interp, borderMode=cv2.BORDER_REPLICATE)


def to_geo(x, z):
    """Slab metres (relative to the site) to latitude and longitude."""
    bx, bz = math.radians(BACK_DEG + 90.0), math.radians(BACK_DEG + 180.0)
    east = x * math.sin(bx) + z * math.sin(bz)
    north = x * math.cos(bx) + z * math.cos(bz)
    lat = SITE["lat"] + north / 110950.0
    lon = SITE["lon"] + east / (111320.0 * math.cos(math.radians(SITE["lat"])))
    return lat, lon


def field(rng, n, cell_m, along_m, across_m, wind_deg_local):
    """A smooth random field (unit variance) with features about along_m by across_m, long axis down the wind."""
    w = rng.standard_normal((n, n)).astype(np.float32)
    f = np.fft.fft2(w)
    k = np.fft.fftfreq(n, d=cell_m).astype(np.float32)
    kx, kz = np.meshgrid(k, k)
    t = math.radians(wind_deg_local)
    ka = kx * math.cos(t) + kz * math.sin(t)
    kc = -kx * math.sin(t) + kz * math.cos(t)
    g = np.exp(-((ka * along_m) ** 2 + (kc * across_m) ** 2) * (math.pi ** 2) / 2)
    out = np.real(np.fft.ifft2(f * g)).astype(np.float32)
    return out / (out.std() + 1e-9)


def smooth(a, sigma_cells):
    return cv2.GaussianBlur(a, (0, 0), sigma_cells, borderType=cv2.BORDER_REPLICATE)


def signed_distance(land, cell_m):
    d_in = cv2.distanceTransform(land.astype(np.uint8), cv2.DIST_L2, 5)
    d_out = cv2.distanceTransform((~land).astype(np.uint8), cv2.DIST_L2, 5)
    return (d_in - d_out) * cell_m


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def squeeze(s):
    """ln(real distance / slab distance) as a share of its value at the rim, for a share s of the way from the
    true-scale ground to the rim. Up to 0.15 it is the first squeeze's own curve (s ** 1.6: the ground the
    trees stand on is told by it); then it is spent fast, so the band's inner half reaches 1.5 km and the
    fells from 5 to 14 km have its outer third; past the rim's nominal distance (the corners) it creeps."""
    k = np.array([0.15, 0.30, 0.50, 0.70, 0.88, 1.0, 1.15])
    v = np.array([0.15 ** 1.6, 0.36, 0.68, 0.86, 0.955, 1.0, 1.05])
    d = np.array([1.6 * 0.15 ** 0.6, 2.0, 1.2, 0.72, 0.42, 0.35, 0.33])
    i = np.clip(np.searchsorted(k, s) - 1, 0, len(k) - 2)
    w = k[i + 1] - k[i]
    u = np.clip((s - k[i]) / w, 0, 1)
    herm = ((2 * u ** 3 - 3 * u ** 2 + 1) * v[i] + (u ** 3 - 2 * u ** 2 + u) * w * d[i]
            + (-2 * u ** 3 + 3 * u ** 2) * v[i + 1] + (u ** 3 - u ** 2) * w * d[i + 1])
    return np.where(s <= k[0], np.power(np.maximum(s, 0), 1.6), herm)


def far_ground(m, near_base):
    """The fells cut beyond the true-scale ground, on the slab's grid: (base height, land, scale, real
    elevation, real slope). Built in polar coordinates round the vantage (bearing by slab distance), where
    the squeeze is one-dimensional, then laid onto the grid. near_base: the true-scale ground's own base
    heights on the grid; each ray's squeezed ground starts from the level that ground ends at."""
    half = SIZE_M / 2
    vx, vz = VANTAGE
    na, dr = 4096, 0.025
    nr = int((56.0 - NEAR_M) / dr)
    th = ((np.arange(na) + 0.5) / na * 2 - 1) * math.pi
    rr = (NEAR_M + dr * np.arange(nr))[None, :]
    c, sn = np.cos(th)[:, None], np.sin(th)[:, None]
    with np.errstate(divide="ignore", invalid="ignore"):
        tx = np.where(c > 0, (half - vx) / c, np.where(c < 0, (-half - vx) / c, np.inf))
        tz = np.where(sn > 0, (half - vz) / sn, np.where(sn < 0, (-half - vz) / sn, np.inf))
    edge = np.power(np.power(np.minimum(tx, 1e6), -8.0) + np.power(np.minimum(tz, 1e6), -8.0), -1 / 8.0)
    s = np.clip((rr - NEAR_M) / np.maximum(edge - NEAR_M, 1e-3), 0, 1.15)
    pad = 160
    wrap = lambda a: np.vstack([a[-pad:], a, a[:pad]])
    round_bearings = lambda a, deg: cv2.GaussianBlur(wrap(a.astype(np.float32)), (0, 0), sigmaX=1e-3, sigmaY=deg / 360 * na, borderType=cv2.BORDER_REPLICATE)[pad:-pad]
    # where each ray's land ends: the first open water met on the way out (60 m of it: two cells of the DEM), in
    # real metres. The lake side stays open: land beyond open ice, seen from the vantage, is left out.
    dq = np.exp(np.linspace(math.log(NEAR_M), math.log(RIM_KM * 1500.0), 900))[None, :]
    lat, lon = to_geo(vx + c * dq, vz + sn * dq)
    wetq = (sample(m, lat, lon) - LAKE_M) <= 0.25
    dry = np.maximum.accumulate(np.where(~wetq, dq, 0.0), axis=1)  # the last dry ground met so far
    gap = wetq & (dq - dry >= 60.0)
    shore_d = np.where(gap.any(axis=1), np.take_along_axis(dry, gap.argmax(axis=1)[:, None], axis=1)[:, 0], np.inf)[:, None]
    # A ray that runs out to the fells spends the squeeze early (squeeze()); one that ends at a shore within a few
    # hundred metres has only ice beyond it, so it keeps the first squeeze's slow start and its land runs down to
    # that shore over many metres of slab, not over two.
    fellward = round_bearings(smoothstep(math.log(300.0), math.log(3000.0), np.log(np.clip(shore_d, 1.0, 1e5))), 7.0)
    curve = fellward * squeeze(s) + (1 - fellward) * np.power(s, 1.6)
    D = rr * np.power(RIM_KM * 1000.0 / np.maximum(edge, 1.0), curve)
    span = np.gradient(D, dr, axis=1)
    # the DEM's slope (rise over run), for where the snow cannot lie
    z, lat0, lon0, dlat, dlon = m
    gy, gx = np.gradient(z, dlat * 110950.0, dlon * 111320.0 * math.cos(math.radians(SITE["lat"])))
    mg = (np.hypot(gx, gy).astype(np.float32), lat0, lon0, dlat, dlon)

    lat, lon = to_geo(vx + c * NEAR_M, vz + sn * NEAR_M)
    H0 = np.maximum(sample(m, lat, lon) - LAKE_M, 0)  # the real level each ray leaves the true-scale ground at
    # and the slab's level there (the near ground is smoothed and laid back: it is not GROUND_SCALE * H0 to the centimetre)
    cell = SIZE_M / (N - 1)
    ring = cv2.remap(near_base.astype(np.float32), ((vx + c * NEAR_M + half) / cell).astype(np.float32),
                     ((vz + sn * NEAR_M + half) / cell).astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    best = np.full((na, nr), -1e9, dtype=np.float32)
    real = np.zeros((na, nr), dtype=np.float32)
    steep = np.zeros((na, nr), dtype=np.float32)
    taps = 5
    for i in range(taps):
        f = i / (taps - 1) - 0.5
        Di = np.maximum(D + f * span * dr, 1.0)
        lat, lon = to_geo(vx + c * Di, vz + sn * Di)
        zr = sample(m, lat, lon) - LAKE_M
        zc = zr - Di * Di * (1 - 0.13) / (2 * R_EARTH)
        a = np.where(zr > 0.25, (zc - H0) * rr / Di, -1e9).astype(np.float32)
        take = a > best
        best = np.where(take, a, best)
        real = np.where(take, zr, real)
        steep = np.where(take, sample(mg, lat, lon, cv2.INTER_LINEAR), steep)
        if i == taps // 2:
            wet = zr <= 0.25
            # the near flat's level, let down to the lake only where the ray runs out to a far shore (a dip with
            # higher ground beyond it is not followed: squeezed, it would ring the true-scale ground as a moat)
            ahead = np.maximum.accumulate(zc[:, ::-1], axis=1)[:, ::-1]
            low = ring * np.clip(ahead / np.maximum(H0, 0.3), 0, 1)
    rise = np.maximum(best, 0) * FELL_RISE

    land = (D < shore_d) & ~wet
    rise = np.where(land, rise, 0)
    real = np.where(land, real, 0)
    # toward a far shore the ground runs down from the true-scale ground's edge to the ice, the whole way
    ends = np.isfinite(shore_d)
    shore_r = NEAR_M + dr * (D < shore_d).sum(axis=1, keepdims=True)
    shore_r = round_bearings(np.where(ends, shore_r, edge * 1.3), 2.0)
    fall = 1 - round_bearings(ends, 2.0) * smoothstep(NEAR_M, np.maximum(shore_r, NEAR_M + 2.0), rr)
    # the first two kilometres (birch flats, a few metres of relief) are squeezed into the band's inner half: their
    # relief would stand as rings round the true-scale ground, so there the ground only rises, smoothly, to the fells' foot
    mid = 1 - smoothstep(MID_S[0], MID_S[1], s)
    apron = cv2.GaussianBlur(wrap(rise.astype(np.float32)), (0, 0), sigmaX=APRON_M / dr, sigmaY=6.0, borderType=cv2.BORDER_REPLICATE)[pad:-pad]
    rise = rise * (1 - mid) + apron * mid
    # squeezed, a fell's faces stand far steeper along the ray than across it: no face is left steeper than
    # FACE along the ray (ground is added at its foot and behind its crest, below every sight line from the
    # vantage, so the skyline is as it was), and crests are rounded over a few centimetres
    fwd = rise.copy()
    for j in range(1, nr):
        fwd[:, j] = np.maximum(fwd[:, j], fwd[:, j - 1] - FACE * dr)
    for j in range(nr - 2, -1, -1):
        fwd[:, j] = np.maximum(fwd[:, j], fwd[:, j + 1] - FACE * dr)
    base = wrap(((low + fwd) * fall).astype(np.float32))
    base = cv2.GaussianBlur(base, (0, 0), sigmaX=CREST_M / dr, sigmaY=5.0, borderType=cv2.BORDER_REPLICATE)

    # onto the grid
    xs = np.linspace(-half, half, N, dtype=np.float32)
    X, Z = np.meshgrid(xs, xs)
    dx, dz = X - vx, Z - vz
    my = ((np.arctan2(dz, dx) / math.pi + 1) / 2 * na - 0.5 + pad).astype(np.float32)
    mx = ((np.hypot(dx, dz) - NEAR_M) / dr).astype(np.float32)
    lay = lambda a, interp=cv2.INTER_LINEAR: cv2.remap(wrap(a.astype(np.float32)) if a.shape[0] == na else a, mx, my, interp, borderMode=cv2.BORDER_REPLICATE)
    return {
        "base": lay(base), "land": lay(land.astype(np.float32)) > 0.5, "ratio": lay(rr / D),
        "real": lay(real), "steep": lay(steep),
    }


def surface(name, m, beyond=None, grid=(SIZE_M, N, (0.0, 0.0))):
    """One cut's ground on the grid. beyond: far_ground()'s fields, which stand in for the first squeeze's
    beyond the true-scale ground (the fells cut's second pass). grid: the cut's side, samples a side and origin
    (CUTS); X and Z below are the 60 m frame's metres at each of the cut's samples."""
    size, n, (ox, oz) = grid
    if name == "fells" and (size != SIZE_M or n != N or ox or oz):
        raise ValueError("the fells cut is the 60 m frame's own grid (far_ground() reads SIZE_M, N and VANTAGE)")
    half = size / 2
    cell = size / (n - 1)
    xs = np.linspace(-half, half, n, dtype=np.float32)
    X, Z = np.meshgrid(xs, xs)
    X, Z = X - np.float32(ox), Z - np.float32(oz)
    rng = np.random.default_rng(SEED)
    # the drawn fields: made on the 60 m frame's grid (so every cut draws the same ones from the same seed), read at
    # the cut's samples with wrap-around (they are periodic over that grid); the frame's own grid takes them as made
    same = size == SIZE_M and n == N and not ox and not oz
    cell0 = SIZE_M / (N - 1)
    fmx = ((X + SIZE_M / 2) / cell0).astype(np.float32)
    fmy = ((Z + SIZE_M / 2) / cell0).astype(np.float32)
    drawn = lambda a: a if same else cv2.remap(a, fmx, fmy, cv2.INTER_CUBIC, borderMode=cv2.BORDER_WRAP)
    drawn_field = lambda *k: drawn(field(rng, N, cell0, *k))
    # the wind's direction of travel in the slab's frame (angle of +x toward +z). +x faces the bearing BACK_DEG + 90
    # and +z the bearing BACK_DEG + 180 (to_geo), so a wind toward bearing b travels along (sin d, -cos d), d = b - BACK_DEG
    to_deg = WIND_FROM_DEG + 180.0
    d_to = math.radians(to_deg - BACK_DEG)
    wind_local = math.degrees(math.atan2(-math.cos(d_to), math.sin(d_to)))

    vx, vz = VANTAGE
    dx, dz = X - vx, Z - vz
    r = np.hypot(dx, dz)
    if name == "shore":
        D = r.copy()
    else:
        # distance to the slab's edge along each ray from the vantage
        with np.errstate(divide="ignore", invalid="ignore"):
            tx = np.where(dx > 0, (half - vx) / dx, np.where(dx < 0, (-half - vx) / dx, np.inf))
            tz = np.where(dz > 0, (half - vz) / dz, np.where(dz < 0, (-half - vz) / dz, np.inf))
        # a smooth minimum of the two, so the squeeze has no crease along the rays to the corners
        edge = np.power(np.power(np.minimum(tx, 1e6), -8.0) + np.power(np.minimum(tz, 1e6), -8.0), -1 / 8.0) * r
        edge = np.where(r < 1e-6, half, edge)
        s = np.clip((r - NEAR_M) / np.maximum(edge - NEAR_M, 1e-3), 0, 1.15)
        D = r * np.power(RIM_KM * 1000.0 / np.maximum(edge, 1.0), s ** 1.6)
    ratio = np.where(D > 1e-6, r / np.maximum(D, 1e-6), 1.0).astype(np.float32)

    # real ground: several samples across each cell's radial span where the squeeze is strong (the
    # largest scaled height is kept, so a ridge keeps its skyline), one where it is not
    ux = np.where(r > 1e-6, dx / np.maximum(r, 1e-6), 0)
    uz = np.where(r > 1e-6, dz / np.maximum(r, 1e-6), 0)
    best = np.full((n, n), -1e9, dtype=np.float32)
    real = np.zeros((n, n), dtype=np.float32)
    span = np.gradient(D, cell, axis=1) * ux + np.gradient(D, cell, axis=0) * uz  # real metres per slab metre
    taps = 1 if name == "shore" else 9
    # the real ground where each ray leaves the true-scale ground: the level the squeezed fells rise from
    lat0, lon0 = to_geo(vx + ux * NEAR_M, vz + uz * NEAR_M)
    H0 = np.maximum(sample(m, lat0, lon0) - LAKE_M, 0)
    for i in range(taps):
        f = 0.0 if taps == 1 else (i / (taps - 1) - 0.5)
        Di = np.maximum(D + f * span * cell, 0)
        lat, lon = to_geo(vx + ux * Di, vz + uz * Di)
        zr = sample(m, lat, lon) - LAKE_M
        drop = Di * Di * (1 - 0.13) / (2 * R_EARTH)
        sc = np.where(Di > 1e-6, r / np.maximum(Di, 1e-6), 1.0)
        # At true scale the 30 m DEM's rise (5 m across the slab) is laid back to a low flat by the shore, as
        # the cover photograph's snow field is. Beyond it, ground above that flat keeps the elevation angle it
        # has from the tree (height times slab distance over real distance); ground falling to the lake keeps
        # the flat's own scale, so the ice stays level.
        zc = zr - drop
        far = GROUND_SCALE * H0 + (zc - H0) * sc
        h = np.where(Di <= NEAR_M, GROUND_SCALE * zc, np.where(zc > H0, far, GROUND_SCALE * zc))
        h = np.where(zr > 0.25, h, 0.0).astype(np.float32)
        take = h > best
        best = np.where(take, h, best)
        real = np.where(take, zr, real)
    base = np.maximum(best, 0)

    # the DEM's own stair-steps (30 m cells seen at 0.19 m) are smoothed in the true-scale ground
    near = np.clip(1.0 - (ratio < 0.999) * 1.0, 0, 1) if name == "shore" else np.clip((ratio - 0.35) / 0.5, 0, 1)
    base = smooth(base, 2.6) * (1 - near) + smooth(base, 5.0 / cell) * near
    land = base > 0.12 * GROUND_SCALE
    land = cv2.morphologyEx(land.astype(np.uint8), cv2.MORPH_OPEN, np.ones((5, 5), np.uint8)).astype(bool)
    # slivers of far islands squeezed to a few cells are dropped
    count, labels, stats, _ = cv2.connectedComponentsWithStats(land.astype(np.uint8), connectivity=8)
    for i in range(1, count):
        if stats[i, cv2.CC_STAT_AREA] < 900:
            land[labels == i] = False
    if name == "fells":
        # the lake side stays open: land that lies beyond open ice, seen from the vantage, is left out,
        # so the fells stand only where the ground runs unbroken from the tree, and the ice reaches the cut
        c = ((vx + half) / cell, (vz + half) / cell)
        rad = int(n * 1.5)
        pol = cv2.warpPolar(land.astype(np.float32), (rad, 1440), c, rad, cv2.WARP_POLAR_LINEAR | cv2.INTER_LINEAR)
        pol = cv2.erode((pol > 0.5).astype(np.uint8), np.ones((1, 1), np.uint8))
        gap = cv2.blur((pol == 0).astype(np.float32), (9, 1)) > 0.99  # nine cells of ice in a row
        seen = (np.cumsum(gap, axis=1) == 0).astype(np.float32)
        seen = cv2.blur(seen, (1, 9)) > 0.4
        back = cv2.warpPolar(seen.astype(np.float32), (n, n), c, rad, cv2.WARP_POLAR_LINEAR | cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP)
        land &= back > 0.5
    smooth_base = base
    join = np.zeros((n, n), dtype=np.float32)
    if beyond is not None:
        # the near ground's own smooth rise runs into the squeezed ground: no step, no change of slope at the joint
        join = smoothstep(NEAR_M, NEAR_M + JOIN_M, r).astype(np.float32)
        base = base * (1 - join) + beyond["base"] * join
        land = np.where(r < NEAR_M + 0.6, land, beyond["land"])
        # (a squeezed shoreline is ragged along the rays: it is drawn as a smooth line)
        soft = smooth(land.astype(np.float32), 0.6 / cell) > 0.5
        land = np.where(r < NEAR_M + 1.5, land, soft)
        count, labels, stats, _ = cv2.connectedComponentsWithStats(land.astype(np.uint8), connectivity=8)
        for i in range(1, count):
            if stats[i, cv2.CC_STAT_AREA] < 900:
                land[labels == i] = False
        ratio = np.where(r <= NEAR_M, ratio, beyond["ratio"]).astype(np.float32)
        real = np.where(r <= NEAR_M, real, beyond["real"])
        near = np.clip((ratio - 0.35) / 0.5, 0, 1)
    base = np.where(land, base, 0.0)
    sd = signed_distance(land, cell)
    # a drawn meander on the shoreline, true-scale ground only
    wob = drawn_field(14, 14, 0) * 2.2 * near
    sd = smooth(sd + wob, 2)
    land = sd > 0

    detail = np.clip((ratio - 0.2) / 0.6, 0, 1)  # drawn relief fades where the ground is squeezed
    if beyond is not None:
        # (slowly, by distance: the snow field's drifts run on toward the fells' foot, so no line rings the true-scale ground)
        detail = np.maximum(detail, 1 - smoothstep(NEAR_M, NEAR_M + DRIFT_REACH_M, r))
    # land: the DEM's tilt under a snowpack; drifts down the wind, hummocks, a ridge of pushed ice and stones at the shore
    ramp = np.clip(sd / 3.0, 0, 1)
    # (the far shore, squeezed, is a line: its ground comes out of the ice slowly, so it is a low shore and no kerb)
    width = 3.0 + (FAR_SHORE_M - 3.0) * smoothstep(NEAR_M, NEAR_M + 5.0, r)
    rise = ramp * (1 - join) + smoothstep(0.0, width, sd) * join
    ground = np.where(land, base * rise + 0.18 * ramp, 0.0)
    drifts = drawn_field(22, 7, wind_local) * 0.20 + drawn_field(9, 3.2, wind_local) * 0.09
    # (low: under the aurora a field of round bumps a few metres across reads as cloth from above; the wind's long drifts carry the forms)
    hummock = np.maximum(drawn_field(2.6, 2.6, 0), -0.3) * 0.028
    # the shore's pushed ice: low, and it comes and goes along the shore (a level even ridge reads as a kerb)
    along = np.clip(drawn_field(11, 11, 0) * 0.9 + 0.35, 0, 1)
    ridge = np.exp(-((sd - 1.4) / 1.1) ** 2) * (0.07 + 0.2 * along) * (1 + 0.5 * drawn_field(2.5, 2.5, 0))
    # the shore's ridge belongs to the true-scale shore only: squeezed, it ringed the far lake's edge
    snow_land = (drifts + hummock) * detail + ridge * np.clip((ratio - 0.85) / 0.1, 0, 1)
    # the wind's hollow round the pine's foot, and the low drift in its lee
    tr = np.hypot(X - vx, Z - vz)
    cw, sw = math.cos(math.radians(wind_local)), math.sin(math.radians(wind_local))
    lee = (X - vx) * cw + (Z - vz) * sw
    cross = -(X - vx) * sw + (Z - vz) * cw
    well = -0.22 * np.exp(-(tr / 1.3) ** 2) + 0.16 * np.exp(-((lee - 3.2) / 2.6) ** 2 - (cross / 1.2) ** 2)
    top_land = ground + snow_land + well

    # ice: level, with wind-packed snow in long low dunes and bare ice between them
    dune = drawn_field(26, 6, wind_local) * 0.7 + drawn_field(8, 2.4, wind_local) * 0.45
    shore_snow = np.exp(-np.clip(-sd, 0, None) / 5.0)  # snow gathers against the shore
    depth = np.clip(dune * 0.045 + 0.012 + shore_snow * 0.10, 0, None) * np.clip(detail + 0.35, 0, 1)
    depth = np.where(depth < 0.012, 0.0, depth - 0.012)
    top_ice = depth

    blend = np.clip(sd / 1.2 + 0.5, 0, 1)
    top = (top_land * blend + top_ice * (1 - blend)).astype(np.float32)
    top = np.where(land, np.maximum(top, 0.02), top)
    snow = np.where(land, 0.45 + snow_land, depth)
    if beyond is not None:
        # on the fells the pack thins where the real slope is too steep to hold it (rock shows there)
        snow = np.where(land, snow * (1 - 0.8 * join * smoothstep(0.38, 0.72, beyond["steep"])), snow)
    return {"top": top.astype(np.float32), "land": land, "sd": sd, "ratio": ratio, "real": real, "snow": snow,
            "wind_local": wind_local, "r": r, "base": smooth_base}


def cut(name, m, bin_dir=BIN_OUT):
    kind, bin_name, size, n, (ox, oz) = CUTS[name]
    g = surface(kind, m, grid=(size, n, (ox, oz)))
    if kind == "fells":
        # the true-scale ground stays the first squeeze's, to the last cell; the second pass takes over within a metre
        b = surface(kind, m, far_ground(m, g["base"]))
        w = smoothstep(NEAR_M, NEAR_M + 1.0, g["r"])
        for key in ("top", "sd", "ratio", "real", "snow"):
            g[key] = g[key] * (1 - w) + b[key] * w
        g["land"] = np.where(w < 0.5, g["land"], b["land"])
    top, land, sd, ratio, real, snow, wind_local = (g[key] for key in ("top", "land", "sd", "ratio", "real", "snow", "wind_local"))
    # the pine on this cut's slab, and the slab's centre on the ground (the 60 m frame's SITE, moved with it)
    vx, vz = VANTAGE[0] + ox, VANTAGE[1] + oz
    lat, lon = to_geo(-ox, -oz)
    site = SITE if not ox and not oz else {
        "lat": round(lat, 7), "lon": round(lon, 7),
        "basis": f"the 60 m cut's centre ({SITE['lat']} N {SITE['lon']} E; {SITE['basis']}) moved {abs(ox):g} m to the slab's left and {abs(oz):g} m to its front, with the slab",
    }
    top = top.astype(np.float32)

    lo, hi = float(top.min()) - 0.01, float(top.max()) + 0.01
    h16 = np.round((top - lo) / (hi - lo) * 65535).astype("<u2")
    meta = np.zeros((n, n, 4), dtype=np.uint8)
    meta[..., 0] = np.clip(sd / 32.0 * 127 + 128, 0, 255)
    meta[..., 1] = np.clip(np.sqrt(ratio) * 255, 0, 255)
    meta[..., 2] = np.clip(np.sqrt(np.clip(real, 0, REAL_MAX_M) / REAL_MAX_M) * 255, 0, 255)
    meta[..., 3] = np.clip(snow / 1.0 * 255, 0, 255)

    OUT.mkdir(parents=True, exist_ok=True)
    bin_dir.mkdir(parents=True, exist_ok=True)
    (bin_dir / f"{bin_name}.bin").write_bytes(h16.tobytes() + meta.tobytes())
    doc = {
        "$comment": "Written by pipeline/island_abisko.py; do not edit by hand.",
        "cut": name, "bin": f"{bin_name}.bin", "n": n, "size_m": size, "min_m": round(lo, 4), "max_m": round(hi, 4),
        "lake_m": LAKE_M, "site": site, "back_deg": BACK_DEG, "vantage": {"x": vx, "z": vz},
        "origin": {"x": ox, "z": oz, "about": "where the 60 m cut's centre lies on this slab (x here = x there + origin x): what is drawn by place (drifts, the lake's snow) is laid in that frame, so it keeps its ground in every cut"},
        "near_m": NEAR_M if kind == "fells" else None, "rim_km": RIM_KM if kind == "fells" else None,
        "real_max_m": REAL_MAX_M, "wind_from_deg": WIND_FROM_DEG, "wind_local_deg": round(wind_local, 2),
        "ice_share": round(float((~land).mean()), 3),
        "layout": "u16le height n*n, then rgba8 n*n: shore distance (x/32 m*127+128), sqrt scale, sqrt real elevation/real_max_m, snow depth m",
        "drawn": DRAWN if kind == "shore" else DRAWN + FELLS_DRAWN,
        "dataset": {
            "name": "Copernicus DEM GLO-30 Public (COP-DEM_GLO-30-DGED)",
            "tiles": ["Copernicus_DSM_COG_10_N68_00_E018_00_DEM", "Copernicus_DSM_COG_10_N68_00_E019_00_DEM"],
            "licence": "Copernicus DEM licence: GLO-30 is available worldwide free of charge to the general public",
            "notice": "produced using Copernicus WorldDEM-30 (c) DLR e.V. 2010-2014 and (c) Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved",
        },
    }
    (OUT / f"{name}.json").write_text(json.dumps(doc, indent=1) + "\n", encoding="utf-8")
    return top, land, doc


def preview(top, land, path, size_m):
    gy, gx = np.gradient(top, size_m / (top.shape[0] - 1))
    lx, ly, lz = -0.5, 0.45, -0.74
    nrm = np.sqrt(gx * gx + gy * gy + 1)
    shade = np.clip((-gx * lx + ly - gy * lz) / nrm, 0, 1)
    img = np.dstack([shade * 255] * 3).astype(np.uint8)
    img[~land] = (img[~land] * 0.5 + np.array([70, 50, 20]) * 0.5).astype(np.uint8)
    cv2.imwrite(str(path), cv2.resize(img, (1026, 1026), interpolation=cv2.INTER_AREA))


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--preview")
    from . import island_abisko_grow as grow

    ap.add_argument("--cuts", default=",".join(list(CUTS) + list(grow.GROW)), help="which cuts, comma-separated (default all)")
    ap.add_argument("--bin-dir", default=str(BIN_OUT), help="where the rasters go (default the site's public folder)")
    ap.add_argument("--debug-dir", help="the grown cuts' working arrays (.npz), for the checks")
    args = ap.parse_args()
    m = mosaic()
    names = args.cuts.split(",")
    for name in names:
        if name in grow.GROW:
            continue
        top, land, doc = cut(name, m, Path(args.bin_dir))
        print(name, doc["bin"], doc["size_m"], "m,", doc["n"], "a side; height", doc["min_m"], "to", doc["max_m"], "m; ice share", doc["ice_share"])
        if args.preview:
            preview(top, land, Path(args.preview) / f"cut-{name}.png", doc["size_m"])
    # the grown cuts (round four): the 66 m cut as an inset, in shore and lake hundreds of metres across
    grown = [name for name in names if name in grow.GROW]
    if grown:
        for doc in grow.run(grown, m, Path(args.bin_dir), Path(args.debug_dir) if args.debug_dir else None):
            print(doc["cut"], doc["band"]["bin"], doc["lake"]["bin"], doc["size_m"], "m; band rects", len(doc["band"]["rects"]),
                  "; height", doc["band"]["min_m"], "to", doc["band"]["max_m"], "m; ice share", doc["ice_share"])
