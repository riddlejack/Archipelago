"""Which of the world's 846 ecoregions a place is in, from the RESOLVE map of 2017. A small copy, a twentieth of a degree a
cell, ships with the package (viewer/tools/ecoregions.py bakes it), so nothing is asked of the network."""

from __future__ import annotations

import functools
import json
import lzma
import math
from pathlib import Path
from typing import NamedTuple

import numpy as np

CREDIT = ("Ecoregions 2017 © RESOLVE, Dinerstein et al. 2017 (CC BY 4.0)", "https://ecoregions.appspot.com/")
SHIPPED = Path(__file__).with_name("ecoregions.xz")
BIOMES = {1: "Tropical and subtropical moist broadleaf forests", 2: "Tropical and subtropical dry broadleaf forests", 3: "Tropical and subtropical conifer forests",
          4: "Temperate broadleaf and mixed forests", 5: "Temperate conifer forests", 6: "Boreal forests and taiga", 7: "Tropical and subtropical grasslands, savannas and shrublands",
          8: "Temperate grasslands, savannas and shrublands", 9: "Flooded grasslands and savannas", 10: "Montane grasslands and shrublands", 11: "Tundra",
          12: "Mediterranean forests, woodlands and scrub", 13: "Deserts and xeric shrublands", 14: "Mangroves"}
ICE = "Rock and Ice"


class Region(NamedTuple):
    name: str
    biome: int
    realm: str


@functools.lru_cache(1)
def _map():
    """Cell size, rows, columns, where along the rows the number changes, to what, and who the numbers are."""
    raw = lzma.decompress(SHIPPED.read_bytes())
    end = raw.index(b"\n")
    head = json.loads(raw[:end])
    ny, nx = head["shape"]
    n = -(-ny * nx // 8)
    starts = np.flatnonzero(np.unpackbits(np.frombuffer(raw, np.uint8, n, end + 1), count=ny * nx))
    return head["cell"], ny, nx, starts, np.frombuffer(raw, "<u2", offset=end + 1 + n), [Region(*v) for v in head["names"]]


def regions() -> list[Region]:
    return _map()[5]


def at(lat: float, lon: float, skip=lambda r: False) -> tuple[Region, float]:
    """The ecoregion here, or the nearest one on land that `skip` does not refuse, and how many km off it is."""
    cell, ny, nx, starts, to, names = _map()
    r, c = (90 - lat) / cell - .5, (lon + 180) / cell - .5  # in cells, from the middle of the first
    refused = np.array([True] + [bool(skip(n)) for n in names])
    for reach in (0, 2, 12, 80, 500, ny):
        rows = np.arange(max(0, round(r) - reach), min(ny, round(r) + reach + 1))
        wide = min(nx // 2, int(reach / max(math.cos(math.radians(lat)), .02)))
        cols = np.arange(round(c) - wide, round(c) + wide + 1)
        flat = rows[:, None] * nx + cols % nx
        i = np.searchsorted(starts, flat, "right") - 1
        v = np.where(i < 0, 0, to[i])
        d = np.hypot(rows[:, None] - r, (cols - c) * math.cos(math.radians(lat)))
        d[refused[v]] = np.inf
        if d.size and np.isfinite(d.min()) and (reach == 0 or d.min() <= reach or reach == ny):
            return names[v.flat[d.argmin()] - 1], 0.0 if reach == 0 else float(d.min()) * cell * 111.2
    raise LookupError("no land")
