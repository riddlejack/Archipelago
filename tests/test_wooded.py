"""Woods stand where something tall was seen; the rest of what the land cover calls forest is brush."""
from types import SimpleNamespace as Bag

import numpy as np

from photocopy import build, surface
from photocopy.sources.canopy import Canopy


def _world(scan=None):
    top = np.zeros((128, 128), np.float32)
    top[20:40, 20:40] = 9
    return Bag(grids=[None, Bag(cell=8.0)], data={"canopy": [None, Canopy(top, (top > 2) * 1.0), None], "scans": [None, scan]})


def test_brush_is_not_a_forest():
    k = np.full((128, 128), surface.FOREST, np.uint8)
    k[:, 100:] = surface.GRASS
    out = build._wooded(_world(), 1, k)
    assert (out[20:40, 20:40] == surface.FOREST).all() and (out[60:, :100] == surface.SCRUB).all() and (out[:, 100:] == surface.GRASS).all()


def test_past_the_edge_of_the_laser_the_canopy_map_is_asked():
    seen = np.zeros((128, 128), bool)
    seen[:, 64:] = True
    zero = np.zeros((128, 128), np.float32)
    tall = zero.copy()
    tall[60:80, 80:100] = 12
    scan = Bag(measured=seen, ground=zero, surface=tall, veg=(tall > 0) * 1.0)
    out = build._wooded(_world(scan), 1, np.full((128, 128), surface.FOREST, np.uint8))
    assert (out[22:38, 22:38] == surface.FOREST).all() and (out[62:78, 82:98] == surface.FOREST).all() and (out[100:] == surface.SCRUB).all()
