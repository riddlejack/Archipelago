"""Rock that the keepers of a laser survey filed with the trees.

They sort the returns by a rule: what stands steeply over the ground beside it is not ground. So the bare earth of Bryce Canyon has no hoodoos,
Arches no fins and Monument Valley's needles are stumps, and where they stood the ground was filled in from what lies about them. The
survey has every one of them all the same. A crown lets some of the light through to the ground under it, and rock none at all: what is
tall, in bare country, with no ground seen anywhere under it, is stone. A roof lets none through either, but it is smooth.

The lowest return of each cell tells the two apart best of all: under a crown it lies near the ground, on a fin near the fin's top."""

from __future__ import annotations

import numpy as np
from . import nd as ndimage

TALL = 2.5  # metres over the filled ground
LEAST, ALL = 10.0, 300.0  # square metres: of one that counts, and of all of them, or it is a shed and a few boulders
BARE, TOWN = 60, 50
SHUT = 2.0  # metres over the ground, below which rock sends nothing back
STEEP, WORTH = 1.0, .01  # how steep bare country is where such rock may stand, and how much of it is worth a look


def stand(scan, cover: np.ndarray | None, cell: float) -> np.ndarray | None:
    """Which cells of a scan are such rock."""
    if cover is None or cover.shape != scan.ground.shape or cell > 2.5:
        return None
    tall = scan.surface - scan.ground
    bare = ndimage.uniform_filter((cover == BARE).astype(np.float32), int(40 / cell) | 1) > .35
    # the site of a tower not yet built when the satellite passed is bare too, and what the laser saw there later is the tower
    town = ndimage.uniform_filter((cover == TOWN).astype(np.float32), int(200 / cell) | 1) > .3
    core = ~scan.measured
    if scan.low is not None:
        core |= scan.low - scan.ground > SHUT
    core &= (tall > TALL) & bare & ~town & (cover != TOWN)
    if core.sum() * cell**2 < ALL:
        return None
    lab, n = ndimage.label(core)
    size = np.bincount(lab.ravel(), minlength=n + 1) * cell**2
    rough = _rough(scan.surface, core, lab, n)
    keep = (size >= LEAST) & (rough > .2 * cell**2)
    keep[0] = False
    core = keep[lab]
    if core.sum() * cell**2 < ALL:
        return None
    # its flanks were seen as ground here and there, a step or two in from the edge
    return ndimage.binary_dilation(core, iterations=max(1, round(3 / cell)), mask=tall > .6)


def _rough(h: np.ndarray, core: np.ndarray, lab: np.ndarray, n: int) -> np.ndarray:
    """How far each cell lies off the line between its neighbours on the same piece, on the whole, for every piece: next to nothing on a roof."""
    off, many = np.zeros(h.size), np.zeros(h.size)
    for a in (1, h.shape[1], h.shape[1] + 1, h.shape[1] - 1):  # along the rows, down them, and on both slants
        i = np.flatnonzero(core.ravel())
        i = i[(i >= a) & (i < h.size - a)]
        i = i[core.ravel()[i - a] & core.ravel()[i + a]]
        off[i] += np.abs(h.ravel()[i] - (h.ravel()[i - a] + h.ravel()[i + a]) / 2)
        many[i] += 1
    return np.bincount(lab.ravel(), off, n + 1) / np.maximum(np.bincount(lab.ravel(), many, n + 1), 1)


def raise_(scan, m: np.ndarray) -> None:
    """Give the ground back what stood on it."""
    top = ndimage.median_filter(scan.surface, 3)  # (a bush on a ledge, a bird)
    scan.ground = np.where(m, np.maximum(top, scan.ground), scan.ground).astype(np.float32)
    scan.surface = np.maximum(np.where(m, scan.ground, scan.surface), scan.ground).astype(np.float32)
    scan.veg, scan.roof = np.where(m, 0, scan.veg), np.where(m, 0, scan.roof)
    scan.measured = scan.measured | m


def farther(survey, frame, grid, height: np.ndarray, cover: np.ndarray | None, log=print) -> tuple[np.ndarray, np.ndarray] | None:
    """How much higher the ground of the wide sheet stands with such rock on it, and where that is. Read only where steep bare country says it may be there."""
    from .sources import lidar
    if cover is None or survey.held:
        return None
    a, b = np.gradient(ndimage.gaussian_filter(height, 1), grid.cell)
    if ((np.hypot(a, b) > STEEP) & (ndimage.uniform_filter((cover == BARE).astype(np.float32), int(40 / grid.cell) | 1) > .35)).mean() < WORTH:
        return None
    scan = lidar.rasterise(lidar.fetch(survey, frame, grid.half, .65 * grid.cell, grid.cx, grid.cz), grid)
    if (rock := stand(scan, cover, grid.cell)) is None:
        return None
    was = scan.ground.copy()
    raise_(scan, rock)
    log(f"rock that was filed with the trees farther off: {rock.sum() * grid.cell ** 2:,.0f} square metres")
    return scan.ground - was, rock
