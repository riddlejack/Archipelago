"""The way up to a great bridge, where the survey of the bare ground has taken it out with the bridge."""
from types import SimpleNamespace

import numpy as np
import shapely

from photocopy import causeway, surface
from photocopy.bridges import Bridge
from photocopy.raster import Grid
from photocopy.sources.overture import Feature


def town(ways, bank=lambda x: np.where(x < 60, 0.0, 5.0)):
    """A bridge that ends at x = 20, and a road that goes on from there over ground that `bank` gives."""
    g = Grid(128, 256)
    x, z = np.broadcast_arrays(*g.centres())
    n = 101
    c = np.column_stack([np.linspace(-80, 20, n), np.zeros(n)])
    b = Bridge(np.arange(n), c, np.tile([0.0, 1.0], (n, 1)), np.full((n, 2), 8.0), np.full(n, 5.0), np.full(n, -4.0), (-5.0, 5.0), "The Bridge", {})
    segs = [Feature(shapely.LineString(q), {"id": str(i), "class": k}) for i, (q, k) in enumerate(ways)]
    ground = np.where(x < 0, -4.0, bank(x)).astype(np.float32)
    w = SimpleNamespace(grids=[g], ground=[ground], notes=[], data={"bridges": [b], "near": {"segment": segs}, "survey": ground.copy()})
    w.height = lambda x, z: g.sample(w.ground[0], x, z)
    w.note = lambda *a: w.notes.append(a)
    return w


ROAD = ([(20, 0), (120, 0)], "primary")


def test_the_road_is_carried_level_from_its_bank_to_the_bridge():
    w = town([ROAD, ([(40, -50), (40, 50)], "footway")])
    causeway.fill(w)
    s = np.arange(21, 115.0)
    assert np.ptp(w.height(s, 0 * s)) < .3 and w.notes  # nobody drives down five metres and up again
    assert w.height(np.r_[40.0], np.r_[45.0])[0] < .1  # the ground beside it stays
    assert np.ptp(w.grids[0].sample(w.data["survey"], s, 0 * s)) < .3 and w.data["made_ground"][0].any()  # walls are found in this one
    walk = w.data["near"]["segment"][1].geom
    assert walk.length < 45  # and the path that went through under it stops before it


def test_a_street_below_keeps_its_way_and_a_slope_stays_a_slope():
    w = town([ROAD, ([(40, -50), (40, 50)], "residential")])
    before = w.ground[0].copy()
    causeway.fill(w)
    assert np.array_equal(w.ground[0], before)
    w = town([ROAD], lambda x: np.clip((x - 20) * .06, 0, 5))
    before = w.ground[0].copy()
    causeway.fill(w)
    assert np.array_equal(w.ground[0], before)


def test_the_other_half_of_a_road_round_an_island_is_carried_with_its_pavement():
    other = ([(30, 0), (36, 10), (52, 10), (58, 0)], "primary")
    walk = ([(20, 21), (40, 19), (54, 17), (66, 8), (120, 8)], "footway")
    street = ([(20, 34), (120, 34)], "residential")
    w = town([ROAD, other, walk, street], lambda x: np.where(x < 60, 0.0, 5.0))
    x, z = np.broadcast_arrays(*w.grids[0].centres())
    w.ground[0][z > 13] = 0
    w.data["survey"] = w.ground[0].copy()
    causeway.fill(w)
    s = np.arange(40, 50.0)
    assert np.abs(w.height(s, 0 * s + 10) - 5).max() < .3 and np.abs(w.height(s, 0 * s + 19) - 5).max() < .3
    assert np.abs(w.height(s, 0 * s + 34)).max() < .3


def test_a_pavement_that_parts_from_the_road_before_the_bridge_is_carried_along():
    walk = ([(20, 13), (64, 8), (120, 8)], "footway")
    street = ([(20, 24), (120, 24)], "residential")
    w = town([ROAD, walk, street], lambda x: np.where(x < 60, 0.0, 5.0))
    z = np.broadcast_arrays(*w.grids[0].centres())[1]
    w.ground[0][z > 11] = 0  # the street below, along the foot of the bank
    w.data["survey"] = w.ground[0].copy()
    causeway.fill(w)
    s = np.arange(24, 115.0)
    assert np.abs(w.height(s, np.interp(s, [20, 64, 120], [13, 8, 8])) - 5).max() < .3
    assert np.abs(w.height(s, 0 * s + 24)).max() < .3
