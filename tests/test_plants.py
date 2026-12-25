"""Low growth and where it may not stand."""
import numpy as np


def test_no_shrub_grows_before_the_lens_of_a_view_that_was_found():
    from types import SimpleNamespace as NS
    from photocopy import plants
    from photocopy.raster import Grid
    g = Grid(32.0, 65, 0.0, 0.0)
    X, Z = g.centres()
    for told in (False, True):
        low = np.full((65, 65), 120, np.uint8)
        plants._before_the_lens(NS(grids=[g], data={"views": [dict(x=0.0, z=0.0, yaw=90.0, told=told)]}), low)
        gone = low == 251
        assert gone.any() != told
        if not told:
            assert low[np.hypot(X - 4, Z).argmin() // 65, np.hypot(X - 4, Z).argmin() % 65] == 251
            assert X[gone].min() > -2 and X[gone].max() < 9 and (low[X < -3] == 120).all() and (low[X > 10] == 120).all()
