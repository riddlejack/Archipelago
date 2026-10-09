"""Sand to sea island: the Tinfou-sized cut (layout `t`), composed for pipeline/island_sand_to_sea.py's bake.

    pipeline/.venv/bin/python -m pipeline.island_sand_to_sea_tinfou measure
        offline: prints what the Sentinel-2 image says about the real dune patch (its outline, the ridges' spacing
        and trend) and how it sits in the slab

The slab is about 1.4 x 0.72 km, one north as every layout (+x is true bearing 45). Along x:
  - the erg: the real Tinfou dune patch at its true size and in its true orientation, placed so his phone's fix on
    the dune photographs lands at a stated place. Its outline is traced by eye from the Sentinel-2 true-colour image
    of 2 April 2025 (10 m; the day before his frames), and the ridges' spacing and trend are measured from the same
    image inside that outline (the power spectrum between 22 and 150 m, at every bake). Open data cannot resolve
    where each ridge stands: the ridges are drawn at the measured spacing and trend, sinuous and broken, as linked
    crescents (barchanoid) whose slip faces face down the recorded wind of 16:43 (from 219 degrees). The one bigger
    dune of the Copernicus 30 m model (12 to 14 m or more) stands where it is. Low domes round the judging vantage,
    after his frames (DSC_5104 to 5106). Flat hamada with gravel round the patch; thin sand sheets leave it downwind.
  - the middle, after his Atlas frame (morocco-20250403-006): green terraces stepping down a valley floor with a
    stream, from the slab's back edge to a beach in a cove at the front, where the erg's sand meets the sea. The
    west bank is a low gravel slope up to the hamada (no plateau cliff); the east side rises steeply as eroded hills
    to the cape's shoulder at the cut, cut by a graded drainage.
  - the cape: Cap de Formentor from Spain's 2024 50 cm survey, measured and unwarped, from 150 m behind his hill to
    the tip, with sea round it on three sides (pipeline/island_sand_to_sea_cape.py).
"""

import argparse
import math
import sys
import time

import cv2
import numpy as np

from . import paths
from .terrain import metres_per_degree

CACHE = paths.PIPELINE_DIR / "terrain_cache" / "island-sand-to-sea"
S2_FILE = "tinfou/s2-20250402-tci-crop.tif"
S2 = {
    "dataset": "Sentinel-2 L2A true colour (TCI), S2B_30RTU_20250402, 10 m, cropped to 3 km round the patch",
    "url": "https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs/30/R/TU/2025/4/S2B_30RTU_20250402_0_L2A/TCI.tif",
    "licence": "Copernicus Sentinel data 2025 (free, full and open; Regulation (EU) No 1159/2013)",
}
GLO30_FILE = "tinfou/glo30-tinfou.tif"
GLO30 = {
    "dataset": "Copernicus DEM GLO-30 (1 arc-second), tile N30 W006",
    "url": "https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_N30_00_W006_00_DEM/",
    "licence": "Copernicus DEM licence (free; produced using Copernicus WorldDEM-30, DLR 2010-2014 and Airbus 2014-2018)",
}
# The patch's outline, traced by eye from the S2 image (UTM 30N metres, EPSG:32630), clockwise from the north-west.
PATCH_UTM30 = [(249256, 3348757), (249348, 3348791), (249448, 3348799), (249548, 3348782), (249631, 3348749),
               (249706, 3348691), (249756, 3348616), (249789, 3348532), (249806, 3348432), (249831, 3348316),
               (249914, 3348232), (249931, 3348132), (249906, 3348032), (249848, 3347946), (249748, 3347941),
               (249698, 3348016), (249664, 3348132), (249623, 3348216), (249548, 3348282), (249481, 3348357),
               (249406, 3348432), (249339, 3348507), (249289, 3348591), (249256, 3348674)]
FIX = (30.24, -5.60)                 # his phone's fix on the dune frames (as the bake's DUNES)
BIG_DUNE = {"lat": 30.2400, "lon": -5.6003, "height": 15.0, "across": 150.0, "along": 120.0,
            "says": "the one bump of the Copernicus 30 m model over the patch, about 12 to 14 m and 150 x 120 m; "
                    "a 30 m model under-reads a crest, so it stands 15 m here"}
REPOSE = 32.0                        # degrees: true repose, on the big dune's upper slip face only
RIDGE_H = 0.085                      # a ridge's height as a share of its spacing (4.7 m at 55 m)
DOMES_R = 95.0                       # metres round the judging vantage where the dunes are low domes
# The forms, after his frames (DSC_5104 to 5107): soft bodies, not crisp crescents. Below a rounded brink a lee's slope
# rises to its steepest and then eases out over a broad apron into the hollow (a bell in the slope, short above its
# steepest, long below), so the low sun (24.9 degrees up, 43 degrees off the lees' fall line) grades across it instead
# of stopping at a line.
LEE_DEG = (16.0, 27.0)               # a ridge's steepest lee: a low one's (2 m), a tall one's (8 m and over)
LEE_SHAPE = (1.5, 3.0)               # the bell: its steepest point below the brink, and its apron's length, in units of
                                     # the brink's rounding (which is the dune's height over its steepest slope)
BIG_SHAPE = (1.15, 2.4)              # the big dune's: repose on its upper slip face, then its own apron
DOME_LEE = 24.0                      # the low domes' steepest lee, round the judging vantage
BACK_DEG = 11.0                      # no windward back steeper than this at its steepest
SWELL = (0.18, 0.24)                 # swells and hollows on the bodies, at 12 to 25 m and at 35 to 55 m: shares of the
                                     # dune's height
ROUND = 1.6                          # metres: the wind's last rounding of everything (a Gaussian's sigma)
HAMADA = (4.5, 20.0, 1.25)           # the hamada's height: at the front, its rise to the back, the curve
VALLEY_Y = (2.2, 19.0)               # the valley floor at the cove's head and at the slab's back edge
TERRACE = (24.0, 40.0)               # metres between terrace risers along the valley, least and most
REAL_IN = 0.82                       # the hillside's t from which the measured ground is faded in (layouts a, b: 0.72)


def _smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3 - 2 * t)


# --- what Sentinel-2 says ---------------------------------------------------------------------


def make_s2_crop(src, dst, half=1500.0):
    """Crop the scene's TCI to 3 km round the patch (kept small enough for git)."""
    import rasterio
    from rasterio.windows import from_bounds
    from pyproj import Transformer
    cx, cy = Transformer.from_crs(4326, 32630, always_xy=True).transform(-5.6016, 30.2411)
    with rasterio.open(src) as d:
        win = from_bounds(cx - half, cy - half, cx + half, cy + half, d.transform)
        a = d.read(window=win)
        prof = d.profile.copy()
        prof.update(width=a.shape[2], height=a.shape[1], transform=d.window_transform(win), compress="deflate", tiled=False)
        prof.pop("blockxsize", None)
        prof.pop("blockysize", None)
    with rasterio.open(dst, "w", **prof) as o:
        o.write(a)


def measure_ridges(log=print):
    """The ridges inside the traced outline: power-weighted wavelength and the wave vector's bearing, from the S2
    image's high-passed brightness (22 to 150 m), and the peak's. Also the outline's area."""
    import rasterio
    with rasterio.open(CACHE / S2_FILE) as d:
        a = d.read().astype(np.float32)
        tr = d.transform
    g = a.mean(0)
    P = np.array(PATCH_UTM30, np.float64)
    m = np.zeros(g.shape, np.uint8)
    pts = np.round(np.stack([(P[:, 0] - tr.c) / tr.a, (tr.f - P[:, 1]) / -tr.e], 1) * 16).astype(np.int32)
    cv2.fillPoly(m, [pts], 1, shift=4)
    hp = g - cv2.GaussianBlur(g, (0, 0), 6)
    pin = cv2.erode(m, np.ones((3, 3), np.uint8)).astype(bool)
    ys, xs = np.nonzero(pin)
    y0, y1, x0, x1 = ys.min(), ys.max(), xs.min(), xs.max()
    sub = np.where(pin, hp, 0)[y0:y1 + 1, x0:x1 + 1]
    sub = sub - sub[pin[y0:y1 + 1, x0:x1 + 1]].mean() * pin[y0:y1 + 1, x0:x1 + 1]
    N = 512
    F = np.abs(np.fft.fftshift(np.fft.fft2(sub, s=(N, N)))) ** 2
    f = np.fft.fftshift(np.fft.fftfreq(N, tr.a))
    FX, FY = np.meshgrid(f, f)
    fr = np.hypot(FX, FY)
    band = (fr > 1 / 150) & (fr < 1 / 22)
    w = np.where(band, F, 0)
    bear = np.degrees(np.arctan2(FX, -FY)) % 180
    th = np.radians(2 * bear)
    mean_b = (np.degrees(np.arctan2((w * np.sin(th)).sum(), (w * np.cos(th)).sum())) / 2) % 180
    lam = float((w / np.maximum(fr, 1e-9)).sum() / w.sum())
    j, i = np.unravel_index(int(w.argmax()), w.shape)
    out = {"wavelength": round(lam, 1), "waveBearing": round(float(mean_b), 1), "crestTrend": round(float((mean_b + 90) % 180), 1),
           "peakWavelength": round(float(1 / fr[j, i]), 1), "peakWaveBearing": round(float(bear[j, i]), 1),
           "outlineAreaM2": int(m.sum() * tr.a * tr.a)}
    log(f"tinfou: ridges inside the outline {lam:.1f} m apart (power-weighted; peak {out['peakWavelength']} m), wave vector "
        f"bearing {mean_b:.1f} (peak {out['peakWaveBearing']}), crests trending {out['crestTrend']}; outline {out['outlineAreaM2']} m2")
    return out


# --- the erg ----------------------------------------------------------------------------------


class Place:
    """Tinfou on the slab: true metres and true bearings about his fix, which sits at (x0, z0) in slab metres."""

    def __init__(self, x0, z0):
        self.x0, self.z0 = x0, z0
        self.mlon, self.mlat = metres_per_degree(FIX[0])
        b = math.radians(45.0)
        self.xe, self.xn, self.ze, self.zn = math.sin(b), math.cos(b), -math.cos(b), math.sin(b)

    def from_lonlat(self, lat, lon):
        e, n = (np.asarray(lon) - FIX[1]) * self.mlon, (np.asarray(lat) - FIX[0]) * self.mlat
        return self.x0 + e * self.xe + n * self.xn, self.z0 + e * self.ze + n * self.zn

    def outline(self):
        from pyproj import Transformer
        t = Transformer.from_crs(32630, 4326, always_xy=True)
        lon, lat = t.transform(np.array([p[0] for p in PATCH_UTM30], float), np.array([p[1] for p in PATCH_UTM30], float))
        x, z = self.from_lonlat(lat, lon)
        return np.stack([x, z], 1)


def bearing_vec(bearing):
    """A true bearing as a unit (x, z) in slab axes."""
    b = math.radians(bearing - 45.0)
    return np.array([math.cos(b), -math.sin(b)])


_TABLE = None


def back_table(n=512):
    """A dune's windward back from its toe (0) to its brink (1), after his frames: a hollow toe, a short straight run
    and a long convex crest that rounds over into the lee (its slope falls to a fifth of its steepest at the brink),
    so a back is a dome to the low sun, not a plane. Returns (t, height 0..1, steepest slope as a multiple of height
    over length)."""
    from pipeline.island_sand_to_sea import smoothstep
    t = np.linspace(0, 1, n)
    slope = smoothstep(0.0, 0.32, t) * (1 - 0.8 * smoothstep(0.4, 1.0, t))
    s = np.concatenate([[0], np.cumsum((slope[1:] + slope[:-1]) / 2)]) / (n - 1)
    return t, s / s[-1], float(slope.max() / s[-1])


def stoss(t):
    """The windward side from its toe (0) to the brink (1) (back_table)."""
    global _TABLE
    if _TABLE is None:
        _TABLE = back_table()
    tt, ss, _ = _TABLE
    return np.interp(np.clip(t, 0, 1).ravel(), tt, ss).reshape(np.shape(t))


def stoss_steep():
    """The windward table's steepest slope, as a multiple of height over length."""
    stoss(0.5)
    return _TABLE[2]


def lee_table(shape, n=4096):
    """A lee's fall below its brink, from its slope: a bell over x (x in units of the brink's rounding w), its peak at
    x0, a Gaussian of width 1 above the peak and of width r below it (the apron). Returns (x, fall 0..1 at x, the
    fall's whole as a multiple of the peak slope times w, and x where 98 percent of the fall is done). A lee of height
    H and steepest slope tan(theta) has w = H / (tan(theta) * whole)."""
    x0, r = shape
    x = np.linspace(0.0, x0 + 4.5 * r, n)
    s = np.where(x < x0, np.exp(-(x - x0) ** 2), np.exp(-((x - x0) / r) ** 2))
    d = np.concatenate([[0.0], np.cumsum((s[1:] + s[:-1]) * 0.5 * (x[1] - x[0]))])
    whole = float(d[-1])
    fall = d / whole
    return x, fall, whole, float(x[np.searchsorted(fall, 0.98)])


def lee_fall(d, H, tan_lee, table):
    """Height under a brink of height H at d metres down the lee (d >= 0), for a lee of steepest slope tan_lee."""
    x, fall, whole, _ = table
    w = np.maximum(H, 0.05) / (tan_lee * whole)
    return H * (1 - np.interp((np.maximum(d, 0) / w).ravel(), x, fall).reshape(np.shape(d)))


def smax(a, b, k):
    """A soft maximum: the higher of two surfaces, their meeting (a hollow's floor) rounded over about k metres."""
    h = np.clip(0.5 + 0.5 * (a - b) / k, 0, 1)
    return b + (a - b) * h + k * h * (1 - h)


def ridge_field(X, Z, inside_d, wind, ridges, rng, jx, jz, big):
    """The patch's sand over the hamada, metres: linked crescents at the measured spacing and trend.

    X, Z     slab metres of the grid
    inside_d metres inside the traced outline (negative outside)
    wind     unit (x, z) the wind blows toward
    ridges   the measurement (wavelength, waveBearing)
    (jx, jz) the judging vantage: low domes round it
    big      the big dune: its slab x, z, height, size"""
    lam0 = float(ridges["wavelength"])
    kb = float(ridges["waveBearing"])
    k = bearing_vec(kb)
    if k @ wind < 0:
        k = -k                           # the wave vector points down the wind: slip faces on its far side
    s_hat = np.array([-k[1], k[0]])
    n = X * k[0] + Z * k[1]
    s = X * s_hat[0] + Z * s_hat[1]
    from pipeline.island_sand_to_sea import value_noise
    # the spacing wanders 40 to 65 m over a few hundred metres; the crests wander a third of a spacing sideways
    lam = lam0 * (0.84 + 0.34 * value_noise(rng, s, n, 320, 260))
    # the crests wander: a slow bend of the trend over a few hundred metres (up to some 15 degrees), a sideways
    # wander of half a spacing, and a small kink
    warp = ((value_noise(rng, s, n, 420, 600) - 0.5) * 2.2 * lam0 + (value_noise(rng, s, n, 170, 120) - 0.5) * 1.1 * lam0
            + (value_noise(rng, s, n, 55, 40) - 0.5) * 0.3 * lam0)
    # linked crescents: along each crest the middle of a crescent stands upwind of its horns. The crescents' axis is
    # the recorded wind's, not the ridge's normal: the pattern slides along the crest as it goes down the wind.
    dw = math.atan2(wind[1], wind[0]) - math.atan2(k[1], k[0])
    dw = (dw + math.pi) % (2 * math.pi) - math.pi
    slide = math.tan(dw)
    P = lam0 * (1.3 + 1.3 * value_noise(rng, s, n, 300, 200))
    ph = (s - n * slide) / P + n / lam0 * 0.618
    fr = ph - np.floor(ph)
    # (the crescents' links rounded: a sine, not a cusp, so neighbouring crescents run into each other softly)
    arch = np.sin(np.pi * fr) ** 1.3
    bulge = 0.34 * lam0 * arch * (0.6 + 0.8 * value_noise(rng, s, n, 200, 150))
    u = (n - warp + bulge) / lam
    kid = np.floor(u)
    f = u - kid                          # 0 at a brink, rising down the wind to the next brink at 1

    # one lattice of noise per ridge, fixed for the whole field, so a ridge has the same height seen from its lee and
    # from its back (its brink is one line)
    smin_, smax_ = float(s.min()) - 400, float(s.max()) + 400
    kmin_, kmax_ = int(np.floor(u.min())) - 2, int(np.ceil(u.max())) + 3
    lat_a = rng.random((kmax_ - kmin_ + 1, int((smax_ - smin_) / 90) + 4)).astype(np.float32)
    lat_b = rng.random((kmax_ - kmin_ + 1, int((smax_ - smin_) / 230) + 4)).astype(np.float32)
    # domes and saddles along each crest, 30 to 60 m apart
    lat_c = rng.random((kmax_ - kmin_ + 1, int((smax_ - smin_) / 38) + 4)).astype(np.float32)

    def lattice(lat, cell, kk):
        cc = ((s - smin_) / cell).astype(np.float32)
        rr_ = (kk - kmin_).astype(np.float32)
        return np.clip(cv2.remap(lat, cc, rr_, cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT), 0, 1)

    def height(kk):
        # each ridge breaks into stretches along its length, lower at the horns and near the outline, rising and
        # falling into domes and saddles between
        brk = _smooth(0.1, 0.38, lattice(lat_a, 90.0, kk))
        horn = 0.55 + 0.45 * arch ** 0.6
        edge = _smooth(0, 70, inside_d)
        dome = 0.7 + 0.6 * lattice(lat_c, 38.0, kk)
        return RIDGE_H * lam * brk * horn * dome * (0.45 + 0.55 * edge) * (0.72 + 0.56 * lattice(lat_b, 230.0, kk))

    step = float(X[0, 1] - X[0, 0])
    # the low domes round the judging vantage (his frames): the same ridges, lower, with soft lees
    dj = np.hypot(X - jx, Z - jz)
    wd = _smooth(DOMES_R, DOMES_R * 0.4, dj)
    Hk, Hn = height(kid), height(kid + 1)   # the ridge whose lee this is, and the one whose back rises ahead
    Hk, Hn = Hk * (1 - 0.15 * wd), Hn * (1 - 0.15 * wd)
    # the lee: a rounded brink, its steepest a third of the way down, a broad apron into the hollow; taller ridges
    # stand steeper, none at repose
    lee_t = lee_table(LEE_SHAPE)
    deg = LEE_DEG[0] + (LEE_DEG[1] - LEE_DEG[0]) * _smooth(2.0, 8.0, Hk)
    tan_lee = np.tan(np.radians(deg + (DOME_LEE - deg) * wd))
    d_lee = f * lam                          # metres down the lee from this ridge's brink (along the wave vector)
    lee = lee_fall(d_lee, Hk, tan_lee, lee_t)
    apron = lee_t[3] * np.maximum(Hk, 0.05) / (tan_lee * lee_t[2])   # where the lee's apron runs out
    # the next ridge's back rises from about where this lee's apron runs out (sooner if it must, so no back is steeper
    # than BACK_DEG), with a hollow toe, a straight back and a rounding crest
    e = (1 - f) * lam                        # metres upwind of the next brink
    toe = np.clip(apron * 0.8 / lam + 0.08 * (value_noise(rng, s, n, 90, 70) - 0.5), 0.12, 0.6)
    back_len = np.maximum(lam * (1 - toe), Hn * stoss_steep() / math.tan(math.radians(BACK_DEG)))
    back = Hn * stoss(1 - e / back_len)
    y = np.maximum(smax(lee, back, 0.9), 0)
    # swells and hollows on the bodies, lying mostly across the wind (crest-parallel), as large as the dune is tall;
    # stronger on the low domes
    body = cv2.GaussianBlur(np.maximum(Hk, Hn).astype(np.float32), (0, 0), 12.0 / step)
    sw = (SWELL[0] * (value_noise(rng, s, n, 30, 15) - 0.5) * 2.4 + SWELL[1] * (value_noise(rng, s, n, 62, 40) - 0.5) * 2.4)
    y = np.maximum(y + body * sw * (1 + 1.0 * wd), 0)
    # the patch is sand all through: a sheet a metre or so thick lies between the ridges and thins out at the outline
    y = (y + 1.1 * _smooth(0.2, 0.8, value_noise(rng, s, n, 80, 60)) + 0.5) * _smooth(-25, 25, inside_d)
    # the big dune: a crescent 15 m high, its slip face down the wind, horns forward; repose on its upper slip face
    # only, below a rounded brink, then a broad apron
    a = (X - big["x"]) * wind[0] + (Z - big["z"]) * wind[1]
    b = -(X - big["x"]) * wind[1] + (Z - big["z"]) * wind[0]
    half = big["across"] / 2
    q = np.clip(b / half, -1, 1)
    aq = np.abs(q)
    crest = 0.28 * big["along"] * (aq ** 1.7 - 0.25)
    H = big["height"] * (1 - aq ** 2.0) ** 1.2
    back_l = big["along"] * 0.78
    tb = 1 + (a - crest) / back_l
    tan_big = np.tan(np.radians(LEE_DEG[1] + (REPOSE - LEE_DEG[1]) * _smooth(6.0, 12.0, H)))
    yb = np.where(tb <= 1, H * stoss(tb), lee_fall(a - crest, H, tan_big, lee_table(BIG_SHAPE)))
    yb = np.where(aq < 1, np.maximum(yb, 0), 0)
    out = (y ** 4 + yb ** 4) ** 0.25
    # the wind's last rounding
    out = cv2.GaussianBlur(out.astype(np.float32), (0, 0), ROUND / step)
    return out.astype(np.float32), {"wave": k.tolist(), "crest": s_hat.tolist(), "slide": round(slide, 3), "obliqueDeg": round(math.degrees(dw), 1),
                                    "leeDeg": list(LEE_DEG), "bigLeeDeg": REPOSE, "domeLeeDeg": DOME_LEE}


def find_judging(h, sand, xf, zf, x0, z0, radius, bearing, eye=1.7, step=4.0, log=print):
    """The judging vantage, as night one's was found on layout a: a spot within `radius` of (x0, z0) from which,
    looking along `bearing` with an eye 1.7 m up, the skyline is a dune's crest 60 to 170 m off standing 1.5 to 5
    degrees over the eye, with a hollow in front (the near ground falling away under the eye, 2.5 degrees under it
    within 40 m, so the lens looks over it into the hollow and the lee beyond) and nothing nearer standing in the way:
    DSC_5106's composition. Returns (x, z, score, what it sees)."""
    from pipeline.island_sand_to_sea import sample_h
    d = bearing_vec(bearing)
    ds_ = np.arange(4.0, 260.0, 2.0)
    best = None
    for zz in np.arange(z0 - radius, z0 + radius + 1, step):
        for xx in np.arange(x0 - radius, x0 + radius + 1, step):
            if math.hypot(xx - x0, zz - z0) > radius or not (5 < xx < xf[-1] - 5 and 5 < zz < zf[-1] - 5):
                continue
            px, pz = xx + d[0] * ds_, zz + d[1] * ds_
            inside = (px >= 0) & (pz >= 0) & (px <= xf[-1]) & (pz <= zf[-1])
            n_in = int(np.argmin(inside)) if not inside.all() else len(ds_)
            if n_in < 60:                       # (at least 120 m of the slab to look across; the void beyond)
                continue
            px, pz = px[:n_in], pz[:n_in]
            dd = ds_[:n_in]
            # he stood on sand, and sand lies all the way to the crest
            if float(sample_h(sand, xx, zz)) < 0.6 or float(np.min(sample_h(sand, px[dd < 60], pz[dd < 60]))) < 0.3:
                continue
            y0 = float(sample_h(h, xx, zz)) + eye
            p = sample_h(h, px, pz)
            ang = np.degrees(np.arctan2(p - y0, dd))
            k = int(np.argmax(ang))
            sky, dsky = float(ang[k]), float(dd[k])
            near = ang[dd < 40]
            front = float(np.max(ang[dd < 0.55 * dsky])) if dsky > 20 else 99
            sc = (-abs(sky - 2.5) - 0.02 * abs(dsky - 110) - 1.5 * max(0.0, front - (sky - 1.5))
                  - 2.0 * max(0.0, float(near.max()) + 2.5) - 0.005 * math.hypot(xx - x0, zz - z0))
            if 50 <= dsky <= 200 and (best is None or sc > best[2]):
                best = (float(xx), float(zz), sc, {"skylineDeg": round(sky, 2), "skylineM": dsky, "nearestDeg": round(float(near.max()), 2)})
    if best is None:
        return x0, z0, None, {}
    log(f"tinfou: judging vantage x {best[0]:.0f} z {best[1]:.0f}: skyline {best[3]['skylineDeg']} degrees at {best[3]['skylineM']:.0f} m")
    return best


# --- the composition --------------------------------------------------------------------------


def compose_t(cape, osm, rec, shift=(0.0, 0.0), log=print):
    """Everything about layout t's ground on the fine grid, as compose() returns it for layouts a and b."""
    from pipeline import island_sand_to_sea as S
    from pipeline import island_sand_to_sea_cape as C
    lid = "t"
    lay = S.LAYOUTS[lid]
    fr = S.Frame(lay)
    L, W = lay["L"], lay["W"]
    FINE, CELL = S.FINE, S.CELL
    smooth = S.smoothstep
    rng = np.random.default_rng(S.SEED + ord(lid))
    xc = fr.xv - lay["behind"]
    x1, z1 = np.arange(0, L + CELL / 2, CELL), np.arange(0, W + CELL / 2, CELL)
    xf, zf = np.arange(0, L + FINE / 2, FINE), np.arange(0, W + FINE / 2, FINE)
    X1, Z1 = np.meshgrid(x1.astype(np.float32), z1.astype(np.float32))
    t0 = time.time()

    # The measured ground; the sea round the cape.
    real, real_land = cape.sample(fr, xf, zf)
    true_cols = xf >= xc
    land_true = real_land[:, true_cols]
    lz, lx = zf[land_true.any(axis=1)], xf[true_cols][land_true.any(axis=0)]
    near_tip = real_land[:, xf >= fr.xv + 150]
    tz = zf[near_tip.any(axis=1)]
    margins = {"front": float(lz.min()), "back": float(W - lz.max()), "tip": float(L - lx.max()),
               "frontPastHisHill": float(tz.min()) if len(tz) else None}
    log(f"{lid}: cape from x = {xc:.0f}; sea beyond the tip {margins['tip']:.0f} m, behind {margins['back']:.0f} m, in front "
        f"{margins['front']:.0f} m at the cut and {margins['frontPastHisHill']:.0f} m from 150 m past his hill")
    if margins["tip"] < 60 or margins["back"] < 50:
        raise S.IslandError(f"layout {lid}: too little sea round the cape: {margins}")
    real_land1 = real_land[::2, ::2]
    real_sharp = np.where(real_land, np.maximum(real, 0.3), -6.0).astype(np.float32)

    # The valley: its line from the cove's head (front) to the back edge, its floor's half width.
    vl = S.catmull(lay["valley"], per=30)
    order = np.argsort(vl[:, 1])
    zmouth = float(lay["valley"][0][1])
    xv = S._blur1(np.interp(z1, vl[order, 1], vl[order, 0]), 7.0).astype(np.float32)
    d1 = np.gradient(xv, CELL)
    nk = int(W / 110) + 3
    half = 27.0 + 18.0 * np.interp(z1, np.linspace(0, W, nk), rng.random(nk))
    half = half - 9.0 * _smooth(W - 200, W, z1) + 8.0 * _smooth(zmouth + 90, zmouth, z1)
    half = S._blur1(half, 9.0).astype(np.float32)
    dv = ((X1 - xv[:, None]) / np.sqrt(1 + d1[:, None] ** 2)).astype(np.float32)   # metres east of the line
    hv = np.repeat(half[:, None], len(x1), 1)
    off = np.abs(dv) - hv                                                    # metres outside the floor
    along = np.clip((Z1 - zmouth) / (W - zmouth), 0, 1)
    yline = (VALLEY_Y[0] + (VALLEY_Y[1] - VALLEY_Y[0]) * along ** 1.1).astype(np.float32)
    # terraces: level fields stepping down the valley, risers 0.5 to 1.8 m
    zr = [zmouth + rng.uniform(10, 18)]
    while zr[-1] < W + 40:
        zr.append(zr[-1] + rng.uniform(*TERRACE))
    zr = np.array(zr)
    ylev = VALLEY_Y[0] + (VALLEY_Y[1] - VALLEY_Y[0]) * np.clip((zr - zmouth) / (W - zmouth), 0, 1) ** 1.1
    idx = np.clip(np.searchsorted(zr, Z1) - 1, 0, len(zr) - 2)
    # each terrace's skew across the floor: its riser is not straight across but bows and leans with the ground
    across = np.clip((dv + hv) / (2 * hv), 0, 0.9999)
    lean = (S.value_noise(rng, X1, Z1, 60, 90) - 0.5) * 16.0 + 7.0 * (1 - (2 * across - 1) ** 2)
    zrel = Z1 + lean
    idx = np.clip(np.searchsorted(zr, zrel) - 1, 0, len(zr) - 2)
    terr = ylev[idx].astype(np.float32)
    zk0 = zr[idx]
    # plots across the floor: two to four per terrace, a hand's breadth apart in height, with low bunds between
    ncross = 2 + (np.abs(np.sin(idx * 12.9898) * 43758.5453) % 1 * 3).astype(np.int32)
    across_w = np.clip(across + 0.16 * (S.value_noise(rng, X1, Z1, 45, 35) - 0.5), 0, 0.9999)
    plot = np.floor(across_w * ncross)
    pf = across_w * ncross - plot
    # some plots are split again along the terrace
    split = (np.abs(np.sin((idx * 3.1 + plot) * 91.17) * 43758.5453) % 1) > 0.55
    plot = plot + 10 * (split & ((Z1 + lean - zr[idx]) > (zr[idx + 1] - zr[idx]) * 0.5))
    tone = np.abs(np.sin((idx * 5.3 + plot) * 37.71) * 43758.5453) % 1               # each plot its own crop
    terr = terr + 0.15 * (np.abs(np.sin((idx * 7.0 + plot) * 78.233) * 43758.5453) % 1 - 0.5)
    bund = 0.22 * np.exp(-((np.minimum(pf, 1 - pf) * 2 * hv / ncross) / 0.45) ** 2) * (ncross > 0)
    riser_d = zrel - zk0                                                     # metres up-valley from this terrace's riser
    wall = np.exp(-(riser_d / 0.6) ** 2)                                     # the stone riser's line
    # the stream: one thread down the floor's west half, cut a metre under the fields, falling smoothly
    ph = rng.uniform(0, 6.28, 3)
    sx = (-0.42 + 0.22 * np.sin(z1 / 61.0 + ph[0]) + 0.12 * np.sin(z1 / 23.0 + ph[1])) * half
    sdist = np.abs(dv - sx[:, None])
    chan_y = np.minimum(yline - 1.15, terr - 0.55).astype(np.float32)
    in_floor = _smooth(1.5, -1.5, off) * (Z1 > zmouth - 4)
    stream = np.exp(-(sdist / 1.6) ** 2) * _smooth(zmouth - 30, zmouth + 10, Z1)
    floor_y = terr + bund
    floor_y = np.where(sdist < 4.5, np.minimum(floor_y, chan_y + 1.1 * (sdist / 4.5) ** 2), floor_y)

    # The hamada: flat, rising a little toward the back; the west bank a low gravel slope down to the floor.
    ham = (HAMADA[0] + HAMADA[1] * (Z1 / W) ** HAMADA[2] + (S.value_noise(rng, X1, Z1, 160, 160) - 0.5) * 1.6).astype(np.float32)
    west_bank = yline + np.maximum(off, 0) * math.tan(math.radians(16.0))
    base = np.where(dv < 0, np.minimum(ham, np.maximum(west_bank, terr)), yline)
    base = np.where(off < 0, floor_y, base).astype(np.float32)

    # The sea the composition draws: the cove in front, a corner of bay behind the cape's shoulder.
    real_sea_in = cv2.erode((~real_land1).astype(np.uint8), np.ones((31, 31), np.uint8)).astype(bool)
    cove = S.polygon_mask(lay["cove"], x1, z1) | (real_sea_in & (X1 > xc - 20) & (Z1 < fr.zv - 250))
    bay = S.polygon_mask(lay["back_bay"], x1, z1) | (real_sea_in & (X1 > xc - 20) & (Z1 > fr.zv))
    sea = cv2.GaussianBlur((cove | bay).astype(np.float32), (0, 0), 7.0) > 0.5
    ds = S.signed_distance(sea, CELL, soften=2.5)
    ds_cove = S.signed_distance(cv2.GaussianBlur(cove.astype(np.float32), (0, 0), 7.0) > 0.5, CELL, soften=2.5)
    berm, slope_b = S.BEACH
    beach = np.where(ds < berm, slope_b * ds, berm * slope_b + (ds - berm) * 0.13)
    shore = np.where(ds > 0, beach, -0.25 - 0.05 * np.abs(ds))
    base = S.smin(base, shore, 3.0).astype(np.float32)
    base = np.where(ds <= 0, shore, base).astype(np.float32)
    # where the stream crosses the beach it has left a low fan of gravel
    xa = float(np.interp(zmouth, z1, xv + sx))
    fan_r = np.hypot(X1 - xa, Z1 - zmouth)
    del fan_r

    # The east hills: from the valley's floor (t = 0) to the cape's shoulder at the cut (t = 1).
    foot = (off < 4) | (ds < 8)
    d_foot = cv2.GaussianBlur(cv2.distanceTransform((~foot).astype(np.uint8), cv2.DIST_L2, 5) * CELL, (0, 0), 3.0)
    d_true = np.maximum(xc - X1, 0)
    t = np.where(X1 >= xc, 1.0, d_foot / (d_foot + d_true + 1e-6)).astype(np.float32)
    east = _smooth(-2.0, 6.0, dv - hv)
    t = (t * east).astype(np.float32)
    # the hillside's section: a little concave at the foot over the fields, steep in the middle, easing onto the
    # cape's plateau at the top
    g = (1 - (1 - t ** 1.15) ** 1.6).astype(np.float32)
    strip = real_sharp[:, (xf >= xc) & (xf <= xc + 30)].mean(axis=1)
    dry = np.flatnonzero(strip > 1.0)
    j0, j1 = int(dry[0]), int(dry[-1])
    k0, k1 = int(60 / FINE), int(40 / FINE)
    strip[:j0] = strip[j0:j0 + k0].mean() * (0.45 + 0.55 * np.arange(j0) / max(j0, 1))
    strip[j1 + 1:] = strip[j1 - k1:j1 + 1].mean() * (1 - 0.6 * np.arange(1, len(strip) - j1) / max(len(strip) - j1 - 1, 1))
    shoulder = S._blur1(strip, 22 / FINE)[::2][:, None]
    # away from the cut the hills' crest falls toward the back bay, so the drawn north face is not a blade
    shoulder = shoulder * (1 - 0.7 * _smooth(W - 330, W - 90, Z1) * (1 - t) ** 0.7)
    hills = base + g * (shoulder - base)
    on_hill = (dv > hv) & (t > 0) & (t < 1) & (ds > 0)
    away = smooth(30, 150, d_true)
    bell = away * np.clip(np.sin(np.pi * np.clip(t, 0, 1) ** 0.7), 0, 1) ** 1.5
    zk = zmouth + rng.uniform(20, 60)
    while zk < W + 60:
        x0 = float(np.interp(min(zk, W), z1, xv))
        line = zk + rng.uniform(-0.35, 0.35) * (X1 - x0) + 9 * np.sin(X1 / rng.uniform(28, 40) + rng.uniform(0, 6.28))
        hills -= rng.uniform(14, 26) * bell * np.clip(1 - np.abs(Z1 - line) / rng.uniform(40, 62), 0, 1) ** 1.4 * on_hill
        zk += rng.uniform(85, 140)
    hills = np.where(X1 >= xc, real_sharp[::2, ::2], hills)

    def up(a, interp=cv2.INTER_LINEAR):
        return S.resample(a, CELL, xf, zf, interp)

    hills_f, t_f = up(hills), up(t)
    dv_f, hv_f, ds_f, dcove_f, zz_f, xx_f = up(dv), up(hv), up(ds), up(ds_cove), up(Z1), up(X1)
    d_sea = cv2.distanceTransform((~real_land).astype(np.uint8), cv2.DIST_L2, 5) * FINE
    real_soft = np.where(real_land, real_sharp, real + (-6.0 - real) * smooth(0, 60, d_sea)).astype(np.float32)
    real_c = real_soft + (real_sharp - real_soft) * smooth(0.85, 1.0, t_f)
    # (the measured ground comes in only over the last 20 m or so before the cut: the ground just behind the cut is
    # the hairpins' valley, lower than the cut's own section, and fading it in over 100 m dug a trench along the cut)
    s0 = (hills_f + smooth(REAL_IN, 1.0, t_f) * (real_c - hills_f)).astype(np.float32)
    s0[:, true_cols] = real_sharp[:, true_cols]
    del real_soft, real_c, d_sea, hills_f
    # The hills' relief is the survey's own, from a real mountainside of the peninsula (the cape module): its rock,
    # ravines and scrub at 50 cm on the drawn form, fading out at the valley's floor, at the sea and where the
    # measured ground takes over.
    xlo = max(0.0, float(xv.min()) - 10)
    cols_h = (xf >= xlo) & (xf <= xc + 2)
    res, chm_src, relief_info = C.relief_transplant(fr, xf[cols_h], zf, (0.5 * (xlo + xc), 0.5 * W))
    wrel = (smooth(0.02, 0.2, t_f[:, cols_h]) * (1 - smooth(0.72, 0.96, t_f[:, cols_h])) * smooth(3.0, 18.0, ds_f[:, cols_h]))
    s0[:, cols_h] = np.where(s0[:, cols_h] > 0.3, np.maximum(s0[:, cols_h] + res * wrel, 0.4), s0[:, cols_h])
    hill_cover = np.zeros_like(s0)
    hill_cover[:, cols_h] = smooth(0.06, 0.6, cv2.GaussianBlur(chm_src, (0, 0), 0.7 / FINE)) * wrel
    log(f"{lid}: design {time.time() - t0:.1f} s (the hills' relief from the survey at {relief_info['source']}, rms {relief_info['rms']} m)")

    # Gullies on the east hills, as on layouts a and b, shallower: the survey's relief brings its own ravines.
    ec = 2.5
    xe, ze = np.arange(xlo, xc + 5 + ec / 2, ec), np.arange(0, W + ec / 2, ec)
    he = S.resample(cv2.GaussianBlur(s0, (0, 0), ec / FINE / 2.5), FINE, xe, ze)
    Xe, Ze = np.meshgrid(xe.astype(np.float32), ze.astype(np.float32))
    te = S.resample(t, CELL, xe, ze)
    dve, hve = S.resample(dv, CELL, xe, ze), S.resample(hv, CELL, xe, ze)
    fixed = (he <= 0.2) | (dve < hve + 1.0)
    kmap = (1 - smooth(0.4, 0.95, te)) * smooth(0.02, 0.12, te) * S.resample(away, CELL, xe, ze)
    kmap[Xe >= xc - 2] = 0
    cap = (6 + 12 * S.value_noise(rng, Xe, Ze, 120, 120)) * kmap * (~fixed)
    seed = (cv2.GaussianBlur(rng.random(he.shape).astype(np.float32), (0, 0), 2.0) - 0.5) * 14.0
    carved, area = S.gully(he + seed * np.minimum(kmap, 1) * (~fixed), fixed, cap, ec, head_m2=240.0)
    carved = carved + 0.5 * (cv2.GaussianBlur(carved, (0, 0), 1.0) - carved) * (~fixed)
    cut = np.clip((carved - he).astype(np.float32), -80, 3)
    fade = 1 - smooth(0.93, 1.0, t_f)
    cols = (xf >= xlo) & (xf <= xc + 2)
    Xc, Zc = np.meshgrid(((xf[cols] - xlo) / ec).astype(np.float32), (zf / ec).astype(np.float32))
    cut_f = np.zeros_like(s0)
    cut_f[:, cols] = S.bspline_eval(S.bspline_coefficients(cut), Xc, Zc)
    cut_f *= fade
    cut_f[:, xf > xc - 1] = 0
    area_f = np.zeros_like(s0)
    area_f[:, cols] = cv2.remap(np.log(area).astype(np.float32), Xc, Zc, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    chan = smooth(math.log(400.0), math.log(5000.0), area_f) * fade * (xx_f >= xlo)
    chan[:, xf > xc - 1] = 0
    ground = np.where(s0 > 0.3, np.maximum(s0 + cut_f, 0.3), s0)
    del Xc, Zc, area_f
    log(f"{lid}: gullies {time.time() - t0:.1f} s (deepest {-float(cut.min()):.1f} m)")

    # Rock ribs across the hills (hard beds dipping steeply), breached where a ravine cuts them.
    on_hills = smooth(0.08, 0.25, t_f) * (1 - smooth(0.75, 0.97, t_f)) * (dv_f > hv_f)
    strat = ground - (0.34 * xx_f - 0.3 * zz_f) + (S.value_noise(rng, xx_f, zz_f, 160, 160) - 0.5) * 18
    there = on_hills > 0.6
    ribs = np.zeros_like(ground)
    if False and there.any():      # (the survey's relief carries its own outcrops; no drawn ribs on this layout)
        patchy = smooth(0.38, 0.6, S.value_noise(rng, xx_f, zz_f, 100, 100))
        for sk in np.percentile(strat[there][::41], [25, 55, 80]):
            ribs += rng.uniform(2.5, 4.5) * np.exp(-((strat - sk) / rng.uniform(1.8, 2.8)) ** 2)
        ribs *= on_hills * patchy * (1 - 0.85 * chan)
        ground = ground + ribs
    del strat

    # The erg: the real patch, placed by his fix.
    ridges = measure_ridges(log)
    place = Place(*lay["fix"])
    outline = place.outline()
    bx, bz = place.from_lonlat(BIG_DUNE["lat"], BIG_DUNE["lon"])
    wind = np.array([rec["wind"]["dunes"]["toward"][0], rec["wind"]["dunes"]["toward"][2]], np.float64)
    wind /= np.linalg.norm(wind)
    big = {"x": float(bx), "z": float(bz), "height": BIG_DUNE["height"], "across": BIG_DUNE["across"], "along": BIG_DUNE["along"]}
    # the judging vantage: down the wind of the big dune's brink, on the low domes, looking back up the wind at its lee
    jx, jz = bx + wind[0] * lay["judge_downwind"], bz + wind[1] * lay["judge_downwind"]
    n_d = int(min(len(xf), (float(outline[:, 0].max()) + 140) / FINE))
    Xd, Zd = xx_f[:, :n_d], zz_f[:, :n_d]
    pm = np.zeros(Xd.shape, np.uint8)
    cv2.fillPoly(pm, [np.round(outline / FINE * 16).astype(np.int32)], 1, shift=4)
    inside_d = S.signed_distance(pm.astype(bool) == 0, FINE, soften=2.0)   # positive inside the outline
    rr = np.random.default_rng(S.SEED + 9001)
    dunes, ridge_info = ridge_field(Xd, Zd, inside_d, wind, ridges, rr, jx, jz, big)
    # the sand thins where the hamada meets the valley's bank, so no dune overhangs it
    keep = smooth(4.0, 30.0, -dv_f[:, :n_d] - hv_f[:, :n_d]) * smooth(10.0, 40.0, ds_f[:, :n_d])
    dunes = dunes * keep
    rock = ground[:, :n_d]
    active = (inside_d > -30) & (keep > 0.05)
    surf = S.repose_envelope(rock + dunes, active, math.tan(math.radians(S.REPOSE_DEG)), FINE, log=log)
    sand = np.maximum(surf - rock, 0)
    # sheets and streaks of sand leaving the patch down the wind, a few tenths of a metre thick
    ud, vd = Xd * wind[0] + Zd * wind[1], -Xd * wind[1] + Zd * wind[0]
    d_out = np.maximum(-inside_d, 0)
    streak = smooth(0.35, 0.75, S.value_noise(rr, ud, vd, 140, 22)) * 0.7 + 0.3 * smooth(0.4, 0.8, S.value_noise(rr, ud, vd, 40, 9))
    downwind = smooth(-0.2, 0.6, ((Xd - place.x0) * wind[0] + (Zd - place.z0) * wind[1]) / 300.0)
    sheet = 0.55 * np.exp(-d_out / 70.0) * streak * (0.35 + 0.65 * downwind) * (inside_d < 0) * keep
    sand = np.maximum(sand, cv2.GaussianBlur(sheet.astype(np.float32), (0, 0), 1.5 / FINE)).astype(np.float32)
    sand_f = np.zeros_like(ground)
    sand_f[:, :n_d] = sand
    h = ground + sand_f
    # the judging vantage, found on the finished sand: looking 46 degrees left of the sun (the lab's default), as
    # his frame looks nearly up the wind
    sun_az = rec["sun"]["dunes"]["azimuth"]
    jx, jz, _, judged = find_judging(h, sand_f, xf, zf, jx, jz, 150.0, sun_az - 46.0, step=3.0, log=log)
    # the stream's bed: gravel bars and a low thread
    in_bed = np.exp(-((dv_f - S.resample(np.repeat(sx[:, None], len(x1), 1), CELL, xf, zf)) / 2.2) ** 2) * (zz_f > zmouth - 30)
    log(f"{lid}: erg {time.time() - t0:.1f} s (thickest sand {float(sand.max()):.1f} m; big dune at x {bx:.0f} z {bz:.0f}; "
        f"judging vantage x {jx:.0f} z {jz:.0f})")

    # The cape's roads and buildings, registered on the survey (marks only: the survey has the real bench).
    ways = S.osm_ways(osm, fr, shift)
    road_px = np.zeros(h.shape, np.float32)
    built_px = np.zeros(h.shape, np.uint8)
    for wy in ways["roads"]:
        h, road_px = S.lay_road(h, road_px, wy, xc, L, W, False)
    for b in ways["buildings"]:
        pts = np.array(b["xz"])
        if pts[:, 0].min() < xc or pts[:, 0].max() > L or pts[:, 1].min() < 0 or pts[:, 1].max() > W:
            continue
        m = np.zeros(h.shape, np.uint8)
        cv2.fillPoly(m, [np.round(pts / FINE * 16).astype(np.int32)], 1, shift=4)
        built_px |= m

    # The shore and the bed.
    h, bed_info = S.shore_and_bed(h, xx_f, xc, true_cols, log=log)
    log(f"{lid}: shore and bed {time.time() - t0:.1f} s")

    # Masks (the ones the ground material reads), the fields sheet and the canopy.
    slope = S.slope_deg(h, FINE)
    land = h > 0
    m_sand = smooth(0.05, 0.7, sand_f)
    beach_m = (smooth(berm + 22, berm + 4, dcove_f) * smooth(5.5, 3.0, h) * (1 - smooth(0.1, 0.4, t_f)) * land)
    floor_f = up(in_floor)
    fields = floor_f * (1 - smooth(0.2, 0.6, in_bed)) * land * (zz_f > zmouth + 8)
    m_sand = np.clip(np.maximum(m_sand, beach_m), 0, 1) * land
    wet = np.maximum(0.6 * in_bed * floor_f, beach_m * smooth(1.5, 0.15, h))
    wet = np.maximum(wet, 0.12 * fields)
    wet = np.where(land, np.clip(wet, 0, 1), 1.0)
    hollow = np.clip(cv2.GaussianBlur(h, (0, 0), 14 / FINE) - cv2.GaussianBlur(h, (0, 0), 5 / FINE), -3, 3) / 3
    riparian = np.exp(-((np.abs(dv_f) - hv_f - 6) / 7.0) ** 2) * (zz_f > zmouth + 20)
    veg = 0.08 + 0.3 * t_f + 0.4 * riparian + 0.16 * hollow + 0.3 * chan
    veg *= (1 - smooth(34, 54, slope)) * (1 - m_sand) * (built_px == 0)
    veg = veg + smooth(0.02, 0.15, t_f) * (1 - smooth(0.85, 1.0, t_f)) * (0.05 + 0.6 * hill_cover - veg)
    veg = np.maximum(veg, (0.6 + 0.38 * up(tone)) * fields)
    canopy = cape.canopy(fr, xf, zf) if hasattr(cape, "canopy") else np.zeros_like(h)
    canopy = canopy * smooth(xc - 2, xc + 20, xx_f)
    cover = smooth(0.06, 0.6, cv2.GaussianBlur(canopy, (0, 0), 0.7 / FINE))       # (as layouts a and b)
    veg = veg + smooth(xc - 2, xc + 20, xx_f) * (0.24 + 0.76 * cover - veg)
    veg *= smooth(1.5, 4.0, h) * (1 - smooth(0, 1, road_px))
    veg = np.clip(veg, 0, 1) * land
    rockw = np.where(true_cols[None, :], 1.0, np.maximum(smooth(REAL_IN, 1.0, t_f), 0.55 * smooth(0.05, 0.35, t_f)))
    log(f"{lid}: masks {time.time() - t0:.1f} s; height {float(h.min()):.1f} to {float(h.max()):.1f} m")

    # which way the ripples lie: the record's wind steered by the finished forms (pipeline/island_sand_to_sea_ripple_dir.py)
    from pipeline.island_sand_to_sea_ripple_dir import ripple_directions
    ripple_dir = ripple_directions(h, sand_f, FINE, wind, np.random.default_rng(S.SEED + 777), log=log)

    wd = {"x": xv, "d1": d1, "half": half, "zmouth": zmouth, "braid_z": float("nan"), "streamX": (xv + sx).astype(np.float32)}
    thrown = [{"x": big["x"], "z": big["z"], "w": big["across"], "H": big["height"], "stands": big["height"], "cls": 0}]
    return {
        "id": lid, "lay": lay, "frame": fr, "xc": xc, "margins": margins, "h": h, "sand": sand_f, "land": land,
        "m_sand": m_sand.astype(np.float32), "veg": veg.astype(np.float32), "wet": wet.astype(np.float32),
        "rock": rockw.astype(np.float32), "road": np.clip(road_px, 0, 1), "built": built_px, "slope": slope,
        "ways": ways, "wadi": wd, "bed": (in_bed * floor_f).astype(np.float32), "z1": z1, "xf": xf, "zf": zf,
        "bench": False, "t": t_f, "bed_reach": dv_f - hv_f, "dunes": thrown, "ribs": float(np.abs(ribs).max()),
        "field_edge": float(np.percentile(outline[:, 0], 99)), "canopy": canopy,
        "fields": np.stack([fields, up(wall) * floor_f * land, np.clip(in_bed * floor_f, 0, 1)], -1).astype(np.float32),
        "relief": relief_info,
        "erg": {"ridges": ridges, "ridgeField": ridge_info, "fix": list(lay["fix"]), "outline": outline.round(1).tolist(),
                "bigDune": {k: (round(v, 1) if isinstance(v, float) else v) for k, v in big.items()}, "judging": [round(jx, 1), round(jz, 1)], "judgingView": {"bearing": round(sun_az - 46.0, 1), **judged},
                "thickestSand": round(float(sand.max()), 1), "terraces": len(zr) - 1, "valleyFloorY": list(VALLEY_Y),
                "hamadaY": [HAMADA[0], HAMADA[0] + HAMADA[1]]},
        "bedInfo": bed_info, "rippleDir": ripple_dir,
    }


def main(argv=None):
    ap = argparse.ArgumentParser(prog="python -m pipeline.island_sand_to_sea_tinfou", description=__doc__.split("\n\n")[0])
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("measure")
    c = sub.add_parser("crop", help="crop the full S2 TCI to the 3 km kept in the cache")
    c.add_argument("src")
    args = ap.parse_args(argv)
    if args.cmd == "crop":
        make_s2_crop(args.src, CACHE / S2_FILE)
        print(f"wrote {CACHE / S2_FILE}")
        return 0
    measure_ridges()
    from pipeline import island_sand_to_sea as S
    lay = S.LAYOUTS["t"]
    p = Place(*lay["fix"])
    o = p.outline()
    bx, bz = p.from_lonlat(BIG_DUNE["lat"], BIG_DUNE["lon"])
    print(f"outline in slab metres: x {o[:, 0].min():.0f} to {o[:, 0].max():.0f}, z {o[:, 1].min():.0f} to {o[:, 1].max():.0f}; "
          f"big dune x {bx:.0f} z {bz:.0f}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
