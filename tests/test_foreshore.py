"""Bare rock between a harbour and the open sea: told from a quay by how the land comes up out of the water."""
from types import SimpleNamespace

import numpy as np
import shapely

from photocopy import foreshore
from photocopy.raster import Grid
from photocopy.sources.overture import Feature


def coast(height, cover=60, rock="bare_rock"):
    """The sea west of x = -20, land east of it as high as `height(metres from the sea)`, and a street of houses further in."""
    n = 128
    g = Grid(n / 2, n)
    x, z = g.centres()
    sea = x < -20
    h = np.where(sea, -3, height(x + 20)).astype(np.float32)
    houses = [Feature(shapely.box(14, a, 24, a + 10), {}) for a in range(-60, 60, 12)]
    road = [Feature(shapely.LineString([(8, -64), (8, 64)]), {"class": "service", "subtype": "road"})]
    land = [Feature(shapely.box(-25, -25, -21, -20), {"class": rock})]
    w = SimpleNamespace(grids=[g], ground=[h.copy()], origin_elevation=0.0, frame=SimpleNamespace(lat=44.1, lon=9.7), when=None, notes=[])
    w.data = {"near": {"building": houses, "segment": road, "land": land}, "sea": {0: sea}, "covers": [np.full((n, n), cover)], "native": [np.ones((n, n))], "survey": h.copy()}
    w.note, w.fact = lambda *a: w.notes.append(a), lambda name: None
    return w, x, sea


def test_land_that_rises_out_of_the_sea_by_itself_is_rock():
    w, x, sea = coast(lambda d: .22 * d)
    foreshore.find(w)
    m = w.data["foreshore"]
    mid = slice(20, -20)
    assert m[mid][(x[mid] > -17) & (x[mid] < -10)].mean() > .95
    assert not m[sea].any() and not m[x > 5].any()  # the yard by the road stays a yard
    up = w.ground[0] - w.data["survey"]
    assert up[m].std() > .15 and up.min() >= -.8 and np.allclose(up[~m], 0)
    assert w.notes


def test_a_quay_stands_a_step_above_the_water_and_is_none():
    w, x, _ = coast(lambda d: 1.8 + 0 * d)
    foreshore.find(w)
    assert "foreshore" not in w.data


def test_a_flat_coast_without_rock_or_a_green_one_is_left_alone():
    for w, *_ in (coast(lambda d: .05 * d, rock="grass"), coast(lambda d: .22 * d, cover=30)):
        foreshore.find(w)
        assert "foreshore" not in w.data
