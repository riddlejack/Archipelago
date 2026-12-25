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


def test_no_tree_holds_on_a_cold_oceans_cliff_but_behind_a_house():
    w = _world(lambda x, z: x < -100)
    w.frame = SimpleNamespace(lat=53.0)
    house = np.zeros((64, 64), bool)
    house[30:34, 30:34] = True
    x, z, rng = np.array([-60.0, 30.0, 0.0, 6000.0]), np.array([300.0, 10.0, -400.0, 0.0]), np.random.default_rng(1)
    assert list(exposed.blown(w, x, z, [house, None], rng)) == [True, False, True, False]
    w.frame.lat = 36.5  # California's cypresses do
    assert not exposed.blown(w, x, z, [house, None], rng).any()
