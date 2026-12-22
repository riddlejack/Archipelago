"""How tall what grows there is, everywhere on Earth: the 1 m canopy height map read from satellite pictures by Meta and the
World Resources Institute (version 2). Whole metres, no forest left out for want of a laser."""

from __future__ import annotations

import math
from dataclasses import dataclass

import numpy as np

from ..geo import Frame
from ..raster import Grid
from .dem import read_cog

URL = "https://dataforgood-fb-data.s3.amazonaws.com/forests/v2/global/dinov3_global_chm_v2_ml3/chm/{k}.tif"
CREDIT = ("Canopy Height Maps v2, Meta and World Resources Institute, imagery © Vantor 2016 (CC BY 4.0)", "https://registry.opendata.aws/dataforgood-fb-forestsv2/")
ZOOM = 10


@dataclass
class Canopy:
    """top: metres to the tallest leaves in each cell (their mean where cells are over 20 m). cover: the share of the cell under
    anything over 2 m. Both are nought where nothing stands."""
    top: np.ndarray
    cover: np.ndarray


def _keys(frame: Frame, grid: Grid) -> list[str]:
    x, z = grid.centres()
    s = max(1, grid.n // 24)
    la, lo = frame.latlon(x[::s, ::s], z[::s, ::s])
    n = 2**ZOOM
    X = np.floor((np.asarray(lo) + 180) / 360 * n).astype(int) % n
    r = np.radians(np.clip(la, -85, 85))
    Y = np.floor((1 - np.arcsinh(np.tan(r)) / math.pi) / 2 * n).astype(int)
    out: dict[str, int] = {}
    for a, b in zip(X.ravel(), Y.ravel()):
        k = "".join(str(((a >> i) & 1) | (((b >> i) & 1) << 1)) for i in range(ZOOM - 1, -1, -1))
        out[k] = out.get(k, 0) + 1
    return sorted(out, key=out.get, reverse=True)


def height(frame: Frame, grid: Grid) -> Canopy | None:
    """None where the map has no tile."""
    urls = [URL.format(k=k) for k in _keys(frame, grid)]
    k = int(round(grid.cell / 2)) if 3 < grid.cell < 20 else 1  # a cell's tallest tree, not its average
    fine = Grid(grid.half, grid.n * k, grid.cx, grid.cz)
    a = read_cog(urls, frame, fine, nodata=255, resampling="bilinear" if grid.cell < 20 else "average", coarse=1.3)
    if a is None or not np.isfinite(a).any():
        return None
    a = np.nan_to_num(a[0])
    a[a > 110] = 0
    if k == 1:
        return Canopy(a, np.clip(a / 2, 0, 1) if grid.cell >= 20 else (a > 2).astype(np.float32))
    q = a.reshape(grid.n, k, grid.n, k)
    return Canopy(q.max((1, 3)), (q > 2).mean((1, 3), dtype=np.float32))
