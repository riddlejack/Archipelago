"""What somebody says is not there does not stand, also where the map draws a building in parts."""
import numpy as np
import shapely

from photocopy.buildings import _without

GONE = {"gone": True, "thing": True}


def _hall():
    body, tower = shapely.box(0, 0, 100, 40), shapely.box(45, 15, 55, 25)
    return {"id": "hall", "parts": [({"id": "body"}, body), ({"id": "tower"}, tower)]}, body, True


def test_a_building_goes_with_its_parts():
    house = ({"id": "house"}, shapely.box(200, 0, 210, 10), True)
    out, under = _without([_hall(), house], {"body": GONE, "tower": GONE})
    assert [p["id"] for p, *_ in out] == ["house"]
    assert [p["id"] for p, *_ in under] == ["hall"]  # what stands there in its place keeps trees and paths off its ground


def test_one_part_goes_alone():
    (p, *_), = _without([_hall()], {"tower": {"gone": True}})[0]
    assert [q["id"] for q, _ in p["parts"]] == ["body"]


def test_a_house_that_is_gone_without_a_thing_leaves_its_ground_free():
    house = ({"id": "house"}, shapely.box(0, 0, 10, 10), True)
    assert _without([house], {"house": {"gone": True}}) == ([], [])
    assert _without([house], {}) == ([house], [])


class Bare:
    """As much of a world as taking buildings apart asks for."""
    def __init__(self, scans=None):
        self.data = {"scans": [scans]}

    def height(self, x, z, what="ground"):
        return np.zeros(np.shape(x))


def test_a_building_does_not_go_for_a_skylight():
    from photocopy.buildings import _apart
    block, light = shapely.box(0, 0, 40, 30), shapely.box(10, 10, 14, 14)
    raw = [({"id": "block", "num_floors": 3, "parts": [({"id": "light"}, light)]}, block, True)]
    out = _apart(Bare(), raw, {})
    assert {p["id"]: round(g.area) for p, g, _ in out} == {"light": 16, "block": 1183}
    assert next(p for p, *_ in out if p["id"] == "block")["num_floors"] == 3
    # what its parts do cover is not drawn twice
    raw = [({"id": "block", "parts": [({"id": "a"}, shapely.box(0, 0, 25, 30)), ({"id": "b"}, shapely.box(25, 0, 39, 30))]}, block, True)]
    assert [p["id"] for p, *_ in _apart(Bare(), raw, {})] == ["a", "b"]


def test_a_part_that_hangs_over_leaves_the_ground_to_the_building():
    from photocopy.buildings import _apart
    raw = [({"id": "block", "parts": [({"id": "top", "min_height": 12}, shapely.box(0, 0, 40, 30)), ({"id": "hut"}, shapely.box(0, 0, 5, 5))]}, shapely.box(0, 0, 40, 30), True)]
    assert "block" in [p["id"] for p, *_ in _apart(Bare(), raw, {})]
