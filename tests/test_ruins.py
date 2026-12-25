"""Old sites: walls without roofs where nobody lives."""

from types import SimpleNamespace as N

import shapely

from photocopy import ruins
from photocopy.sources.overture import Feature

HOUSE = lambda x, z=0, **p: Feature(shapely.box(x, z, x + 9, z + 6), {"id": f"h{x}-{z}", **p})
SITE = lambda x, z: Feature(shapely.Point(x, z), {"basic_category": "historic_site"})


def world(**near):
    return N(data={"near": near, "mid": {"building": list(near["building"])}}, notes=[], note=lambda *a: None)


def test_houses_of_an_old_site_are_walls_without_roofs():
    old, hotel, told = HOUSE(0), HOUSE(40, **{"class": "hotel"}), HOUSE(60, names={"primary": "Sanctuary Lodge"})
    w = world(building=[old, hotel, told], place=[SITE(x, 20) for x in (0, 10, 30, 50)], segment=[Feature(shapely.LineString([(0, 9), (90, 9)]), {"class": "footway"})],
              infrastructure=[Feature(shapely.LineString([(0, -20), (40, -20)]), {"class": "retaining_wall"})])
    assert ruins.fell(w) == 1
    assert w.data["near"]["building"] == [hotel, told] and w.data["mid"]["building"] == [hotel, told]
    walls = w.data["near"]["infrastructure"]
    assert all(f.props["class"] == "wall" for f in walls) and len(walls) >= 2
    mine = [f for f in walls if f.props["id"].startswith("h0")] if all("id" in f.props for f in walls) else walls[1:]
    long = sum(f.geom.length for f in mine)
    assert .6 * old.geom.length < long < old.geom.length - 1  # there is a door in it
    assert all(old.geom.buffer(.01).contains(f.geom) for f in mine)


def test_a_town_with_history_keeps_its_roofs():
    sights = [SITE(x, 20) for x in (0, 10, 30, 50)]
    w = world(building=[HOUSE(0)], place=sights, segment=[Feature(shapely.LineString([(0, 40), (90, 40)]), {"class": "residential"})])
    assert ruins.fell(w) == 0 and len(w.data["near"]["building"]) == 1
    assert ruins.fell(world(building=[HOUSE(0)], place=sights[:2], segment=[])) == 0
    assert ruins.fell(world(building=[HOUSE(0, **{"class": "ruins"})], segment=[])) == 1


def test_a_town_no_car_gets_into_keeps_its_roofs_too():
    sights = [SITE(x, 20) for x in (0, 10, 30, 50)]
    lived = [HOUSE(12 * k, 30, num_floors=4) for k in range(8)]
    assert ruins.fell(world(building=[HOUSE(12 * k) for k in range(8)] + lived, place=sights, segment=[])) == 0
    assert ruins.fell(world(building=[HOUSE(12 * k) for k in range(8)] + lived[:3], place=sights, segment=[])) == 8  # guards' huts and a hotel


def test_nobody_lights_the_lanes_of_a_dead_city():
    w = world(building=[HOUSE(12 * i, 8 * k, **{"class": "ruins"}) for i in range(4) for k in range(3)], segment=[])
    assert ruins.fell(w) == 12
    (x, z, r), = w.data["dark"]
    assert abs(x - 22) < 5 and abs(z - 11) < 5 and 50 < r < 90
    few = world(building=[HOUSE(0, **{"class": "ruins"})], segment=[])
    assert ruins.fell(few) == 1 and "dark" not in few.data


def test_a_palace_that_nobody_lives_in_keeps_its_roofs():
    from photocopy.sources.overture import Feature
    halls = [Feature(shapely.box(0, 45 * k, 30, 45 * k + 14), {"id": n, "names": {"primary": n}}) for k, n in enumerate(["太和殿", "中和殿", "保和殿", "太和门", "乾清宫"])]
    sights = [Feature(shapely.Point(10 * k, 0), {"basic_category": "historic_site"}) for k in range(6)]
    near = dict(building=halls, place=sights, segment=[])
    assert len(ruins.fallen(near)) == 5 and not ruins.fallen(near, "CN")


def test_walls_that_somebody_drew_are_no_house():
    """The gladiators' barracks beside the Colosseum are drawn as a comb of walls a metre wide: they stood there in yellow plaster with shutters, and no roof."""
    comb = shapely.union_all([shapely.box(0, 0, 40, .9), *(shapely.box(x, 0, x + .9, 6) for x in range(0, 40, 5))])
    ward = Feature(comb, {"id": "comb", "roof_seen": [.2, .16, .12, .6]})
    assert ruins.fallen({"building": [ward, HOUSE(60)]}, "IT") == [ward]
    assert ruins.fallen({"building": [Feature(comb, {"id": "a", "class": "greenhouse"}), Feature(shapely.box(0, 0, 30, 1), {"id": "b"})]}, "IT") == []


def test_a_town_of_lanes_with_inns_and_shops_is_no_ruin():
    """No car gets into Chefchaouen's old town, and it has five sights: 293 of its houses had lost their roofs."""
    houses = [HOUSE(x, z) for x in range(-60, 60, 10) for z in range(-60, 60, 10)]
    sights = [SITE(i * 9, 5) for i in range(5)]
    inns = [Feature(shapely.Point(-i * 9, -5), {"basic_category": k}) for i, k in enumerate(("hotel", "restaurant", "cafe", "hotel", "fashion_and_apparel_store", "middle_school"))]
    assert len(ruins.fallen({"building": houses, "place": sights})) == len(houses)
    assert not ruins.fallen({"building": houses, "place": sights + inns})
    assert len(ruins.fallen({"building": houses, "place": sights + inns[:2]})) == len(houses)  # Machu Picchu has its café
