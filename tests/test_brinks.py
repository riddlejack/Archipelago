from types import SimpleNamespace as NS

import numpy as np
import shapely

from photocopy import embank
from photocopy.raster import Grid


def test_the_strip_between_a_street_and_its_wall_is_as_level_as_the_street():
    g = Grid(32, 128, 0, 0)
    x, z = g.centres()
    ridge = np.where((z > 2.2) & (z < 5), .9, 0)  # a survey's bank of spoil along the brink
    y = np.where(z < 6, ridge, -5).astype(np.float32)
    w = NS(grids=[g], ground=[y], data={"near": {}, "embanked": [(np.array([[-30., 6.], [30., 6.]]), 0, 0, False)]}, note=lambda *a: None)
    strips = embank.brinks(w, [(shapely.LineString([(-30, 0), (30, 0)]), 2.)])
    on = (np.abs(x) < 20) & (z > 2.5) & (z < 5)
    assert np.abs(w.ground[0][on]).max() < .1 and (w.ground[0][z > 7] == -5).all()
    assert strips and shapely.union_all(strips).covers(shapely.Point(0, 3.7)) and not shapely.union_all(strips).covers(shapely.Point(0, 9))
    # where the wall is farther off than a few steps there is a bank or a garden, and it stays
    w.ground[0], w.data["embanked"] = y, [(np.array([[-30., 12.], [30., 12.]]), 0, 0, False)]
    assert not embank.brinks(w, [(shapely.LineString([(-30, 0), (30, 0)]), 2.)]) and w.ground[0] is y
