"""Cutting and joining shapes that comes through.

A place is a few hundred thousand cuts of one outline by another, and about one place in twenty has a cut that shapely gives up on, over a point that
lies on two edges at once ("side location conflict"): ten minutes of work, and no place at the end of it. Such a cut is made once more
with the outlines tidied, and then on a grid of a millimetre, which cannot fail in that way. `import sturdy` is all it takes, for shapely's functions and for
the methods of a shape (`a.difference(b)`) alike."""

from __future__ import annotations

import functools

import numpy as np
import shapely
from shapely.errors import GEOSException
from shapely.geometry.base import BaseGeometry

GRID = 1e-3  # metres
DOORS = ("intersection", "difference", "symmetric_difference", "union", "union_all")


def tidy(g):
    """Polygons that cross or touch themselves made whole, and everything else as it is."""
    if g is None or isinstance(g, shapely.Geometry):
        return shapely.buffer(g, 0) if shapely.get_type_id(g) in (3, 6) else g
    a = np.asarray(g, object)
    odd = np.isin(shapely.get_type_id(a), (3, 6)) & ~shapely.is_valid(a)
    a = a.copy()
    a[odd] = shapely.buffer(a[odd], 0)
    return a


def _again(op):
    @functools.wraps(op)
    def cut(*shapes, **how):
        try:
            return op(*shapes, **how)
        except GEOSException:
            pass
        n = 1 if op.__name__ == "union_all" else 2
        shapes = (*(tidy(s) for s in shapes[:n]), *shapes[n:])
        try:
            return op(*shapes, **how)
        except GEOSException:
            return op(*shapes, **{**how, "grid_size": GRID})
    cut.sturdy = True
    return cut


for _name in DOORS:
    for _of in (shapely, BaseGeometry):
        if hasattr(_of, _name) and not hasattr(getattr(_of, _name), "sturdy"):
            setattr(_of, _name, _again(getattr(_of, _name)))
