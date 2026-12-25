"""USGS 3DEP airborne LiDAR, read straight from the public point-cloud octrees. Nearly all of the United States.

One flight gives four things no map has: the bare ground, the true shape of every roof, every tree's height, and how
bright each half metre of ground is in the near infrared.
"""

from __future__ import annotations

import io
import math
import re
from dataclasses import dataclass

import numpy as np
from pyproj import Transformer

from .. import net
from ..geo import Frame
from ..raster import Grid, fill
from . import indiana

BOUNDARIES = "https://raw.githubusercontent.com/hobu/usgs-lidar/master/boundaries/resources.geojson"
CREDIT = ("USGS 3D Elevation Program LiDAR point clouds (public domain)", "https://registry.opendata.aws/usgs-lidar/")


GROUND = (2, 8, 9, 20, 40, 41, 45)  # the classes a laser return from the ground may have


@dataclass
class Survey:
    name: str
    url: str
    year: int
    density: float
    credit: tuple = CREDIT
    held: tuple | None = None  # where a state's own files lie, for those that are no octree


def surveys(frame: Frame) -> list[Survey]:
    """Surveys that cover the anchor, best first (newest, then densest)."""
    from shapely.geometry import Point, shape
    doc = net.get_json(BOUNDARIES)
    pt, out = Point(frame.lon, frame.lat), []
    for f in doc["features"]:
        g = shape(f["geometry"])
        w, s, e, n = g.bounds
        if not (w <= frame.lon <= e and s <= frame.lat <= n) or not g.buffer(0).contains(pt):
            continue
        p = f["properties"]
        years = [int(y) for y in re.findall(r"(?<!\d)(20[0-3]\d)(?!\d)", p["name"])] or [2000 + int(y) for y in re.findall(r"_[A-D](\d\d)$", p["name"])]
        area = g.area * 111320**2 * math.cos(math.radians(frame.lat))
        out.append(Survey(p["name"], p["url"], max(years, default=2008), p["count"] / max(area, 1)))
    # a sparse new flight is worth less than a dense one a few years older
    out.sort(key=lambda s: -(s.year + 6 * math.log2(max(min(s.density, 24), 0.2))))
    try:
        if q := indiana.find(frame.lat, frame.lon):
            out.insert(0, Survey(q[0].split("/")[2], "", 2026, 24, indiana.CREDIT, q))
    except net.Unavailable:
        pass
    return out


def wide(all_: list[Survey], survey: Survey) -> Survey:
    """The survey to look farther afield with: an octree can be read coarsely, a state's files only whole."""
    return next((s for s in all_ if s.held is None), survey) if survey.held else survey


@dataclass
class Points:
    x: np.ndarray
    y: np.ndarray  # elevation, metres
    z: np.ndarray
    cls: np.ndarray
    intensity: np.ndarray
    ret: np.ndarray
    nret: np.ndarray

    def __len__(self):
        return len(self.x)


def fetch(survey: Survey, frame: Frame, half: float, spacing: float, cx: float = 0, cz: float = 0, budget: int = 60_000_000) -> Points:
    """Points within a square, down to the octree level whose spacing is at least as fine as asked."""
    if survey.held:
        if half > indiana.MOST:
            raise net.Unavailable(f"{survey.name} is too fine for so wide a stretch")
        return Points(*indiana.points(frame, *survey.held, half, cx, cz))
    base = survey.url.rsplit("/", 1)[0]
    ept = net.get_json(survey.url)
    crs = ept["srs"].get("wkt") or f"{ept['srs']['authority']}:{ept['srs']['horizontal']}"
    to = Transformer.from_crs(frame.crs, crs, always_xy=True)
    back = Transformer.from_crs(crs, frame.crs, always_xy=True)
    t = np.linspace(-half, half, 9)
    ex = np.concatenate([t, t, np.full(9, -half), np.full(9, half)]) + cx
    en = np.concatenate([np.full(9, -half), np.full(9, half), t, t]) - cz
    px, py = to.transform(ex, en)
    x0, x1, y0, y1 = min(px), max(px), min(py), max(py)
    b, size = ept["bounds"], ept["bounds"][3] - ept["bounds"][0]
    # Web Mercator metres are stretched by 1/cos(lat)
    stretch = 1 / math.cos(math.radians(frame.lat)) if str(ept["srs"].get("horizontal")) == "3857" else 1.0
    top = max(0, math.ceil(math.log2(size / ept["span"] / (spacing * stretch))))

    def hits(k):
        s = size / 2 ** k[0]
        return b[0] + k[1] * s < x1 and b[0] + (k[1] + 1) * s > x0 and b[1] + k[2] * s < y1 and b[1] + (k[2] + 1) * s > y0

    nodes: dict[tuple, int] = {}
    frontier = [(0, 0, 0, 0)]
    while frontier:
        pages = net.many(lambda k: net.get_json(f"{base}/ept-hierarchy/{'-'.join(map(str, k))}.json"), frontier)
        nxt = []
        for root, page in zip(frontier, pages):
            for key, count in page.items():
                k = tuple(int(v) for v in key.split("-"))
                if k[0] > top or not hits(k):
                    continue
                if count == -1 and k != root:
                    nxt.append(k)
                elif count > 0:
                    nodes[k] = count
        frontier = nxt
    while sum(nodes.values()) > budget and top > 0:
        nodes = {k: v for k, v in nodes.items() if k[0] < top}
        top -= 1
    if not nodes:
        raise net.Unavailable(f"{survey.name} has no points here")

    import laspy

    def load(k):
        raw = net.get(f"{base}/ept-data/{'-'.join(map(str, k))}.laz", missing_ok=True, timeout=120)
        if raw is None:
            return None
        las = laspy.read(io.BytesIO(raw))
        X, Y = np.asarray(las.x), np.asarray(las.y)
        m = (X >= x0) & (X <= x1) & (Y >= y0) & (Y <= y1)
        if not m.any():
            return None
        e, n = back.transform(X[m], Y[m])
        return (e.astype(np.float32), np.asarray(las.z)[m].astype(np.float32), (-n).astype(np.float32), np.asarray(las.classification)[m].astype(np.uint8),
                np.asarray(las.intensity)[m].astype(np.uint16), np.asarray(las.return_number)[m].astype(np.uint8), np.asarray(las.number_of_returns)[m].astype(np.uint8))

    parts = [p for p in net.many(load, sorted(nodes), 12) if p]
    if not parts:
        raise net.Unavailable(f"{survey.name} has no points here")
    P = Points(*[np.concatenate(c) for c in zip(*parts)])
    # drop noise classes and points far outside the local range (birds, multipath)
    lo, hi = np.percentile(P.y, [0.05, 99.95])
    keep = ~np.isin(P.cls, (7, 18)) & (P.y > lo - 30) & (P.y < hi + 60) & (np.abs(P.x - cx) <= half) & (np.abs(P.z - cz) <= half)
    return Points(*[getattr(P, f)[keep] for f in Points.__dataclass_fields__])


@dataclass
class Rasters:
    ground: np.ndarray  # bare earth, metres
    surface: np.ndarray  # top of everything
    intensity: np.ndarray  # last returns off the ground, 0..1
    roof: np.ndarray  # share of returns classed as building
    veg: np.ndarray  # share of returns that came back in several parts, or classed as vegetation
    water: np.ndarray
    measured: np.ndarray  # cells with a ground return in or next to them
    low: np.ndarray | None = None  # the lowest return in each cell, metres


def rasterise(P: Points, grid: Grid) -> Rasters:
    from .. import nd as ndimage
    n = grid.n
    r, c = grid.rc(P.x, P.z)
    i = (np.clip(np.rint(r), 0, n - 1) * n + np.clip(np.rint(c), 0, n - 1)).astype(np.int64)
    count = np.bincount(i, minlength=n * n).astype(np.float32)

    def mean(mask, v):
        s = np.bincount(i[mask], weights=v[mask].astype(np.float64), minlength=n * n)
        k = np.bincount(i[mask], minlength=n * n)
        with np.errstate(invalid="ignore", divide="ignore"):
            return np.where(k > 0, s / k, np.nan).reshape(n, n).astype(np.float32)

    g = np.isin(P.cls, GROUND)
    ground = mean(g, P.y)
    measured = ndimage.binary_dilation(np.isfinite(ground), iterations=2)
    ground = fill(ground)

    # the surface: near the top of the points in each cell (the 92nd percentile sheds wires and single twigs)
    o = np.lexsort((P.y, i))
    ii, yy = i[o], P.y[o]
    ends = np.searchsorted(ii, np.arange(n * n), side="right")
    starts = np.searchsorted(ii, np.arange(n * n), side="left")
    k = ends - starts
    top = np.full(n * n, np.nan, np.float32)
    has = k > 0
    top[has] = yy[(starts[has] + np.minimum(k[has] - 1, np.floor(k[has] * 0.92).astype(np.int64)))]
    low = np.full(n * n, np.nan, np.float32)
    low[has] = yy[starts[has]]
    top = top.reshape(n, n)
    holes = ~np.isfinite(top)
    near = ndimage.generic_filter(np.where(holes, -1e9, top), np.max, size=3) if n <= 256 else ndimage.maximum_filter(np.where(holes, -1e9, top), size=3)
    top = np.where(holes & (near > -1e8), near, top)
    surface = np.fmax(np.where(np.isfinite(top), top, ground), ground)

    v = P.intensity.astype(np.float32)
    lo, hi = np.percentile(v[g][:: max(1, g.sum() // 200000)], [1, 98]) if g.any() else (0, 1)
    inten = np.clip((mean(g | (P.ret == P.nret), v) - lo) / max(hi - lo, 1), 0, 1.5)
    inten = fill(inten)

    c1 = np.maximum(count, 1)
    share = lambda m: (np.bincount(i[m], minlength=n * n) / c1).reshape(n, n).astype(np.float32)
    veg = share(np.isin(P.cls, (3, 4, 5)) | ((P.nret > 1) & ~np.isin(P.cls, (2, 6))))
    return Rasters(ground, surface, inten, share(P.cls == 6), veg, share(P.cls == 9), measured, low.reshape(n, n))
