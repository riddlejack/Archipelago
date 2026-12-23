"""What somebody says is not there does not stand, also where the map draws a building in parts."""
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
