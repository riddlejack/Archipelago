"""How tall buildings are where nobody has mapped them: Google's Open Buildings 2.5D Temporal, read from Sentinel-2 pictures
for Africa, South and Southeast Asia, Latin America and the Caribbean. Half-metre pixels that see about as much as four-metre
ones would, a sheet a year from 2016 to 2023.

A sheet is cut by S2 cell and UTM zone. The manifest of each piece says which file covers what."""

from __future__ import annotations

import math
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
    """None where the map does not reach."""
    urls = _files(frame, grid)
    a = read_cog(urls, frame, grid, bands=(2, 3), coarse=1.3) if urls else None
    if a is None or not np.isfinite(a).any():
        return None
    tall, sure = np.nan_to_num(a)
    return Heights(grid, tall, sure)
