"""What stood on a square on the day of the survey is no ground."""
from types import SimpleNamespace

import numpy as np
import pytest
import shapely

from photocopy import strewn
from photocopy.raster import Grid

SQUARE = shapely.box(-50, -45, 50, 45)


def _square(lump, more=(), slope=.03):
    g = Grid(80, 160)
    x, z = g.centres()
    flat = slope * x + .02 * z
    f = lambda kind, geom, **p: SimpleNamespace(geom=geom, props={"class": kind, **p})
    near = {"land_use": [f("pedestrian", SQUARE)], "segment": [], "infrastructure": [], "building": []}
    for kind, geom in more:
        near["segment" if kind == "steps" else "building" if kind == "house" else "infrastructure"].append(f(kind, geom))
    said = []
    y = (flat + lump(x, z)).astype(np.float32)
    w = SimpleNamespace(data={"near": near, "survey": y.copy()}, grids=[g], ground=[y], note=lambda *a: said.append(a))
    strewn.clear(w)
    assert (w.data["survey"] == w.ground[0]).all()  # the walls are looked for in this one
    return x, z, flat, w.ground[0] - flat, said


# a grandstand: a wall at its back, and rows of seats down to the square
stand = lambda x, z: np.where((abs(z) < 11) & (x > -8) & (x < 10), np.clip(4 - .22 * (x + 8), 0, 4), 0.0)


def test_a_grandstand_is_taken_off_the_square_it_stood_on():
    x, z, flat, off, said = _square(stand)
    assert abs(off).max() < .15 and said


@pytest.mark.parametrize("lump, more", [
    (stand, [("steps", shapely.LineString([(14, 0), (-7, 0)]))]),  # a terrace, with the steps up to it
    (stand, [("retaining_wall", shapely.LineString([(-8, -11), (-8, 11)]))]),
    (lambda x, z: 5.0 * (x < -40), []),  # the street above, over which the map draws the square too far
    (lambda x, z: 3.0 * np.exp(-(x * x + z * z) / 200), []),  # a knoll with grass on it has no steep side
    (lambda x, z: .4 * (abs(x) < 6) * (abs(z) < 6), []),  # the step of a monument
])
def test_what_belongs_to_the_square_stays(lump, more):
    x, z, flat, off, said = _square(lump, more)
    assert abs(off - lump(x, z)).max() < .01 and not said
