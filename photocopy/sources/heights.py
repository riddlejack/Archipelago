"""How tall buildings are where nobody has mapped them: Google's Open Buildings 2.5D Temporal, read from Sentinel-2 pictures
for Africa, South and Southeast Asia, Latin America and the Caribbean. Half-metre pixels that see about as much as four-metre
ones would, a sheet a year from 2016 to 2023.

A sheet is cut by S2 cell and UTM zone. The manifest of each piece says which file covers what."""

from __future__ import annotations

import io
import math
from collections import Counter
from dataclasses import dataclass

import numpy as np
import shapely
from pyproj import Transformer

from .. import net
from ..geo import Frame
from ..raster import Grid
from .dem import read_cog

ROOT = "https://storage.googleapis.com/open-buildings-temporal-data/v1/"
CREDIT = ("Open Buildings 2.5D Temporal, Google Research (CC BY 4.0)", "https://sites.research.google/gr/open-buildings/temporal/")
YEAR = 2023


@dataclass
class Heights:
    """tall: metres above the ground. sure: how sure the map is that a building stands there, 0 to 1. Both nought where it has nothing."""
    grid: Grid
    tall: np.ndarray
    sure: np.ndarray


def _token(lat: float, lon: float) -> str:
    """The S2 cell of level 2 that holds a point, as the files name it."""
    la, lo = math.radians(lat), math.radians(lon)
    p = (math.cos(la) * math.cos(lo), math.cos(la) * math.sin(lo), math.sin(la))
    a = max(range(3), key=lambda i: abs(p[i]))
    face = a + (3 if p[a] < 0 else 0)
    x, y, z = p
    u, v = ((y / x, z / x), (-x / y, z / y), (-x / z, -y / z), (z / x, y / x), (z / y, -x / y), (-y / z, -x / z))[face]
    i, j = (min(3, int(4 * (math.sqrt(1 + 3 * s) / 2 if s >= 0 else 1 - math.sqrt(1 - 3 * s) / 2))) for s in (u, v))
    turn, cell = face & 1, face
    for bit in (1, 0):  # along the Hilbert curve
        q = ((0, 1, 3, 2), (0, 3, 1, 2), (2, 3, 1, 0), (2, 1, 3, 0))[turn][(i >> bit & 1) << 1 | (j >> bit & 1)]
        cell, turn = cell << 2 | q, turn ^ (1, 0, 0, 3)[q]
    return f"{cell << 1 | 1:02x}"


def _files(frame: Frame, grid: Grid) -> list[str]:
    """The files that cover a ring."""
    t = np.array([-1.0, 0, 1]) * grid.half
    x, z = np.meshgrid(t + grid.cx, t + grid.cz)
    la, lo = (a.ravel() for a in frame.latlon(x, z))
    sheets = {(_token(a, b + d), int((b + d + 180) // 6) % 60 + 1, a >= 0) for a, b in zip(la, lo) for d in (-.3, 0, .3)}  # a cell near a zone's edge may lie in either

    def one(s):
        cell, zone, north = s
        epsg = (32600 if north else 32700) + zone
        m = net.get_json(f"{ROOT}manifests/{cell}_EPSG_{epsg}_{YEAR}_06_30.json", missing_ok=True, tries=2)
        if not m:
            return []
        X, Y = Transformer.from_crs(4326, epsg, always_xy=True).transform(lo, la)
        out, start = [], m["uriPrefix"].split("/v1/", 1)[1]
        for r in (r for s in m["tilesets"] for r in s["sources"]):
            f, d = r["affineTransform"], r["dimensions"]
            w, n = f["translateX"], f["translateY"]
            if w < max(X) and w + d["width"] * f["scaleX"] > min(X) and n > min(Y) and n + d["height"] * f["scaleY"] < max(Y):
                out.append(ROOT + start + r["uris"][0])
        return out
    return [u for got in net.many(one, sorted(sheets)) for u in got]


def read(frame: Frame, grid: Grid) -> Heights | None:
    """None where the map does not reach. Kept in the cache, in quarters of a metre."""
    p = net.cache_path(f"{ROOT}{YEAR}#{frame.lat:.6f},{frame.lon:.6f},{grid}", ".npz")
    if not p.is_file():
        got = [a for a in net.many(lambda u: read_cog([u], frame, grid, bands=(2, 3), coarse=1.3), _files(frame, grid)) if a is not None]
        if not got:
            return None
        a = np.nan_to_num(np.fmax.reduce(got))
        raw = io.BytesIO()
        np.savez_compressed(raw, tall=np.rint(np.clip(a[0], 0, 100) * 4).astype(np.uint16), sure=np.rint(np.clip(a[1], 0, 1) * 255).astype(np.uint8))
        net._keep(p, raw.getvalue())
    with np.load(p) as a:
        return Heights(grid, a["tall"] / np.float32(4), a["sure"] / np.float32(255)) if a["sure"].any() else None


def level(tall: np.ndarray, sure: np.ndarray, area: float) -> float | None:
    """How tall the building on an outline of `area` square metres is, from the pixels inside it. None where the map saw no building.

    Set against 8,199 buildings of fifteen cities whose height or number of floors is known, the height that seven pixels in ten
    lie under does best. The map draws the lowest too low, blocks of ten to twenty floors a sixth too tall and nothing over a
    hundred metres, and a neighbour's height spills over a small house. With that put right, and `lift`'s correction for the
    place, half of them come out within three metres of the truth. Now and then it misses a tower altogether."""
    if not tall.size or sure.mean() < .2 or (q := float(np.percentile(tall, 70))) < 2:
        return None
    h = float(np.interp(q, (2, 4, 6, 12, 16, 25, 37, 57, 75, 85, 95, 100), (3.2, 4.6, 6.6, 11.8, 15.2, 22, 32, 49, 64, 75, 87, 94)))
    most = 2 * math.sqrt(area) if area < 250 else 99
    return h if h < most else most + (h - most) * .3


def _under(m: Heights, g) -> tuple[np.ndarray, ...]:
    """The samples on an outline: where they lie, metres tall, how sure."""
    x0, z0, x1, z1 = g.bounds
    (r0, r1), (c0, c1) = ((max(int(a), 0), min(int(b) + 2, m.grid.n)) for a, b in zip(m.grid.rc(x0, z0), m.grid.rc(x1, z1)))
    t = (np.arange(max(r1, c1)) + .5) * m.grid.cell - m.grid.half
    X, Z = np.meshgrid(t[c0:c1] + m.grid.cx, t[r0:r1] + m.grid.cz)
    on = shapely.contains_xy(g, X, Z)
    if on.sum() < 3:  # smaller than the samples lie apart
        r, q = (int(np.clip(round(float(v)), 0, m.grid.n - 1)) for v in m.grid.rc(g.centroid.x, g.centroid.y))
        return np.array([g.centroid.x]), np.array([g.centroid.y]), m.tall[r:r + 1, q], m.sure[r:r + 1, q]
    return X[on], Z[on], m.tall[r0:r1, c0:c1][on], m.sure[r0:r1, c0:c1][on]


def _tower(g, x, z, tall, sure):
    """A large outline is often a tower on a low hall. Where the pixels say so: the tower and its height, the hall and its."""
    lo, hi = np.percentile(tall, (30, 92))
    if hi < 1.8 * lo + 8 or len(tall) < 30 or g.geom_type != "Polygon":
        return None
    up = tall > (lo + hi) / 2
    r = np.asarray(g.minimum_rotated_rectangle.exterior.coords)
    d = (r[1] - r[0]) / max(math.hypot(*(r[1] - r[0])), 1e-6)
    P = np.column_stack([x, z])
    P0 = P[up].mean(0)
    A = (P - P0) @ np.array([[d[0], -d[1]], [d[1], d[0]]])
    (a0, b0), (a1, b1) = np.percentile(A[up], 6, axis=0), np.percentile(A[up], 94, axis=0)
    inside = (A[:, 0] > a0) & (A[:, 0] < a1) & (A[:, 1] > b0) & (A[:, 1] < b1)
    if up[inside].mean() < .7:  # not one tower
        return None
    box = shapely.Polygon([P0 + a * d + b * np.array([-d[1], d[0]]) for a, b in ((a0, b0), (a1, b0), (a1, b1), (a0, b1))])
    top, hall = g.intersection(box), g.difference(box.buffer(.02, join_style="mitre"))
    off = (A[:, 0] < a0 - 4) | (A[:, 0] > a1 + 4) | (A[:, 1] < b0 - 4) | (A[:, 1] > b1 + 4)  # the tower's height spills over
    if top.geom_type != "Polygon" or hall.is_empty or top.area < 150 or hall.area < 150 or off.sum() < 8:
        return None
    h, k = level(tall[inside], sure[inside], top.area), level(tall[off], np.ones(1), hall.area)
    return (top, h, hall, k) if h and k and h > k + 6 else None


def told(p: dict) -> float | None:
    """The height somebody mapped, or what the floors they counted come to."""
    return p.get("height") or (p["num_floors"] * 3.15 + .6 if p.get("num_floors") else None)


def _fillers(features: list) -> set:
    """Heights that are no measurement: one number given to hundreds of buildings, most of all that have any."""
    n = Counter(f.props["height"] for f in features if f.props.get("height") and not f.props.get("num_floors"))
    return {h for h, k in n.items() if k > 150 and k > .4 * sum(n.values())}


def maps(frame: Frame, grids: list[Grid]) -> list[Heights | None]:
    """The near ring in two-metre samples and the next in four-metre ones; none where the map does not reach."""
    if not -56 < frame.lat < 38:
        return []
    got = [read(frame, Grid(g.half, int(g.half / c), g.cx, g.cz)) for g, c in zip(grids, (1, 2))]
    return got if any(got) else []


def lift(maps: list[Heights | None], near: list, mid: list) -> tuple[int, float]:
    """Give every building without a height or a number of floors a `seen_height`. Where the map knows enough heights, it says how
    far off this place's are as a whole. Returns how many got one, and that correction."""
    for f in near + mid:
        if (f.props.get("height") or 99) < 2 * (f.props.get("num_floors") or 0):
            f.props["height"] = None  # somebody wrote the floors down twice
    filler, all_, close = _fillers(near + mid), {}, {id(f) for f in near}
    for f in near + mid:  # the near one first: it is the one that gets drawn
        if f.geom.geom_type in ("Polygon", "MultiPolygon"):
            all_.setdefault(f.props["id"], []).append(f)
    want = sorted(all_.values(), key=lambda v: math.hypot(v[0].geom.centroid.x, v[0].geom.centroid.y) ** 1.45 / math.sqrt(v[0].geom.area + 1))[:len(near) + 14000]
    seen, off = [], []
    for same in want:  # those that cover the most of the view: a city has two hundred thousand
        g, p = same[0].geom, same[0].props
        c = g.centroid
        m = next((m for m in maps if m and m.grid.contains(c.x, c.y, 6)), None)
        if m is None:
            continue
        x, z, tall, sure = _under(m, g)
        h = level(tall, sure, g.area)
        real = told(p)
        if real and p.get("height") not in filler:
            if h and 2.5 < real < 95 and g.area > 30:
                off.append(math.log(real / h))
        elif h:
            low = _tower(g, x, z, tall, sure) if g.area > 600 and not p.get("has_parts") else None
            seen.append((same, low[1] if low else h))
            if low:
                hall = []
                for f in same:
                    hall.append(type(f)(low[2], {**f.props, "id": f"{p['id']}/low", "names": None}))
                    (near if id(f) in close else mid).append(hall[-1])
                    f.geom = low[0]
                seen.append((hall, low[3]))
    k = math.exp(float(np.clip(np.median(off) * len(off) / (len(off) + 30), -.3, .3))) if off else 1.0
    for same, h in seen:
        for f in same:
            f.props["seen_height"] = round(h * k, 1)
            f.props["height"] = None  # a filler goes
    return len(seen), k
