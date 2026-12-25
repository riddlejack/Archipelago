"""The picture of a pillar of rock that stands free."""
import math
from types import SimpleNamespace

import numpy as np

from photocopy import oldman, summits
from photocopy.raster import Grid


def _world(look=None):
    """A slope that falls to the east, a wall behind to the west, and the pillar between."""
    g = Grid(512, 512)
    x, z = g.centres()
    q = summits.Horn(0, 0, 48, 48, 36, 7, "Old Man of Storr", pillar=9.)
    slope = lambda X: np.where(X < -120, -.15 * X + np.minimum((-120 - X) * 3, 160), -.15 * X)
    ground = slope(x) + np.maximum(48 - summits._pillar(x, z, q), 0)

    def height(X, Z, what="ground"):
        X, Z = np.broadcast_arrays(np.atleast_1d(np.asarray(X, float)), np.atleast_1d(np.asarray(Z, float)))
        out, on = np.asarray(slope(X), float), g.contains(X, Z, 1)
        out[on] = g.sample(ground.astype(np.float32), X[on], Z[on])
        return out
    return SimpleNamespace(grids=[g], height=height, look=look, data=dict(old_men=[dict(name="Old Man of Storr", x=0., z=0., high=48., wide=9.)]))


def test_one_stands_back_from_it_and_has_it_whole():
    w = _world()
    (v, x, z, yaw, pitch, _, name, lens), = oldman.views(w, lambda X, Z: np.ones(len(X), bool))
    d = math.hypot(x, z)
    assert name == "Old Man of Storr" and 90 < d < 450 and v > 9
    assert abs((math.degrees(math.atan2(-x, z)) - yaw + 180) % 360 - 180) < 1
    y = float(w.height(x, z)[0])
    for top in (0, 48):
        assert abs(math.degrees(math.atan2(top - y, d)) - pitch) < lens / 2
    assert oldman.views(_world(90.0), lambda X, Z: np.ones(len(X), bool)) == []  # somebody who said where to look means it


def test_it_goes_by_its_name():
    assert summits.known("The Old Man of Storr") == (48, 9) and summits.known("Old Man of Coniston") is None and summits.known(None) is None
