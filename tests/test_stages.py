from types import SimpleNamespace as NS

import numpy as np
import shapely

from photocopy import kit as K
from photocopy import skyline


class Grid:
    n, cell, cx, cz, half = 200, 1.0, 0.0, 0.0, 100.0

    def rc(self, x, z):
        return np.asarray(z) + 99.5, np.asarray(x) + 99.5

    def centres(self):
        a = np.arange(200) - 99.5
        return np.meshgrid(a, a)


def river(monkeypatch):
    wet = np.zeros((200, 200), bool)
    wet[:, 60:] = True
    monkeypatch.setattr(skyline.ships, "water_at", lambda w, g: -2.0)
    return NS(data={"wet": {0: wet}}, grids=[Grid()])


def test_what_floats_is_a_stage_and_what_stands_is_not(monkeypatch):
    w = river(monkeypatch)
    out, dry = shapely.box(20, 0, 50, 10), shapely.box(-70, 0, -50, 10)
    assert skyline._pontoon(w, {"id": "a"}, out) == -2.0
    assert skyline._pontoon(w, {"id": "a"}, dry) is None
    assert skyline._pontoon(w, {"id": "a", "class": "apartments"}, out) is None
    assert skyline._pontoon(w, {"id": "a", "names": {"primary": "Fishmongers' Hall"}}, out) is None
    assert skyline._pontoon(w, {"id": "a", "class": "houseboat", "names": {"primary": "Harpy"}}, out) == -2.0


def test_a_stage_and_a_houseboat_ride_on_their_water():
    for boat, top in ((False, 5.2), (True, 3.2)):
        k = K.Kit({})
        skyline._stage(k, dict(g=shapely.box(0, 0, 30, 10), at=-2.0, boat=boat, seed=5))
        y = np.asarray(k.P)[:, 1]
        assert y.min() < -2.0 < y.max() <= -2.0 + top
        assert len(k.T) < 2000
