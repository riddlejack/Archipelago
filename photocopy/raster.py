"""Square rasters in world metres. Row 0 is the north edge, column 0 the west edge; samples are cell centres."""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from . import nd as ndimage


def closed(m: np.ndarray, n: int) -> np.ndarray:
    """`ndimage.binary_closing` that takes the land past the edge of the picture for what lies along it. Left to itself it opens a strip of
    `n` cells there, and a river has a sill across it where one ring of ground ends."""
    return ndimage.binary_closing(np.pad(m, 2 * n, mode="edge"), iterations=n)[2 * n:-2 * n, 2 * n:-2 * n]


@dataclass
class Grid:
    """n x n samples covering the square of half-width `half` centred on (cx, cz)."""
    half: float
    n: int
    cx: float = 0.0
    cz: float = 0.0

    @property
    def cell(self) -> float:
        return 2 * self.half / self.n

    def centres(self) -> tuple[np.ndarray, np.ndarray]:
        t = (np.arange(self.n) + 0.5) * self.cell - self.half
        return np.meshgrid(t + self.cx, t + self.cz)

    def rc(self, x, z):
        """Fractional row, column of world points (0 is the centre of the first cell)."""
        return ((np.asarray(z) - self.cz + self.half) / self.cell - 0.5,
                (np.asarray(x) - self.cx + self.half) / self.cell - 0.5)

    def contains(self, x, z, margin: float = 0.0):
        return (np.abs(np.asarray(x) - self.cx) < self.half - margin) & (np.abs(np.asarray(z) - self.cz) < self.half - margin)

    def window(self, g: "Grid") -> tuple[slice, slice]:
        """The cells of this grid that a smaller one lies on, when it is laid square on them."""
        j, i = (int(round((b - g.half - a + self.half) / self.cell)) for a, b in ((self.cz, g.cz), (self.cx, g.cx)))
        n = int(round(2 * g.half / self.cell))
        return slice(j, j + n), slice(i, i + n)

    def sample(self, a: np.ndarray, x, z, order: int = 1):
        r, c = self.rc(x, z)
        return ndimage.map_coordinates(a, [np.ravel(r), np.ravel(c)], order=order, mode="nearest").reshape(np.shape(r))


def fill(a: np.ndarray) -> np.ndarray:
    """Fill NaN holes: smooth across the hole (a multigrid average), exact outside it."""
    bad = ~np.isfinite(a)
    if not bad.any():
        return a
    if bad.all():
        raise ValueError("nothing to fill from")
    v, w = np.where(bad, 0, a).astype(np.float64), (~bad).astype(np.float64)
    pyr = [(v, w)]
    while min(pyr[-1][0].shape) > 1 and not (pyr[-1][1] > 0).all():
        pv, pw = pyr[-1]
        h, k = (pv.shape[0] + 1) // 2, (pv.shape[1] + 1) // 2
        pad = ((0, h * 2 - pv.shape[0]), (0, k * 2 - pv.shape[1]))
        s = lambda q: np.pad(q, pad).reshape(h, 2, k, 2).sum((1, 3))
        sw = s(pw)
        pyr.append((np.where(sw > 0, s(pv * (pw > 0) * np.minimum(pw, 1)) / np.maximum(s(np.minimum(pw, 1)), 1e-9), 0),
                    (sw > 0).astype(np.float64)))
    out = pyr[-1][0]
    for pv, pw in reversed(pyr[:-1]):
        up = ndimage.zoom(out, (2, 2), order=1, grid_mode=True, mode="nearest")[: pv.shape[0], : pv.shape[1]]
        out = np.where(pw > 0, pv, up)
    out = np.where(bad, ndimage.gaussian_filter(out, 1.0), out)
    return np.where(bad, out, a).astype(a.dtype)
