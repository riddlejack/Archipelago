"""Woods that the map of leaf heights has holes in.

It is read from pictures by a machine that never saw the place, and in the shade of a mountain, on steep ground and round great buildings it reads nothing where
a wood stands: Neuschwanstein stood on bald brown mounds. Where the land cover has trees, and the satellite saw the same dark green as over the leaves next to it,
such a hole is closed with trees like those round about. A meadow is brighter, rock and a felled slope are less green, and stay as they are."""

from __future__ import annotations

import numpy as np
from . import nd as ndimage

LEAST = 4.0  # metres round a spot without a leaf, or it is a track or the gap between two crowns


def mend(top: np.ndarray, share: np.ndarray, cover: np.ndarray, sat: np.ndarray, cell: float, bare: np.ndarray | None = None, walls: np.ndarray | None = None, rng=None) -> tuple[np.ndarray, np.ndarray, float]:
    """`top` and `share` as sources/canopy.py has them with the holes closed, and the share of the ground that was one. `bare`: where the map draws open ground,
    `walls`: where buildings stand."""
    near = lambda q, m: ndimage.gaussian_filter(q.astype(np.float32), m / cell)
    wood, mean = cover == 10, cell > 8
    leaves = (share > .5) if mean else top > 6
    full = wood & leaves
    if full.sum() * cell * cell < 4000 or full.sum() < .03 * full.size:
        return top, share, 0.0
    r, g, b = (near(sat[..., i], 5) for i in range(3))
    lum, green = .3 * r + .6 * g + .1 * b, g / np.maximum(r, .004)
    dark, least = 1.08 * np.percentile(lum[full], 80), np.percentile(green[full], 8)
    if walls is not None and walls.any():  # a pixel of the satellite's is ten metres wide: next to a pale wall the wood looks pale too
        off = ndimage.distance_transform_edt(~walls) * cell
        by = np.interp(off, [15, 30], [1, 0])
        dark, least = dark * (1 + .8 * by), least + by * (min(1.15, least) - least)
    hole = wood & ((share < .08) if mean else (top < 2.5)) & (lum < dark) & (green > least)
    if walls is not None and walls.any():
        hole &= off > 3  # (whoever lives there keeps the trees off the walls)
    if bare is not None:
        hole &= ~bare
    if not mean:
        far = ndimage.distance_transform_edt(hole) * cell > LEAST
        hole &= ndimage.distance_transform_edt(~far) * cell <= LEAST
    if not hole.any():
        return top, share, 0.0
    rng = rng or np.random.default_rng(7)
    weight = near(full, 45) + 1e-4
    tall = (near(np.where(full, top, 0), 45) + 1e-4 * float(np.median(top[full]))) / weight
    # a wood is no lawn: its crowns differ, and on ground that carries few it is lower
    lay = ndimage.gaussian_filter(rng.standard_normal(top.shape), max(3.5 / cell, .3))
    lay = .8 + .16 * np.clip(lay / lay.std(), -2, 2)
    top, share = np.where(hole, np.maximum(tall * lay, 3.5), top).astype(top.dtype), np.where(hole, .85, share).astype(share.dtype)
    return top, share, float(hole.mean())
