"""Indiana's own laser survey of 2026, 20 to 30 points on each square metre: six times what the nation's shared copy holds of it.

The state flies itself again from 2025 to 2028 and gives the points away the same year, in the squares of 2,500 feet they were cut
into (CC0). They come told apart into ground and everything else and no further, so roofs are found here (`roofs`): what stands clear
of the ground, sends every pulse back in one piece and lies in a plane.
"""

from __future__ import annotations

import io
import math
import re
from functools import lru_cache

import numpy as np
from pyproj import Transformer
from .. import nd as ndimage

from .. import net
from ..geo import Frame

HOME = "https://giselevationingov.s3.us-east-2.amazonaws.com/"
FOLDER = "usgspreliminary/2026/IN_Central_{:02d}_A24/point_cloud/tilecls/"
BLOCKS = (1, 2, 3, 4, 5, 6, 7)  # the blocks the survey was handed over in
ZONES = ("EPSG:6461", "EPSG:6459")  # the state's two zones, west and east, in feet
CREDIT = ("Indiana Geographic Information Office, statewide LiDAR 2026, IN_Central_A24 (CC0 1.0)", "https://registry.opendata.aws/in-elevation/")
FEET, SIDE = 0.304800609601219, 2500
MOST = 1300.0  # metres from the middle: past that it is a great many files, and the nation's copy does as well


@lru_cache(64)
def _held(folder: str, east: int) -> frozenset:
    """The squares of one column that lie in a folder."""
    raw = net.get(HOME, params={"list-type": "2", "prefix": f"{folder}{east}"}, missing_ok=True)
    return frozenset(re.findall(r"/(\d{8})\.laz<", (raw or b"").decode()))


def _names(e0: float, n0: float, e1: float, n1: float) -> list[str]:
    """What the squares over a stretch are called: the thousands of feet of their south-west corner, halves cut off."""
    f = lambda a, b: range(math.floor(a / SIDE) * SIDE, int(b) + 1, SIDE)
    return [f"{e // 1000:04d}{n // 1000:04d}" for e in f(e0, e1) for n in f(n0, n1)]


@lru_cache(8)
def find(lat: float, lon: float) -> tuple[str, str] | None:
    """The folder and the zone that hold a spot."""
    if not (-88.1 < lon < -84.7 and 37.7 < lat < 41.8):
        return None
    for zone in ZONES if lon < -86 else ZONES[::-1]:
        e, n = Transformer.from_crs(4326, zone, always_xy=True).transform(lon, lat)
        name = _names(e, n, e, n)[0]
        for folder in (FOLDER.format(b) for b in BLOCKS):
            # (a square of one zone can bear the name of one in the other: its corner says which it is)
            if name in _held(folder, int(name[:4])) and _corner(folder + name + ".laz", e, n):
                return folder, zone
    return None


def _corner(key: str, e: float, n: float) -> bool:
    """Whether a file really lies there, by the bounds in its head."""
    raw = net.piece(HOME + key, 0, 375)
    if raw is None or raw[:4] != b"LASF":
        return False
    x1, x0, y1, y0 = np.frombuffer(raw[179:211], "<f8")
    return x0 - 50 <= e <= x1 + 50 and y0 - 50 <= n <= y1 + 50


def points(frame: Frame, folder: str, zone: str, half: float, cx: float, cz: float, least: float = 0.0) -> tuple:
    """x, elevation, z, class, brightness, which return and of how many, within a square. `least` thins them to about that far apart."""
    import laspy
    to, back = Transformer.from_crs(frame.crs, zone, always_xy=True), Transformer.from_crs(zone, frame.crs, always_xy=True)
    t = np.linspace(-half, half, 5)
    e, n = to.transform(np.concatenate([t, t, np.full(5, -half), np.full(5, half)]) + cx, np.concatenate([np.full(5, -half), np.full(5, half), t, t]) - cz)
    e0, e1, n0, n1 = min(e), max(e), min(n), max(n)

    def one(name):
        if name not in _held(folder, int(name[:4])):
            return []
        raw = net.get(HOME + folder + name + ".laz", missing_ok=True, timeout=300)
        out = []
        if raw is None:
            return out
        with laspy.open(io.BytesIO(raw)) as f:
            for las in f.chunk_iterator(2_000_000):
                X, Y = np.asarray(las.x), np.asarray(las.y)
                m = (X >= e0) & (X <= e1) & (Y >= n0) & (Y <= n1) & ~np.isin(np.asarray(las.classification), (7, 18))
                if not m.any():
                    continue
                x, y = back.transform(X[m], Y[m])
                x, z = np.asarray(x), -np.asarray(y)
                q = (np.abs(x - cx) <= half) & (np.abs(z - cz) <= half)
                m[np.flatnonzero(m)[~q]] = False
                out.append((x[q].astype(np.float32), (np.asarray(las.z)[m] * FEET).astype(np.float32), z[q].astype(np.float32), np.asarray(las.classification)[m].astype(np.uint8),
                            np.asarray(las.intensity)[m].astype(np.uint16), np.asarray(las.return_number)[m].astype(np.uint8), np.asarray(las.number_of_returns)[m].astype(np.uint8)))
        return out
    got = [q for part in net.many(one, _names(e0, n0, e1, n1), 3) for q in part]
    if not got:
        raise net.Unavailable("Indiana's survey has no points here")
    P = [np.concatenate(c) for c in zip(*got)]
    if half > 200:
        P[3] = roofs(P[0] - cx + half, P[1], P[2] - cz + half, P[3], P[6], int(math.ceil(2 * half)))
    return tuple(P)


def roofs(x, y, z, cls, nret, n: int) -> np.ndarray:
    """The classes, with 6 for what lies on a roof. A metre at a time: how far the returns round it lie from one plane."""
    i = np.minimum(z.astype(np.int64), n - 1) * n + np.minimum(x.astype(np.int64), n - 1)
    count = lambda m, v=None: np.bincount(i[m], None if v is None else v[m], n * n).reshape(n, n)
    g = cls == 2
    k = count(g)
    with np.errstate(invalid="ignore", divide="ignore"):
        low = np.where(k > 0, count(g, y.astype(np.float64)) / k, np.nan)
    from ..raster import fill
    up = ~g & (y - fill(low).ravel()[i] > 2.2)
    whole = ndimage.uniform_filter(count(up & (nret == 1)).astype(float), 3) / np.maximum(ndimage.uniform_filter(count(up).astype(float), 3), 1e-6)
    m = up & (nret == 1)
    u, w = (x - np.floor(x) - .5).astype(np.float64), (z - np.floor(z) - .5).astype(np.float64)  # from the middle of its own metre
    b = float(np.median(y[m])) if m.any() else 0.0
    h = y.astype(np.float64) - b
    S = {q: count(m, v) for q, v in dict(o=np.ones_like(h), u=u, w=w, h=h, uu=u * u, ww=w * w, uw=u * w, uh=u * h, wh=w * h, hh=h * h).items()}
    T = {q: np.zeros((n, n)) for q in S}  # the same sums over three by three metres, about the middle one
    for dr in (-1, 0, 1):
        for dc in (-1, 0, 1):
            s = {q: np.roll(v, (-dr, -dc), (0, 1)) for q, v in S.items()}
            T["o"] += s["o"]; T["h"] += s["h"]; T["hh"] += s["hh"]
            T["u"] += s["u"] + dc * s["o"]; T["w"] += s["w"] + dr * s["o"]
            T["uu"] += s["uu"] + 2 * dc * s["u"] + dc * dc * s["o"]; T["ww"] += s["ww"] + 2 * dr * s["w"] + dr * dr * s["o"]
            T["uw"] += s["uw"] + dc * s["w"] + dr * s["u"] + dc * dr * s["o"]
            T["uh"] += s["uh"] + dc * s["h"]; T["wh"] += s["wh"] + dr * s["h"]
    o = np.maximum(T["o"], 1)
    var = lambda a, p, q: T[a] / o - T[p] / o * T[q] / o
    uu, ww, uw, uh, wh, hh = var("uu", "u", "u") + 1e-4, var("ww", "w", "w") + 1e-4, var("uw", "u", "w"), var("uh", "u", "h"), var("wh", "w", "h"), var("hh", "h", "h")
    det = np.maximum(uu * ww - uw * uw, 1e-6)
    left = np.sqrt(np.maximum(hh - (uh * (ww * uh - uw * wh) + wh * (uu * wh - uw * uh)) / det, 0))
    flat = (T["o"] > 12) & (left < .16) & (whole > .8)
    flat = ndimage.binary_opening(ndimage.binary_closing(flat, iterations=1), iterations=1)
    flat = ndimage.binary_dilation(flat) & (whole > .6)  # out to the eaves
    return np.where(up & flat.ravel()[i], 6, cls).astype(np.uint8)
