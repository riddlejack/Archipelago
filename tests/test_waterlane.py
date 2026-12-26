"""An old town with a canal between its houses is looked at along the canal."""

from types import SimpleNamespace

import numpy as np
import shapely

from photocopy import waterlane
from photocopy.raster import Grid
from photocopy.sources.overture import Feature


def _town(broad: float = 9.0, houses=(-1, 1)):
    """A canal from north to south with a quay of six metres on both sides, and a row of houses behind each."""
    g = Grid(512.0, 1024, 0, 0)
    X, _ = g.centres()

    def height(x, z, what="ground"):
        x = np.atleast_1d(np.asarray(x, float))
        up = sum((x * s > broad / 2 + 6) & (x * s < broad / 2 + 18) for s in houses) if houses else np.zeros(len(x))
        return np.where(np.abs(x) < broad / 2, -1.5, 0.0) + (9.0 * up if what == "top" else 0)
    rows = [Feature(shapely.box(min(a, b), z, max(a, b), z + 9), {}) for a, b in ((s * (broad / 2 + 6), s * (broad / 2 + 18)) for s in (-1, 1)) for z in range(-300, 300, 10)]
    water = Feature(shapely.box(-broad / 2, -500, broad / 2, 500), {"names": {"primary": "La Lauch"}, "class": "canal"})
    w = SimpleNamespace(grids=[g], height=height, data=dict(wet={0: np.abs(X) < broad / 2}, near=dict(building=rows, water=[water])))
    return w, lambda x, z: (np.abs(x) > broad / 2) & (np.abs(x) < broad / 2 + 5)


def test_one_stands_at_the_rail_and_looks_along_the_water():
    w, stands = _town()
    rows = waterlane.views(w, 380, stands)
    assert rows and all(r[-1] == "Along La Lauch" for r in rows)
    v, x, z, yaw, *_ = max(rows)
    assert v > 4 and 4.5 < abs(x) < 9.5 and abs(z) < 120  # near the place asked for
    assert min(yaw % 180, 180 - yaw % 180) < 20  # up or down the canal, and not across


def test_a_river_and_a_canal_in_the_open_are_no_such_thing():
    assert not waterlane.views(*_flip(_town(broad=90.0)))
    assert not waterlane.views(*_flip(_town(houses=(1,))))


def _flip(t):
    return t[0], 380, t[1]


def test_a_spot_at_the_canal_means_the_canal_and_one_in_the_town_hall_the_hall():
    w, _ = _town()
    much, over = waterlane.meant(w)
    assert much > 2 and over(6, 0, 300) and not over(6, 0, 90)
    w.data["near"]["building"].append(Feature(shapely.box(-10, -10, 10, 10), {"names": {"primary": "Stadhuis"}}))
    assert waterlane.meant(w)[0] < 1


def test_a_long_pool_in_a_square_is_no_canal():
    """The one on Chicago's Cityfront Plaza, 49 metres long, became a view "Along the canal"."""
    w, stands = _town()
    _, Z = w.grids[0].centres()
    w.data["wet"][0] = w.data["wet"][0] & (np.abs(Z) < 24)
    assert not waterlane.views(w, 380, stands) and waterlane.meant(w)[0] == 0
