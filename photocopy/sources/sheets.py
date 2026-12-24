"""Countries that give their laser surveys away not as points but as two sheets of 1 m: the bare ground, and the top of all that stands on it.

Canada and New Zealand have joined every flight they have into one pair of sheets for the whole country. What lies between the two is
every roof and every tree in its true height and shape. The sheets don't say which is which, but a roof lies in planes and a crown
never does. They know nothing of how bright the ground is in the infrared, so `intensity` stays empty.
"""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor

import numpy as np
from pyproj import Transformer
from scipy import ndimage

from ..geo import Frame
from ..raster import Grid, fill
from .dem import read_cog
from .lidar import Rasters

CANADA = "https://canelevation-dem.s3.ca-central-1.amazonaws.com/hrdem-mosaic-{m}m/{t}-mosaic-{m}m-{what}.tif"
ZEALAND = "https://nz-elevation.s3.ap-southeast-2.amazonaws.com/new-zealand/new-zealand/{what}_1m/2193/{t}.tiff"
CREDIT = {
    "CA": ("High Resolution Digital Elevation Model Mosaic, Natural Resources Canada (Open Government Licence - Canada)", "https://open.canada.ca/data/en/dataset/0fe65119-e96e-4a57-8bfe-9d9245fba06b"),
    "NZ": ("New Zealand LiDAR 1m DEM and DSM, Toitū Te Whenua Land Information New Zealand (CC BY 4.0)", "https://www.linz.govt.nz/products-services/data/types-linz-data/elevation-data"),
}
NAME = {"CA": "High Resolution Digital Elevation Model of Canada", "NZ": "New Zealand LiDAR 1m"}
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


def scan(frame: Frame, grids: list[Grid], cc: str | None) -> list[Rasters] | None:
    """The near and the middle ring as a laser saw them, or None where the country has no such sheets or nobody flew here."""
    urls = {"CA": _canada, "NZ": _zealand}.get(cc)
    if urls is None:
        return None
    with ThreadPoolExecutor(4) as pool:
        got = list(pool.map(lambda j: read_cog(urls(frame, *j), frame, j[0]), [(g, what) for g in grids for what in ("ground", "top")]))
    got = [None if a is None else np.where((a[0] < -500) | (a[0] > 9000), np.nan, a[0]) for a in got]
    if got[0] is None or got[1] is None or (np.isfinite(got[0]) & np.isfinite(got[1])).mean() < LEAST:
        return None
    return [rasters(got[2 * i], got[2 * i + 1], g.cell) if got[2 * i] is not None and got[2 * i + 1] is not None else None for i, g in enumerate(grids)]
