"""What stands wall to wall with a castle's name is a castle, and a pub that is called one is not."""
from types import SimpleNamespace

import numpy as np
import shapely

from photocopy import castles, facades as fa
from photocopy.sources.overture import Feature


def _world(name, kind="historic_site"):
    w = SimpleNamespace(place={"cc": "DE"}, data={"near": {"place": [Feature(shapely.Point(0, 0), {"basic_category": kind, "confidence": .9, "names": {"primary": name}})]}}, said=[])
    w.note = lambda *a: w.said.append(a)
    return w


def _court():
    """A hall with a round stair tower drawn as a part, a gatehouse that touches it, and a farm across the yard."""
    tower = shapely.Point(12, 0).buffer(2.8)
    hall = {"id": "hall", "height": 45.0, "facade_material": "stone", "facade_color": "#FFFFFF",
            "parts": [({"height": 52.0, "roof_shape": "onion", "roof_height": 10.0, "roof_color": "#008000"}, tower)]}
    return [(hall, shapely.box(-15, -10, 15, 10), True), ({"id": "gate", "height": 12.0}, shapely.box(16, -5, 26, 5), True), ({"id": "farm", "height": 9.0, "class": "farm"}, shapely.box(27, -5, 40, 5), True),
            ({"id": "far", "height": 9.0}, shapely.box(80, -5, 90, 5), True)]


def test_a_castle_is_all_that_stands_round_its_court():
    raw = _court()
    assert castles.mark(_world("Schloss Neuschwanstein"), raw) == 2
    assert [bool(r[0].get("castle")) for r in raw] == [True, True, False, False]
    q = raw[0][0]["parts"][0][0]
    assert q["castle"] and q["roof_shape"] == "pyramidal" and q["roof_height"] == 10 and q["roof_color"] != "#008000"
    f = fa.choose(raw[0][0], 45, 600, "germany", np.random.default_rng(0), .5)
    assert f.name == "castle hall" and f.wall == fa.PUNCHED and f.ww < 1.2
    assert raw[1][0]["facade_material"] == "stone"  # of the gatehouse nobody said what it is made of
    assert q["facade_color"] == raw[0][0]["facade_color"] and "facade_material" not in raw[2][0]


def test_a_great_hall_has_few_and_tall_floors():
    from photocopy.buildings import storeys
    look = lambda h, a: fa.choose({"castle": True}, h, a, "germany", np.random.default_rng(0), .5)
    hall, tower, wing = look(46, 497), look(52, 25), look(12, 210)
    assert [f.name for f in (hall, tower, wing)] == ["castle hall", "castle tower", "castle"]
    assert storeys(hall, 0, 34, .4, 5).floors == 4 and 5 <= storeys(hall, 0, 34, .4, None).floors + 1 <= 7
    assert tower.ww < hall.ww and tower.bay > 2 * hall.bay


def test_an_inn_or_a_street_by_that_name_is_none():
    assert castles.mark(_world("The Castle Inn", "pub"), _court()) == 0
    low = [({"id": str(i), "height": 9.0}, shapely.box(12 * i - 20, -5, 12 * i - 8, 5), True) for i in range(4)]
    assert castles.mark(_world("Burg"), low) == 0  # no tower: a row of houses
    assert castles.mark(_world("Neuschwanstein Tickets"), _court()) == 0


def test_a_real_onion_stays_one():
    p = castles._capped({"roof_shape": "onion", "roof_height": 5.0}, shapely.Point(0, 0).buffer(2.5))
    assert p["roof_shape"] == "onion"


def test_a_town_called_burg_is_no_castle():
    assert castles._called("Wartburg", "DE") and castles._called("Burg Eltz", "DE") and castles._called("Château de Chenonceau", "FR")
    assert not castles._called("Hamburg Dungeon", "DE") and not castles._called("Gettysburg Museum", "US") and not castles._called("Hamburger Kunsthalle", "DE")


def test_an_abbeys_ranges_are_of_its_stone_and_the_shop_next_door_is_not():
    import shapely
    from photocopy import castles

    class W:
        place, data = {"cc": "FR"}, {}
        frame = type("F", (), dict(latlon=staticmethod(lambda x, z: (48.6, -1.5))))
        note = staticmethod(lambda *a, **k: None)
    raw = [({"id": "a", "class": "church", "subtype": "religious", "names": {"primary": "Église abbatiale"}}, shapely.box(0, 0, 60, 20), True), ({"id": "b"}, shapely.box(0, 20, 40, 32), True),
           ({"id": "c", "class": "retail", "subtype": "commercial"}, shapely.box(60, 0, 75, 20), True), ({"id": "d"}, shapely.box(0, 50, 40, 62), True)]
    assert castles.cloisters(W, raw) == 1
    assert raw[1][0]["castle"] and raw[1][0]["facade_material"] == "granite" and not any(q[0].get("castle") for q in (raw[0], *raw[2:]))


def test_what_stands_alone_within_a_castle_is_of_the_castle():
    raw = [({"id": "hall", "height": 12.0}, shapely.box(-15, -10, 15, 10), True), ({"id": "barracks", "height": 14.0, "subtype": "entertainment"}, shapely.box(60, 0, 100, 25), True),
           ({"id": "house", "height": 9.0}, shapely.box(60, 60, 70, 70), True)]
    assert castles.mark(_world("Edinburgh Castle", "castle"), raw) == 2 and not raw[2][0].get("castle")
    assert castles.mark(_world("Edinburgh Castle"), raw[1:]) == 0  # (a sight by that name, with no tower)
