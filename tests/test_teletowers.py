"""Observation and television towers: the table of the great ones, and what the rest get."""

from types import SimpleNamespace as NS

import pytest
import shapely

from photocopy import earth, geo, teletowers, things


def ring(r, x=0.0, z=0.0):
    return shapely.Point(x, z).buffer(r)


def world(lat, lon, **near):
    notes = []
    return NS(data={"near": near, "mid": {}}, frame=geo.Frame(lat, lon), note=lambda *a: notes.append(a), notes=notes)


def feature(shape, **p):
    return NS(geom=shape, props={"id": p.pop("id", "a"), **p}, name=(p.get("names") or {}).get("primary"))


@pytest.mark.parametrize("t", teletowers.table(), ids=lambda t: t["thing"])
def test_each_tower_can_be_drawn_and_is_as_high_as_it_says(t):
    things.check(t["parts"])
    n, b, _ = things.measured(t["parts"])
    assert n < 25_000 and abs(b[4] - t["high"]) < .6 and max(b[3] - b[0], b[5] - b[2]) < .55 * t["high"]
    lat, lon = map(float, t["at"].split(","))
    assert -90 < lat < 90 and -180 < lon < 180


def test_towers_stand_apart():
    at = [tuple(map(float, t["at"].split(","))) for t in teletowers.table()]
    assert all(earth.apart(a, b) > 500 for i, a in enumerate(at) for b in at[:i])


def test_the_needle_takes_the_place_of_the_maps_thick_shaft():
    w = world(47.620510, -122.349300, building=[feature(ring(19), id="needle", height=184, names={"primary": "Space Needle"}), feature(ring(12, 120), id="house", height=9)],
              building_part=[feature(ring(3), id="p", building_id="needle", height=152)], infrastructure=[feature(shapely.Point(0, 0), id="i", **{"class": "observation"})])
    assert "Space Needle" in teletowers.find(w)
    assert [f.props["id"] for f in w.data["near"]["building"]] == ["house"]
    assert not w.data["near"]["building_part"] and not w.data["near"]["infrastructure"]
    w.data["touches"] = [t for t in w.data["touches"] if t["thing"] == "Space Needle"]
    (hull, at, part), = things.grounds(w)
    assert part and 20 < hull.length < 140
    assert teletowers.find(w) == []  # a second look adds nothing


def test_what_a_place_tells_goes_before():
    w = world(47.620510, -122.349300)
    w.data["touches"] = [{"thing": "Space Needle, by hand", "at": "47.620400,-122.349400", "parts": []}]
    assert teletowers.find(w) == []


def test_a_shopping_street_under_a_tower_keeps_its_own_height():
    w = world(-33.870440, 151.208890, building=[feature(shapely.box(-60, -70, 60, 70), id="mall", height=309)])
    teletowers.find(w)
    assert w.data["near"]["building"][0].props["height"] < 31


def test_one_that_only_its_name_tells_gets_shaft_pod_and_mast():
    w = world(52.0, 7.0, building=[feature(ring(5), height=150, names={"primary": "Fernmeldeturm Musterstadt"}), feature(ring(5, 300), id="b", height=150, names={"primary": "Harbour Tower"}, num_floors=40),
                                   feature(ring(5, 600), id="c", height=30, names={"primary": "TV Tower"}), feature(shapely.box(900, 0, 960, 60), id="d", height=120, names={"primary": "Sky Tower"})])
    assert teletowers.find(w) == ["Fernmeldeturm Musterstadt"]
    t, = w.data["touches"]
    things.check(t["parts"])
    _, b, _ = things.measured(t["parts"])
    assert abs(b[4] - 150) < 1 and 7 < b[3] < 12


@pytest.mark.parametrize("high, wide", [(80, 8), (100, 0), (160, 30), (300, 14), (460, 60)])
def test_plain_towers_of_any_size(high, wide):
    parts = teletowers.plain(high, wide)
    things.check(parts)
    assert abs(things.measured(parts)[1][4] - high) < 1


@pytest.mark.parametrize("name", ["Torre de Televisión", "Žižkovský vysílač", "Fernsehturm", "Telecom Tower", "Tallinna teletorn", "Vilniaus televizijos bokštas", "Tour de télévision", "Телебашня", "电视塔", "さっぽろテレビ塔"])
def test_names_that_say_it(name):
    assert teletowers.SURE.search(name)


@pytest.mark.parametrize("name", ["Trump Tower", "Tower Bridge", "Willis Tower", "Eiffel Tower", "Water Tower", "Television Centre", "Clock Tower", "Tower 42"])
def test_names_that_do_not(name):
    assert not teletowers.SURE.search(name) and not teletowers.LIKELY.search(name)
