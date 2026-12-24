"""New Zealand from the air: every town and most of the country, photographed again every few years and given away, 5 to 40 cm a pixel.

Each flight is a folder of squares, named after the country's 1:50,000 map and the square's place on that sheet. So which squares show a spot can be
told from their names alone, and only those are opened.
"""

from __future__ import annotations

import re
from concurrent.futures import ThreadPoolExecutor

import numpy as np

from .. import net
from ..geo import Frame
from ..raster import Grid
from .dem import read_cog
from .sheets import LETTERS, _ends

HOME = "https://nz-imagery.s3.ap-southeast-2.amazonaws.com/"
CREDIT = ("New Zealand aerial imagery, Toitū Te Whenua Land Information New Zealand and the councils that had it flown (CC BY 4.0)", "https://www.linz.govt.nz/products-services/data/types-linz-data/aerial-imagery")
SINCE = 2010  # older pictures show another town
WIDE, HIGH = 24000.0, 36000.0  # metres of a sheet of the map
MOST = 48  # squares opened for one picture


def _listed(prefix: str, folders: bool) -> list[str]:
    out, more = [], None
    while True:
        raw = net.get(HOME, params={"list-type": "2", "prefix": prefix, **({"delimiter": "/"} if folders else {}), **({"continuation-token": more} if more else {})}).decode()
        out += re.findall(r"<CommonPrefixes><Prefix>([^<]+)</Prefix>" if folders else r"<Key>([^<]+\.tiff)</Key>", raw)
        m = re.search(r"<NextContinuationToken>([^<]+)</NextContinuationToken>", raw)
        if not m:
            return out
        more = m[1]


def flown(folder: str) -> tuple[int, float]:
    """The last year of a flight and the metres of its pixels, from its name: auckland/auckland_2022-2023_0.075m/."""
    m = re.search(r"_(\d{4})(?:-(\d{4}))?(?:_[^/]*)?_([\d.]+)m/$", folder)
    return (int(m[2] or m[1]), float(m[3])) if m else (0, 99.0)


def square(key: str) -> tuple[float, float, float, float] | None:
    """West, south, east and north of a picture (metres of the national grid), from its name: BA32_1000_0113.tiff."""
    m = re.search(r"([A-Z])([A-Z])(\d\d)_(\d+)_(\d+)\.tiff$", key)
    if not m or len(m[5]) % 2:
        return None
    n, half = 50000 // int(m[4]), len(m[5]) // 2
    row, col = int(m[5][:half]) - 1, int(m[5][half:]) - 1
    north = 6234000 - HIGH * (LETTERS.index(m[1]) * 24 + LETTERS.index(m[2]) - LETTERS.index("S")) - row * HIGH / n
    west = 988000 + WIDE * int(m[3]) + col * WIDE / n
    return west, north - HIGH / n, west + WIDE / n, north


def pictures(frame: Frame, grid: Grid) -> list[list[str]]:
    """The squares that show some of a ring, flight by flight, the newest first."""
    E, N = _ends(frame, grid, "EPSG:2193")
    w, s, e, n = E.min(), N.min(), E.max(), N.max()
    rows = range(int((6234000 - n) // HIGH), int((6234000 - s) // HIGH) + 1)
    maps = [f"{LETTERS[(r + 16) // 24]}{LETTERS[(r + 16) % 24]}{c:02d}" for r in rows if r >= 0 for c in range(int((w - 988000) // WIDE), int((e - 988000) // WIDE) + 1) if c >= 0]  # (S is the 17th letter)
    with ThreadPoolExecutor(24) as pool:
        folders = [f for got in pool.map(lambda r: _listed(r, True), _listed("", True)) for f in got]
        folders = sorted((f for f in folders if flown(f)[0] >= SINCE and flown(f)[1] <= max(.6, .3 * grid.cell)), key=lambda f: -flown(f)[0])
        keys = list(pool.map(lambda q: _listed(f"{q[0]}rgb/2193/{q[1]}", False), [(f, m) for f in folders for m in maps]))
    out = []
    for i, f in enumerate(folders):
        here = [k for got in keys[i * len(maps):(i + 1) * len(maps)] for k in got if (b := square(k)) and b[0] < e and b[2] > w and b[1] < n and b[3] > s]
        if here:
            out.append(here)
    return out


def picture(frame: Frame, grid: Grid) -> np.ndarray | None:
    """A ring's ground in colour, 0 to 1 as a screen shows it, or None where a good part of it was never flown."""
    out = np.full((grid.n, grid.n, 3), np.nan, np.float32)
    left = MOST
    with ThreadPoolExecutor(8) as pool:
        for keys in pictures(frame, grid):
            if len(keys) > left:
                continue
            left -= len(keys)
            for i in range(0, len(keys), 8):  # (each comes as large as the ring: all at once they filled the memory)
                for a in pool.map(lambda k: read_cog([HOME + k], frame, grid, bands=(1, 2, 3), coarse=1.5), keys[i:i + 8]):
                    if a is not None:
                        new = np.isnan(out[..., 0]) & (a.max(0) > 2)
                        out[new] = a[:, new].T / 255
            if np.isfinite(out[..., 0]).mean() > .995:
                break
    here = np.isfinite(out[..., 0])
    if here.mean() < .8:
        return None
    return np.where(here[..., None], out, np.nanmedian(out[here], 0)).astype(np.float32)
