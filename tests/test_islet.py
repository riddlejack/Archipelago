"""An island in a lake is looked at from the shore across."""

import math
from types import SimpleNamespace

import numpy as np
import shapely

from photocopy import islet
from photocopy.raster import Grid
from photocopy.sources.overture import Feature


def _lake(half: float = 55.0):
    """A lake 260 m in radius with an islet in its middle, and hills to the north."""
    g = Grid(512.0, 1024, 0, 0)
    X, Z = g.centres()
    r = np.hypot(X, Z)

    def height(x, z, what="ground"):
        x, z = np.atleast_1d(np.asarray(x, float)), np.atleast_1d(np.asarray(z, float))
        d = np.hypot(x, z)
        out = np.where(d < 260, 0.0, 1.0) + np.where(d < half, 4.0, 0) + np.maximum(-z - 500, 0) * .4
        return out + (np.where((np.abs(x) < 8) & (np.abs(z) < 8), 22.0, 0) if what == "top" else 0)
    church = Feature(shapely.box(-8, -8, 8, 8), {"names": {"primary": "Church of the Assumption"}, "class": "church"})
    return SimpleNamespace(grids=[g], height=height, data=dict(wet={0: (r < 260) & (r > half)}, near=dict(building=[church])))


def test_the_island_is_seen_from_the_shore_across_with_the_hills_behind_it():
    framed = {}
    (v, x, z, yaw, _, _, name), = islet.views(_lake(), lambda x, z: np.hypot(x, z) > 262, framed)
    assert v > 8.6 and name == "Church of the Assumption" and 260 < math.hypot(x, z) < 330
    assert z > 200 and min(yaw, 360 - yaw) < 40  # from the south, toward the hills
    assert 24 <= framed[x, z][0] <= 46


def test_the_bridge_that_leads_to_it_lies_beside_it_in_the_picture():
    w, framed = _lake(), {}
    span = Feature(shapely.LineString([(50, 0), (270, 0)]), {"class": "bridge"})
    w.data["near"]["infrastructure"] = [span]
    (_, x, z, yaw, *_), = islet.views(w, lambda x, z: np.hypot(x, z) > 262, framed)
    ends = [(math.degrees(math.atan2(a - x, z)) - yaw + 180) % 360 - 180 for a in (0, 250)]
    assert abs(ends[1] - ends[0]) > 25 and ends[0] * ends[1] < 0  # the church to one side, the bridge's far end to the other
    assert abs(z) > 100  # and not from its own end


def test_no_tree_stands_before_it():
    w, framed = _lake(), {}
    a = np.radians(np.arange(100, 262, 1.5))  # a wood along the south shore but for a gap in the south-west
    w.data["trees"] = np.array([[300 * math.sin(q), 1.0, -300 * math.cos(q), 18, 5, *[0] * 7] for q in a if not math.radians(215) < q < math.radians(235)], np.float32)
    (_, x, z, *_), = islet.views(w, lambda x, z: np.hypot(x, z) > 310, framed)
    assert math.hypot(x, z) < 480 and not 105 < math.degrees(math.atan2(x, -z)) % 360 < 212


def test_what_is_large_or_no_island_is_left_alone():
    assert islet.of(_lake(150.0)) is None
    w = _lake()
    w.data["wet"][0] &= w.grids[0].centres()[0] < 0  # half of it a meadow: a cape
    assert islet.of(w) is None


def test_a_pin_in_the_lake_means_its_islet():
    w = _lake()
    g = Grid(512.0, 1024, 0, 0)
    X, Z = g.centres()
    w.data["wet"][0] = (np.hypot(X, Z) < 420) & (np.hypot(X + 250, Z) > 55)
    own = islet.of(w)
    assert own is not None and abs(X[own].mean() + 250) < 3
    w.data["wet"][0] = np.hypot(X, Z) < 420  # and a lake without one is a lake
    assert islet.of(w) is None
