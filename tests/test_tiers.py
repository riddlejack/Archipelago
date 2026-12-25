"""Towers on their podiums, taken apart by what the laser saw every two metres."""
from types import SimpleNamespace

import numpy as np
import shapely

from photocopy import tiers
from photocopy.raster import Grid


def _city(tops):
    """A sheet of tops with boxes on it: (west, north, east, south, height)."""
    g = Grid(400, 400)
    x, z = g.centres()
    h = np.zeros((g.n, g.n), np.float16)
    for a, b, c, d, y in tops:
        h[(x > a) & (x < c) & (z > b) & (z < d)] = y
    w = SimpleNamespace(data={"tiers": (g, h), "lidar": "a survey"}, notes=[])
    w.note = lambda *a: w.notes.append(a)
    return w


BLOCK = shapely.box(0, 0, 60, 40)


def test_a_tower_stands_on_its_podium():
    w = _city([(0, 0, 60, 40, 10), (4, 6, 30, 32, 120)])
    found = [({"id": "a", "height": 14.0, "num_floors": 3}, BLOCK, False)]
    assert tiers.measure(w, found) == 1
    p = found[0][0]
    low, high = p["parts"]
    assert p["height"] == high[0]["height"] == 120 and low[0]["height"] == 10
    assert low[1] is BLOCK and abs(high[1].area - 26 * 26) < 120 and high[1].within(BLOCK.buffer(.1))
    assert "num_floors" not in p and w.notes


def test_two_towers_on_one_podium_and_one_that_fills_its_outline():
    w = _city([(0, 0, 60, 40, 8), (2, 4, 22, 30, 90), (36, 8, 58, 34, 84), (100, 0, 130, 30, 100)])
    found = [({"id": "a"}, BLOCK, False), ({"id": "b"}, shapely.box(100, 0, 130, 30), False)]
    assert tiers.measure(w, found) == 2
    assert sorted(round(q["height"]) for q, _ in found[0][0]["parts"]) == [8, 84, 90]
    assert found[1][0] == {"id": "b", "height": 100}


def test_what_is_newer_than_the_flight_or_drawn_by_hand_or_low_stays():
    w = _city([(0, 0, 60, 40, 30), (100, 0, 130, 30, 100), (200, 0, 230, 30, 12)])
    drawn = [({"height": h}, BLOCK) for h in (20, 60, 100)]
    found = [({"id": "a", "height": 180.0}, BLOCK, False), ({"id": "b", "parts": drawn}, shapely.box(100, 0, 130, 30), False), ({"id": "c", "height": 9.0}, shapely.box(200, 0, 230, 30), False), ({"id": "d"}, shapely.box(100, 0, 130, 30), True)]
    before = [q[0] for q in found]
    assert tiers.measure(w, found) == 0 and all(a is q[0] for a, q in zip(before, found))
