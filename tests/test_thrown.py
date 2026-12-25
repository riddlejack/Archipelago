"""The light a wall has from the ground at its foot, and floors that no tide comes into."""
from types import SimpleNamespace

import numpy as np
import shapely

from photocopy import carpentry, thrown
from photocopy.raster import Grid


def _coast():
    g = Grid(1024, 256)
    x, z = np.broadcast_arrays(*g.centres())
    sea = x < -100
    c = np.full((g.n, g.n, 3), .06, np.float32)
    c[(x >= -100) & (x < 0)] = (.42, .34, .24)  # a beach before a dark heath
    return SimpleNamespace(grids=[Grid(256, 256), g], data=dict(colours=[None, c], wet={1: sea}, water_sea=[None, sea], ocean=True, cliffs=[1], water_level=[None, np.where(sea, 0., np.nan)]))


def test_a_beach_throws_up_more_light_than_a_heath_or_deep_water():
    w = _coast()
    L, g = thrown.light(w), w.grids[1]
    at = lambda x: float(g.sample(L, np.array([x]), np.array([0.]))[0])
    assert at(-50) > .28 and at(300) < .08 and at(-900) < .08
    assert at(-125) > .15  # the surf, and the sand beside it


def test_no_floor_lies_under_the_tide():
    w, shores = _coast(), {}
    house = lambda x: shapely.box(x, 300, x + 8, 308)
    assert carpentry.dry(w, house(-104), .1, shores) == .8
    assert carpentry.dry(w, house(-60), .1, shores) == .1  # a house farther up stands as its ground lies
    assert carpentry.dry(w, house(-104), 6., shores) == 6.
