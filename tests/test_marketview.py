"""The look over the square of an old town (photocopy/marketview.py)."""
from types import SimpleNamespace

import numpy as np
import shapely

from photocopy import marketview
from photocopy.raster import Grid
from photocopy.sources.overture import Feature


def _town(cc="SE", ring=True, name="Stortorget"):
    g = Grid(150, 300)
    X, Z = g.centres()
    out = np.maximum(np.abs(X), np.abs(Z))
    tops = np.where((out > 22) & (out < 34) & (ring | (X > 22)), 14.0, 0.0)  # houses of four floors round a square of 44 metres

    def height(x, z, what="ground"):
        return g.sample(tops, np.asarray(x), np.asarray(z), 0) if what == "top" else np.zeros(np.shape(x))
    f = Feature(shapely.box(-22, -22, 22, 22), {"class": "pedestrian", "names": {"primary": name} if name else None})
    return SimpleNamespace(place={"cc": cc}, grids=[g], height=height, data={"near": {"land_use": [f]}})


def test_who_names_the_square_of_an_old_town_stands_on_it():
    ok = lambda x, z: np.ones(len(x), bool)
    (v, x, z, yaw, up, high, name), = marketview.views(_town(), 380, ok)
    assert name == "Stortorget" and abs(x) < 21 and abs(z) < 21 and v > 4.9 and 3 <= up <= 13
    a = np.radians(yaw)
    far, tall = marketview._fronts(_town(), x, z, np.array([yaw]))
    assert far[0] > 13 and 9 < tall[0] < 38 and x + np.sin(a) * far[0] > -40


def test_no_look_over_a_car_park_a_new_town_s_plaza_or_an_open_field():
    ok = lambda x, z: np.ones(len(x), bool)
    assert not marketview.views(_town("US"), 380, ok) and not marketview.views(_town(name=None), 380, ok) and not marketview.views(_town(ring=False), 380, ok)
