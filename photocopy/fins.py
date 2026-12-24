"""Rock that the keepers of a laser survey filed with the trees.

They sort the returns by a rule: what stands steeply over the ground beside it is not ground. So the bare earth of Bryce Canyon has no hoodoos,
Arches no fins and Monument Valley's needles are stumps, and where they stood the ground was filled in from what lies about them. The
survey has every one of them all the same. A crown lets some of the light through to the ground under it, and rock none at all: what is
tall, in bare country, with no ground seen anywhere under it, is stone. A roof lets none through either, but it is smooth."""

from __future__ import annotations

import numpy as np
from scipy import ndimage

TALL = 2.5  # metres over the filled ground
LEAST, ALL = 10.0, 300.0  # square metres: of one that counts, and of all of them, or it is a shed and a few boulders
BARE, TOWN = 60, 50


def stand(scan, cover: np.ndarray | None, cell: float) -> np.ndarray | None:
    """Which cells of a scan are such rock."""
    if cover is None or cover.shape != scan.ground.shape or cell > 1.5:
        return None
    tall = scan.surface - scan.ground
    bare = ndimage.uniform_filter((cover == BARE).astype(np.float32), int(40 / cell) | 1) > .35
    # the site of a tower not yet built when the satellite passed is bare too, and what the laser saw there later is the tower
    town = ndimage.uniform_filter((cover == TOWN).astype(np.float32), int(200 / cell) | 1) > .3
    core = ~scan.measured & (tall > TALL) & bare & ~town & (cover != TOWN)
    if core.sum() * cell**2 < ALL:
        return None
    lab, n = ndimage.label(core)
    size = np.bincount(lab.ravel(), minlength=n + 1) * cell**2
    rough = ndimage.mean(np.abs(scan.surface - ndimage.median_filter(scan.surface, 5)), lab, np.arange(n + 1))
    keep = (size >= LEAST) & (rough > .2)
    keep[0] = False
    core = keep[lab]
    if core.sum() * cell**2 < ALL:
        return None
    # its flanks were seen as ground here and there, a step or two in from the edge
    return ndimage.binary_dilation(core, iterations=max(1, round(3 / cell)), mask=tall > .6)


def raise_(scan, m: np.ndarray) -> None:
    """Give the ground back what stood on it."""
    top = ndimage.median_filter(scan.surface, 3)  # (a bush on a ledge, a bird)
    scan.ground = np.where(m, np.maximum(top, scan.ground), scan.ground).astype(np.float32)
    scan.surface = np.maximum(np.where(m, scan.ground, scan.surface), scan.ground).astype(np.float32)
    scan.veg, scan.roof = np.where(m, 0, scan.veg), np.where(m, 0, scan.roof)
    scan.measured = scan.measured | m
