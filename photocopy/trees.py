"""Trees: one record per tree, measured from LiDAR where it flew, mapped or scattered by land cover elsewhere."""

from __future__ import annotations

import numpy as np
from scipy import ndimage

from .raster import Grid

BROAD, CONIFER, PALM, CYPRESS, SHRUB, BARE = range(6)


def from_canopy(grid: Grid, height: np.ndarray, mask: np.ndarray, min_h: float = 2.6) -> np.ndarray:
    """Local tops of the canopy and the crown each one owns. Rows of x, z, height, crown radius."""
    h = np.where(mask, height, 0).astype(np.float32)
    s = ndimage.gaussian_filter(h, max(0.4, 0.55 / grid.cell))
    # a tall tree claims a wider neighbourhood
    tops = np.zeros_like(mask)
    for lo, hi, r in ((min_h, 7, 1.6), (7, 14, 2.4), (14, 24, 3.2), (24, 99, 4.2)):
        d = max(3, int(round(2 * r / grid.cell)) | 1)
        yy, xx = np.ogrid[-(d // 2):d // 2 + 1, -(d // 2):d // 2 + 1]
        tops |= (s >= ndimage.maximum_filter(s, footprint=xx**2 + yy**2 <= (d / 2) ** 2)) & (s > lo) & (s <= hi)
    lab, n = ndimage.label(tops)
    if n == 0:
        return np.zeros((0, 4), np.float32)
    rc = np.array(ndimage.maximum_position(s, lab, np.arange(1, n + 1)))
    from scipy.spatial import cKDTree
    cells = np.argwhere(h > min_h * 0.7)
    own = cKDTree(rc).query(cells, distance_upper_bound=9 / grid.cell)[1]
    area = np.bincount(own[own < n], minlength=n) * grid.cell**2
    x = (rc[:, 1] + 0.5) * grid.cell - grid.half + grid.cx
    z = (rc[:, 0] + 0.5) * grid.cell - grid.half + grid.cz
    top = ndimage.maximum_filter(h, 3)[tuple(rc.T)]
    r = np.sqrt(area / np.pi)
    ok = (area > 1.2) & (top < 95)
    return np.column_stack([x, z, top, np.clip(r, 0.7, 9)])[ok].astype(np.float32)


def scatter(grid: Grid, weight: np.ndarray, per_ha: float, rng, limit: int) -> np.ndarray:
    """Points thrown by a density raster (0 to 1 of per_ha), jittered inside their cells. Rows of x, z."""
    p = weight * per_ha * grid.cell**2 / 1e4
    total = p.sum()
    if total <= 0:
        return np.zeros((0, 2), np.float32)
    if total > limit:
        p = p * (limit / total)
    n = rng.poisson(p)
    r, c = np.nonzero(n)
    r, c = np.repeat(r, n[r, c]), np.repeat(c, n[r, c])
    x = (c + rng.random(len(c))) * grid.cell - grid.half + grid.cx
    z = (r + rng.random(len(r))) * grid.cell - grid.half + grid.cz
    return np.column_stack([x, z]).astype(np.float32)


def biome(lat: float, elev: float) -> dict:
    """What a wood is mostly made of here when nothing says: share of conifers and typical height."""
    a = abs(lat) + elev / 130 * 1.0
    if a < 24:
        return dict(conifer=0.02, palm=0.18, height=15)
    if a < 33:
        return dict(conifer=0.2, palm=0.06, height=11)
    if a < 45:
        return dict(conifer=0.25, palm=0.0, height=14)
    if a < 53:
        return dict(conifer=0.45, palm=0.0, height=18)
    return dict(conifer=0.8, palm=0.0, height=15)
