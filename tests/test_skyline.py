"""Tall buildings taken apart into the map's 3D parts, filling stations found under their roofs, and shops told by the street they face."""

from types import SimpleNamespace as NS

import numpy as np
import shapely

from photocopy import buildings, facades as fa, forecourt, geo, houses, kit, raster, skyline


class W:
    def __init__(self, **near):
        self.data = {"near": near}

    def height(self, x, z):
        return np.zeros_like(np.asarray(x, float))

    def note(self, *a):
        pass


def tower(parts, **k):
    return {"id": "abc", "class": "office", "subtype": "commercial", "parts": parts, **k}


BASE, SPIRE = shapely.box(0, 0, 40, 40), shapely.Point(20, 20).buffer(4)


def test_a_tower_comes_apart_into_walls_and_a_spire():
    w = W()
    p = tower([({"height": 200.0}, BASE), ({"height": 260.0, "min_height": 200.0, "roof_height": 60.0, "roof_shape": "cone"}, SPIRE)], height=260.0)
    out, marks = skyline.sort(w, [(p, BASE, True)], {})
    assert [round(q["height"]) for q, _, _ in out] == [200] and out[0][0]["whole"] == 260.0 and not marks
    s, = w.data["sheer"]
    assert (s["is_"], s["low"], s["high"]) == ("cap", 200.0, 260.0)
    K = kit.Kit()
    assert skyline.stand(w, K) >= 1


def test_a_tower_drawn_only_in_half_is_one_building_still():
    w = W()
    p = tower([({"height": 88.0, "facade_material": "stone"}, shapely.box(0, 0, 18, 40))], height=86.0)
    out, _ = skyline.sort(w, [(p, BASE, True)], {})
    (q, g, _), = out
    assert g is BASE and q["height"] == 86.0 and q["facade_material"] == "stone" and "parts" not in q
    assert fa.choose(q, 86, 1000, "nyc", np.random.default_rng(1), .5).name in ("prewar tower", "deco tower")


def test_a_tower_whose_lowest_floors_the_map_gives_to_a_neighbour_stands_on_its_outline():
    parts = [({"id": "a", "height": 38.0, "min_height": 30.0}, BASE.buffer(-4)), ({"id": "b", "height": 246.0, "min_height": 38.0}, BASE.buffer(-6))]
    w, p = W(), tower(parts, height=246.0)
    out, _ = skyline.sort(w, [(p, BASE, True)], {})
    assert sorted(q["height"] for q, *_ in out) == [30.0, 38.0, 246.0] and out[-1][1].equals(BASE)


def test_low_houses_and_known_landmarks_stay_whole():
    w = W()
    low = tower([({"height": 9.0}, BASE)], height=9.0)
    high = tower([({"height": 90.0}, BASE)], height=90.0)
    out, marks = skyline.sort(w, [(low, BASE, True), (high, BASE, True)], {1: {"what": "church"}})
    assert [q is p for (q, _, _), p in zip(out, (low, high))] == [True, True] and list(marks) == [1]


def test_a_town_hall_drawn_as_slices_of_glass_is_no_old_palace():
    slices = [({"height": 4.0 * k + 4, "min_height": 4.0 * k, "facade_material": "glass"}, shapely.Point(20, 20 + k).buffer(22 - k)) for k in range(10)]
    stone = [({**q, "facade_material": "stone"}, g) for q, g in slices]
    for parts, skins in ((slices, 1), (stone, 0)):
        w = W()
        out, marks = skyline.sort(w, [(tower(parts, height=40.0), slices[0][1], True)], {0: {"what": "palace"}})
        assert len([s for s in w.data["sheer"] if s["is_"] == "skin"]) == skins and len(marks) == 1 - skins


def test_a_far_station_keeps_its_platforms():
    low = [({"height": 8.0}, shapely.box(-150, -20, 150, 20)), *(({"height": 12.0}, shapely.box(-120, z - 4, 120, z + 4)) for z in (-12, 0, 12))]
    assert skyline.tracks_between({"class": "train_station"}, low) and not skyline.tracks_between({"class": "office"}, low)
    assert not skyline.tracks_between({"class": "train_station"}, [({"height": 30.0}, g) for _, g in low])


def test_a_roof_by_a_listed_station_gets_pumps_and_a_price_board():
    feature = lambda g, name="", **k: NS(geom=g, props=k, name=name)
    roof, far = shapely.box(-10, -5, 10, 5), shapely.box(200, 0, 220, 10)
    w = W(place=[feature(shapely.Point(4, 9), basic_category="gas_station", confidence=.9, name="Shell")], segment=[feature(shapely.LineString([(-60, 22), (60, 22)]), **{"class": "secondary"})])
    raw = [({}, roof, True), ({}, far, True)]
    marks = {0: {"what": "canopy"}, 1: {"what": "canopy"}}
    forecourt.find(w, raw, [0, 1], marks)
    assert marks[1] == {"what": "canopy"} and marks[0]["what"] == "filling station" and marks[0]["sign"] is not None
    assert 5 < marks[0]["sign"][1] < 22  # between the roof and the road
    M = buildings.Mesh()
    j = buildings.Job(roof, 0, 0, 5.0, 0, None, None, fa.FAMILIES["tenement"], 3, True, marks[0], where="italy")
    top, *_ = forecourt.filling_station(j, M, None, np.random.default_rng(1))
    assert 4.6 <= top <= 6.6 and len(M.T) > 500 and max(p[1] for p in M.P) > 6  # the sign stands above the roof
    assert forecourt.brand("Shell", 0) != forecourt.brand("Chevron", 0) and forecourt.brand(None, 1) == forecourt.PLAIN[1]


def test_shops_and_the_first_landing_are_words():
    w = W()
    w.data.update(footprint_keys=["1d38e925-aa"], footprints=[(shapely.box(0, 0, 8, 20), 17.0, True)])
    assert houses.tell(w, [{"house": "1d38e925", "shops": {"south": ["pharmacy", ["bar", "MAX FISH"]]}, "landing": 0}]) == []
    assert houses.tell(w, [{"house": "1d38e925", "shops": ["rocket yard"]}])  # a trade nobody knows is said back


def test_boards_hang_on_the_fronts_of_bright_places_only():
    from photocopy import geo, screens

    class Here(W):
        def __init__(self, lat, lon):
            super().__init__()
            self.frame = geo.Frame(lat, lon)

    def street(w):
        jobs = [buildings.Job(shapely.box(x, z, x + 28, z + 30) - shapely.box(x + 27.7, z + 29.6, x + 28, z + 30), 0, 0, 50.0, 0, None, None, fa.FAMILIES["tenement"], x + z, True, {}) for x in range(-120, 121, 30) for z in (-45, 15)]
        return screens.hang(w, jobs)
    assert street(Here(48.0, 2.0)) == []
    made = street(Here(40.7577, -73.9857))
    assert len(made) > 20
    for x, y, z, dx, dz, wide, high, shape, lit, seed, *_ in made:
        assert abs(dx * dx + dz * dz - 1) < 1e-6 and y - high / 2 > 3 and (wide / high < 6 or shape == screens.TICKER)
        if shape != screens.BLADE:  # it faces the street between the two rows, or an end of them
            n = np.array([-dz, dx])
            assert not any(shapely.box(a, b, a + 28, b + 30).contains(shapely.Point(*(np.array([x, z]) + n * 3))) for a in range(-120, 121, 30) for b in (-45, 15))
    # some run round a corner: two halves of one picture, one after the other, that meet at their edges in the open air before it
    halves = [(p, q) for p, q in zip(made, made[1:]) if len(p) > 10 and p[10] == 0]
    assert halves and sum(len(q) > 10 for q in made) == 2 * len(halves)
    for p, q in halves:
        assert p[1] == q[1] and p[6:10] == q[6:10] and 0 < p[11] == q[10] < 1 == q[11]
        assert abs(p[5] / (p[5] + q[5]) - p[11]) < 1e-6 and abs((p[5] + q[5]) / p[6] / screens.SHAPES[p[7]] - 1) < .6
        # the front of a board is .225 m before its middle
        ends = [np.array([b[0], b[2]]) + side * np.array(b[3:5]) * b[5] / 2 + .225 * np.array([-b[4], b[3]]) for b, side in ((p, 1), (q, -1))]
        assert np.hypot(*(ends[0] - ends[1])) < .03
        assert p[3] * q[3] + p[4] * q[4] < .9
    # and no other board stands where they do
    flat = [b for b in made if b[7] < screens.BLADE]
    for i, b in enumerate(flat):
        for c in flat[:i]:
            if abs(b[3] * c[3] + b[4] * c[4]) > .99 and abs((c[0] - b[0]) * -b[4] + (c[2] - b[2]) * b[3]) < .3 and abs(b[1] - c[1]) < (b[6] + c[6]) / 2 - .02:
                assert abs((c[0] - b[0]) * b[3] + (c[2] - b[2]) * b[4]) > (b[5] + c[5]) / 2 - .02
    assert not list(screens.spots(40.7577, -73.9857, geo.Frame(40.7577, -73.9857), 1890))


def test_a_town_halls_tower_is_no_stack_of_offices():
    from photocopy import landmarks
    hall, tower = shapely.box(0, 0, 80, 60), shapely.box(30, 20, 39.5, 29.5)
    p = dict(id="hall", subtype="civic", **{"class": "government"}, parts=[(dict(height=18.0), hall.difference(tower)), (dict(height=64.0, roof_shape="pyramidal"), tower)])
    w = NS(data={}, height=lambda x, z: np.zeros_like(x))
    out, marks = skyline.sort(w, [(p, hall, True)], {})
    assert [q[1].area for i, q in enumerate(out) if marks.get(i, {}).get("what") == "civic tower"] == [tower.area]
    p["subtype"], p["class"] = "commercial", "office"
    assert not skyline.sort(w, [(p, hall, True)], {})[1]
    assert landmarks.stately(dict(height=64.0), tower) and not landmarks.stately(dict(height=64.0), hall)


def test_a_far_cathedral_with_only_its_tower_drawn_is_a_church_with_a_bell_tower():
    shaft, hull = shapely.box(0, 0, 16, 16), shapely.box(0, 0, 110, 50)
    p = dict(id="s", name="Catedral de Segovia", subtype="religious", **{"class": "cathedral"}, parts=[({"height": 88.0}, shaft)])
    w = W()
    w.frame, w.place = geo.Frame(40.95, -4.13), dict(cc="ES")
    out, marks = skyline.sort(w, [(p, hull, False)], {})
    assert [marks[i]["what"] for i in range(2)] == ["bell tower", "church"] and marks[1]["belled"]
    assert out[0][0]["height"] == 88 and out[1][0]["height"] < 40 and out[1][1].area > 5000


def test_crossed_arches_high_up_become_a_steel_crown():
    w, arch = W(), {"roof_shape": "round", "roof_height": 7.0}
    tiers = [({"height": h, "min_height": 200.0, **arch}, g) for h, r in ((242.0, 10), (249.0, 8), (256.0, 6)) for g in (shapely.box(20 - r, 20.5 - r, 20 + r, 19.5 + r), shapely.box(20.5 - r, 20 - r, 19.5 + r, 20 + r))]
    p = tower([({"height": 200.0}, BASE), *tiers], height=256.0)
    out, _ = skyline.sort(w, [(p, BASE, True)], {})
    vaults = [s for s in w.data["sheer"] if s["is_"] == "vault"]
    assert len(vaults) == 6 and all(s["fan"] and s["high"] - s["low"] == 7 for s in vaults)
    assert sorted({q["height"] for q, _, _ in out}) == [200.0, 235.0, 242.0, 249.0]
    K = kit.Kit()
    assert skyline.stand(w, K) == 6


def test_a_bus_shelter_does_not_get_the_height_of_the_tower_beside_it():
    from photocopy.buildings import _too_high
    assert _too_high(25.5, 102)  # State and Washington, Chicago
    assert not _too_high(5.5, 300) and not _too_high(None, 40) and not _too_high(25, 4000)  # a filling station, one nobody measured, a stadium's


def test_a_tower_whose_head_alone_is_drawn_in_parts_keeps_its_shaft():
    """Prague's town hall: a gallery from 41 m and a roof from 44 m, over an outline 41 m high. The shaft came out 4 m high, and the head hung in the sky."""

    B = buildings
    tower = shapely.box(0, 0, 11, 11)
    head = [({"id": "a", "min_height": 44.0, "height": 60.0, "roof_shape": "hipped"}, tower.buffer(-.7)), ({"id": "b", "min_height": 41.0, "height": 44.0}, tower.buffer(.5))]
    p = {"id": "t", "name": "Radniční věž", "class": "civic", "height": 41.0, "has_parts": True, "parts": head}
    out = B._apart(NS(data={"scans": [None]}, height=lambda x, z, *a: np.zeros(len(x))), [(p, tower, True)], {})
    shaft, = [q for q, *_ in out if not q.get("part")]
    assert len(out) == 3 and shaft["height"] == 41 and shaft["roof_shape"] == "flat"
    assert sorted(q["min_height"] for q, *_ in out if q.get("part")) == [41, 44] and len({q["level"] for q, *_ in out}) == 1


def test_a_part_without_a_height_is_as_high_as_the_laser_saw_it():
    g = raster.Grid(64, 128)
    x, z = g.centres()
    seen = np.where((x > 0) & (x < 40) & (z > 0) & (z < 20), 60.0, np.where((x > 0) & (x < 40) & (z >= 20) & (z < 40), 172.0, 0.0)).astype(np.float32)
    scan = NS(surface=seen, ground=np.zeros_like(seen), veg=np.zeros_like(seen), roof=np.zeros_like(seen), measured=np.ones(seen.shape, bool))
    w = W()
    w.grids, w.origin_elevation = [g, g], 0.0
    w.data["scans"] = [scan, scan]
    foot, wing = shapely.box(0, 0, 40, 40), shapely.box(0, 0, 40, 20)
    tall = shapely.box(0, 20, 40, 40)
    out, _ = skyline.sort(w, [(tower([({"num_floors": 4}, wing), ({"height": 170.0}, tall)], height=172.0), foot, True)], {})
    assert sorted(round(q["height"]) for q, *_ in out) == [60, 170]  # the map's own word stays
    # a foot wholly under its tower is not as high as the tower
    out, _ = skyline.sort(w, [(tower([({"num_floors": 4}, tall), ({"height": 172.0, "min_height": 14.0}, tall.buffer(-1))], height=172.0), tall, True)], {})
    assert sorted(round(q["height"]) for q, *_ in out) == [14, 172]


def test_a_part_with_nothing_under_it_comes_down_and_a_gate_keeps_its_opening():
    room, pier, away = shapely.box(4, 4, 7, 7), shapely.box(0, 0, 1, 10), shapely.box(20, 0, 30, 10)
    lone = skyline._upheld([({"height": 7.5, "min_height": 4.0}, room), ({"height": 4.0}, away)])
    assert lone[0][0]["min_height"] == 0
    onto = skyline._upheld([({"height": 7.5, "min_height": 4.0}, room), ({"height": 3.0}, shapely.box(0, 0, 10, 10))])
    assert onto[0][0]["min_height"] == 3
    gate = skyline._upheld([({"height": 9.0, "min_height": 5.0}, shapely.box(0, 0, 10, 10)), ({"height": 5.0}, pier), ({"height": 5.0}, shapely.box(9, 0, 10, 10))])
    assert gate[0][0]["min_height"] == 5
    bridge = skyline._upheld([({"height": 30.0, "min_height": 24.0}, shapely.box(10, 0, 20, 4)), ({"height": 60.0}, shapely.box(0, 0, 10, 10)), ({"height": 60.0}, shapely.box(20, 0, 30, 10))])
    assert bridge[0][0]["min_height"] == 24


def test_a_tower_stands_on_the_ground_round_it_and_not_on_a_hole_under_its_middle():
    w = W()
    w.height = lambda x, z, *a: np.where(np.hypot(np.asarray(x) - 20, np.asarray(z) - 20) < 8, -5.0, 1.0)
    assert skyline._level(w, BASE) == 1.0


def test_blocks_of_one_address_down_a_hill_stand_each_on_its_own_ground():
    w = W()
    w.height = lambda x, z, *a: -np.asarray(x, float) / 10
    a, b = shapely.box(0, 0, 30, 14), shapely.box(100, 0, 130, 14)
    assert skyline._levels(w, [({"height": 50.0}, a), ({"height": 50.0}, b)], -6.5) == [-1.5, -11.5]
    assert skyline._levels(w, [({"height": 50.0}, a), ({"height": 60.0, "min_height": 50.0}, a.buffer(-3))], -6.5) == [-6.5, -6.5]
    assert skyline._levels(w, [({"height": 50.0}, a), ({"height": 50.0}, shapely.box(30, 0, 60, 14))], -3.0) == [-3.0, -3.0]  # one long house, one floor


def test_parts_of_a_low_building_count_their_heights_from_one_ground():
    w = W()
    w.data["scans"] = [None, None]
    w.height = lambda x, z, *a: np.where(np.asarray(x) > 21, -3.0, 0.0)  # the ground falls away beside the hall, and not under the room on it
    hall, room = shapely.box(0, 0, 40, 12), shapely.box(4, 3, 7, 6)
    p = {"id": "s", "class": "transportation", "height": 7.5, "parts": [({"id": "a", "height": 4.0}, hall), ({"id": "b", "height": 7.5, "min_height": 4.0}, room)]}
    a, b = (q for q, _, _ in buildings._apart(w, [(p, hall, True)], {}))
    assert a["level"] == b["level"]


def test_two_halves_of_a_crown_that_hold_only_each_other_come_down():
    base, left, right = shapely.box(0, 0, 20, 20), shapely.box(2, 2, 10, 18), shapely.box(10, 2, 18, 18)
    got = skyline._upheld([({"height": 100.0}, base), ({"min_height": 115.0, "height": 130.0}, left), ({"min_height": 115.0, "height": 120.0}, right)])
    assert [q.get("min_height") for q, _ in got] == [None, 100.0, 100.0]


def test_an_oriel_on_a_tower_stays_where_it_is():
    got = skyline._upheld([({"height": 100.0}, shapely.box(0, 0, 20, 20)), ({"min_height": 10.0, "height": 60.0}, shapely.box(20, 5, 23, 15))])
    assert got[1][0]["min_height"] == 10.0


def test_the_ground_inside_a_known_monument_has_no_walls():
    """The map gives India Gate from 38 m up: its ground was built up to there, and a brick wall filled the arch."""
    from types import SimpleNamespace as NS

    from photocopy import marvels
    from photocopy.sources.overture import Frame
    m = next(m for m in marvels.AT if m["name"] == "India Gate")
    w = W()
    w.frame, w.place, w.grids = Frame(*m["at"]), {"cc": "IN"}, []
    S = marvels.scheme(NS(frame=w.frame, data={}, place={}, height=lambda x, z, kind="ground": np.zeros(np.shape(x))), m, 0.0)
    ground = shapely.Polygon([S.w(*q) for q in S.style["outline"]])
    p = {"id": "gate", "height": 40.0, "min_height": 38.0, "parts": [({"height": 40.0, "min_height": 38.0}, ground)]}
    out, _ = skyline.sort(w, [(p, ground, True)], {})
    assert out and all((q.get("min_height") or 0) + q["height"] < 1 for q, _, _ in out)
