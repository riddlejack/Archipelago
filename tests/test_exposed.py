"""Which coasts lie open to the sea."""

from types import SimpleNamespace

import numpy as np

from photocopy import exposed
from photocopy.raster import Grid


def _world(sea):
    g = Grid(8192, 512, 0, 0)
    wet = sea(*g.centres())
    return SimpleNamespace(grids=[Grid(512, 64, 0, 0), g], origin_elevation=100.0, ground=[None, np.where(wet, -100.0, 50.0)], data=dict(covers=[None, np.where(wet, 80, 30)]))


def test_an_ocean_and_a_fiord():
    ocean, fiord = _world(lambda x, z: x < -100), _world(lambda x, z: np.abs(x + 600) < 500)
    assert exposed.coast(ocean, 0, 0)[0] == 1 and exposed.coast(ocean, 6000, 0)[0] == 0
    assert exposed.coast(fiord, 0, 0)[0] == 0


def test_a_lake_is_no_sea():
    w = _world(lambda x, z: x < -100)
    w.ground[1] += 300
    assert exposed.coast(w, 0, 0)[0] == 0
