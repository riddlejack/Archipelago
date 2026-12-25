"""How open a coast lies to the sea. A fiord and an ocean's cliff both have salt water under a wall; on the one woods hang down to the tide, on the other the wind and the salt let nothing stand
that is higher than the grass."""

from __future__ import annotations

import numpy as np

from . import nd as ndimage
from .raster import Grid

NEAR = 4000.0  # metres round a spot that are asked
OPEN = (.22, .36)  # share of them that is sea, from which on it is an open coast, and at which wholly (a straight coast has half, one stands a little inland)

SHELTER = 45.0  # metres round a house where a tree finds some


def coast(w, x: np.ndarray, z: np.ndarray) -> np.ndarray:
    """0 to 1 for each spot: 1 on the shore of an open sea, 0 inland and in a fiord."""
    x, z = np.atleast_1d(np.asarray(x, float)), np.atleast_1d(np.asarray(z, float))
    out = np.zeros(x.shape)
    ground, covers = getattr(w, "ground", None) or [], w.data.get("covers") or []
    r = next((q for q in range(len(w.grids)) if w.grids[q].half > 1.6 * NEAR), None)
    if r is None or r >= min(len(ground), len(covers)) or covers[r] is None or covers[r].shape != ground[r].shape:
        return out
    g = w.grids[r]
    sea = (np.isin(covers[r], (0, 80)) & (ground[r] + w.origin_elevation < 1.5)).astype(np.float32)
    if sea.mean() < .03:
        return out
    s = max(1, int(120 / g.cell))
    small = sea[: g.n // s * s, : g.n // s * s].reshape(g.n // s, s, g.n // s, s).mean((1, 3))
    share = ndimage.gaussian_filter(small, NEAR / 2 / (s * g.cell), mode="nearest")
    on = g.contains(x, z, g.cell)
    i, j = (np.clip(((v - c + g.half) / g.cell / s).astype(int), 0, share.shape[0] - 1) for v, c in ((z[on], g.cz), (x[on], g.cx)))
    out[on] = np.interp(share[i, j], OPEN, (0, 1))
    return out


def blown(w, x: np.ndarray, z: np.ndarray, built: list, rng) -> np.ndarray:
    """Where a tree that stands in no wood is none, for on the coast of a cold open sea none would hold. In a garden, behind a house, it does."""
    bare = coast(w, x, z) * np.interp(abs(w.frame.lat), (42, 50), (0, 1)) > .5 + .4 * rng.random(len(x)) - .2
    for r in (0, 1):
        if bare.any() and r < len(built) and built[r] is not None and built[r].any():
            g = w.grids[r]
            by = ndimage.binary_dilation(built[r], iterations=max(1, int(SHELTER / g.cell)))
            m = np.flatnonzero(bare & g.contains(x, z))
            bare[m] = Grid(g.half, by.shape[0], g.cx, g.cz).sample(by.astype(np.float32), x[m], z[m], 0) < .5
    return bare
