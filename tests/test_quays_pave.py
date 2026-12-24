"""What is laid on the made ground of a harbour."""
from types import SimpleNamespace

import numpy as np
import shapely

from photocopy import quays, surface
from photocopy.raster import Grid
from photocopy.sources.overture import Feature


def test_a_rock_the_map_has_in_a_harbours_yard_stays_rock():
    g = Grid(32, 64)
    rock = Feature(shapely.Point(5, 5).buffer(6), dict(id="r", names=None, subtype="rock", **{"class": "bare_rock"}))
    w = SimpleNamespace(grids=[g], ground=[np.zeros((64, 64), np.float32)], data=dict(made_ground={0: np.ones((64, 64), bool)}, near=dict(land=[rock], building=[])))
    k = quays.pave(w, 0, np.full((128, 128), surface.ROCK, np.uint8))
    x, z = Grid(32, 128).centres()
    far = np.hypot(x - 5, z - 5)
    assert (k[far < 5] == surface.ROCK).all() and (k[far > 8] == surface.PAVING).all()
