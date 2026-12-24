"""Countries that give their laser surveys away not as points but as two sheets of 1 m or finer: the bare ground, and the top of all that stands on it.

Canada and New Zealand have joined every flight they have into one pair of sheets for the whole country, Scotland hands them out flight by flight. What lies between the two is
every roof and every tree in its true height and shape. The sheets don't say which is which, but a roof lies in planes and a crown
never does. They know nothing of how bright the ground is in the infrared, so `intensity` stays empty.
"""

from __future__ import annotations

import re
from concurrent.futures import ThreadPoolExecutor

import numpy as np
from pyproj import Transformer
from scipy import ndimage

from .. import net
from ..geo import Frame
from ..raster import Grid, fill
from .dem import read_cog
from .lidar import Rasters

CANADA = "https://canelevation-dem.s3.ca-central-1.amazonaws.com/hrdem-mosaic-{m}m/{t}-mosaic-{m}m-{what}.tif"
ZEALAND = "https://nz-elevation.s3.ap-southeast-2.amazonaws.com/new-zealand/new-zealand/{what}_1m/2193/{t}.tiff"
SCOTLAND = "https://srsp-open-data.s3.eu-west-2.amazonaws.com/"
FLIGHTS = ("national-lidar-programme", "orkney-islands-council-23", "phase-6", "phase-5", "phase-4", "phase-3", "phase-2", "phase-1")  # the newest first
CREDIT = {
    "GB": ("Scottish Public Sector LiDAR, © Crown copyright Scottish Government, SEPA, Fugro and Scottish Water (Open Government Licence v3.0)", "https://remotesensingdata.gov.scot/"),
    "CA": ("High Resolution Digital Elevation Model Mosaic, Natural Resources Canada (Open Government Licence - Canada)", "https://open.canada.ca/data/en/dataset/0fe65119-e96e-4a57-8bfe-9d9245fba06b"),
    "NZ": ("New Zealand LiDAR 1m DEM and DSM, Toitū Te Whenua Land Information New Zealand (CC BY 4.0)", "https://www.linz.govt.nz/products-services/data/types-linz-data/elevation-data"),
}
NAME = {"GB": "Scottish Public Sector LiDAR", "CA": "High Resolution Digital Elevation Model of Canada", "NZ": "New Zealand LiDAR 1m"}
LEAST = .4  # share of the near square that has to be flown
TALL = 2.0  # metres from which a thing is a roof or a crown


def _ends(frame: Frame, grid: Grid, crs: str) -> tuple[np.ndarray, np.ndarray]:
    a = np.array([-1, 0, 1]) * grid.half
    x, z = (q.ravel() for q in np.meshgrid(a + grid.cx, a + grid.cz))
    return Transformer.from_crs(frame.crs, crs, always_xy=True).transform(x, -z)


def _canada(frame: Frame, grid: Grid, what: str) -> list[str]:
    """Squares of 500 km, counted from the west and the south."""
    E, N = _ends(frame, grid, "EPSG:3979")
    at = sorted(set(zip((np.floor(E / 5e5) + 6).astype(int).tolist(), (np.ceil(N / 5e5) + 2).astype(int).tolist())))
    return [CANADA.format(m=1 if grid.cell < 3 else 2, t=f"{c}_{r}", what={"ground": "dtm", "top": "dsm"}[what]) for c, r in at]


LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ"  # (map sheets leave out I and O)


def _zealand(frame: Frame, grid: Grid, what: str) -> list[str]:
    """Sheets of the country's 1:50,000 map: AS21 lies in the north, CJ10 in the south."""
    E, N = _ends(frame, grid, "EPSG:2193")
    at = sorted(set(zip(np.floor((E - 988000) / 24000).astype(int).tolist(), (np.floor((6234000 - N) / 36000) + LETTERS.index("S")).astype(int).tolist())))
    return [ZEALAND.format(t=f"{LETTERS[r // 24]}{LETTERS[r % 24]}{c:02d}", what={"ground": "dem", "top": "dsm"}[what]) for c, r in at if 0 <= r < 24 * 24 and c >= 0]


def corner(name: str) -> tuple[float, float, float] | None:
    """West and south of a square of the British grid and how long its sides are, from its name: NT27, NS16NE or NG2003, as metres."""
    m = re.match(r"([A-HJ-Z])([A-HJ-Z])(\d+)([NS][EW])?(?=_|$)", name)
    if not m or len(m[3]) % 2:
        return None
    a, b = ("ABCDEFGHJKLMNOPQRSTUVWXYZ".index(q) for q in m.group(1, 2))
    E, N = ((a - 2) % 5 * 5 + b % 5) * 1e5, (19 - a // 5 * 5 - b // 5) * 1e5
    k = len(m[3]) // 2
    side = 1e5 / 10**k
    E, N = E + int(m[3][:k]) * side, N + int(m[3][k:]) * side
    if m[4]:
        side /= 2
        E, N = E + side * (m[4][1] == "E"), N + side * (m[4][0] == "N")
    return E, N, side


def _named(E: float, N: float) -> str:
    """The hundred kilometres a spot lies in and its first figure east, with which the name of every square there begins."""
    e, n = int(E // 1e5) + 10, int(N // 1e5) + 5
    L = "ABCDEFGHJKLMNOPQRSTUVWXYZ"
    return L[(4 - n // 5) * 5 + e // 5] + L[(4 - n % 5) * 5 + e % 5] + str(int(E % 1e5 // 1e4))


def _scotland(frame: Frame, grid: Grid, what: str) -> list[str]:
    E, N = _ends(frame, grid, "EPSG:27700")
    if N.max() < 5.3e5 or E.max() < 0:
        return []
    w, s, e, n = E.min(), N.min(), E.max(), N.max()
    begin = sorted({_named(x, y) for x in {w, e, (w + e) / 2} for y in {s, n} if x >= 0})
    out = []
    folders = [f"lidar/{f}/{'dtm' if what == 'ground' else 'dsm'}/27700/gridded/{b}" for f in FLIGHTS for b in begin]
    with ThreadPoolExecutor(8) as pool:
        for got in pool.map(_listed, folders):
            for k in got:
                if (c := corner(k.rsplit("/", 1)[1])) and c[0] < e and c[0] + c[2] > w and c[1] < n and c[1] + c[2] > s:
                    out.append(SCOTLAND + k)
    return out


def _listed(prefix: str) -> list[str]:
    out, more = [], None
    while True:
        raw = net.get(SCOTLAND, params={"list-type": "2", "prefix": prefix, **({"continuation-token": more} if more else {})}).decode()
        out += re.findall(r"<Key>([^<]+\.tif)</Key>", raw)
        m = re.search(r"<NextContinuationToken>([^<]+)</NextContinuationToken>", raw)
        if not m:
            return out
        more = m[1]


def kinds(h: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """What share of each cell is roof and what share is leaves, from how high things stand over the ground (cells of about a metre)."""
    tall = h > TALL
    # a spot in a plane is as high as the mean of those round it, however steep the roof
    off = np.where(tall, np.minimum(np.abs(h - ndimage.uniform_filter(h, 3)), 1.5), 1.5)
    off = ndimage.minimum_filter(ndimage.uniform_filter(off, 3), 3)  # the smoothest patch that reaches a cell speaks for it, or a house would be leaves along its eaves
    roof = tall & (off < .13)
    roof &= ndimage.binary_dilation(ndimage.binary_opening(roof, np.ones((5, 5))), np.ones((3, 3)))  # (the top of a single crown may be smooth for three metres, not for five)
    veg = np.where(tall & ~roof, np.clip((off - .08) / .25, .3, 1), 0).astype(np.float32)
    return roof.astype(np.float32), np.where((h > .4) & ~tall, .3, veg).astype(np.float32)


def rasters(ground: np.ndarray, top: np.ndarray, cell: float) -> Rasters:
    """The two sheets as a scan. NaN where nobody flew."""
    measured = np.isfinite(ground)
    ground = fill(ground)
    top = np.fmax(np.where(np.isfinite(top), top, ground), ground)
    h = top - ground
    if cell < 3:  # wires, and a bird
        low = ndimage.grey_opening(h, 3)
        top = np.where((h > 4) & (low < 1), ground + low, top)
        h = top - ground
    # a lake was drawn dead level into the ground
    flat = ndimage.maximum_filter(ground, 5) - ndimage.minimum_filter(ground, 5) < .015
    water = ndimage.binary_opening(flat & measured & (h < TALL), iterations=3 if cell < 3 else 1)
    top = np.where(water, ground, top)
    h = top - ground
    if cell < 3:
        roof, veg = kinds(h)
    else:
        roof, veg = np.zeros_like(h), (h > TALL).astype(np.float32)
    return Rasters(ground.astype(np.float32), top.astype(np.float32), None, roof, veg, water.astype(np.float32), ndimage.binary_dilation(measured, iterations=2))


def _read(urls: list[str], frame: Frame, grid: Grid) -> np.ndarray | None:
    """One sheet of a ring, the first of `urls` on top."""
    out = np.full((grid.n, grid.n), np.nan, np.float32)
    with ThreadPoolExecutor(8) as pool:
        for i in range(0, len(urls), 16):
            for a in pool.map(lambda u: read_cog([u], frame, grid), urls[i:i + 16]):
                if a is not None:
                    out = np.where(np.isfinite(out) | (a[0] < -500) | (a[0] > 9000), out, a[0])
            if np.isfinite(out).all():
                break
    return out if np.isfinite(out).any() else None


def scan(frame: Frame, grids: list[Grid], cc: str | None) -> list[Rasters] | None:
    """The near and the middle ring as a laser saw them, or None where the country has no such sheets or nobody flew here."""
    urls = {"CA": _canada, "NZ": _zealand, "GB": _scotland}.get(cc)
    if urls is None:
        return None

    def sheets(g):
        with ThreadPoolExecutor(2) as two:
            return list(two.map(lambda what: _read(urls(frame, g, what), frame, g), ("ground", "top")))
    near = sheets(grids[0])
    if near[0] is None or near[1] is None or (np.isfinite(near[0]) & np.isfinite(near[1])).mean() < LEAST:
        return None
    return [rasters(*got, g.cell) if got[0] is not None and got[1] is not None else None for g, got in zip(grids, [near, *map(sheets, grids[1:])])]
