"""The good places to stand."""

from types import SimpleNamespace

import numpy as np
import pytest
import shapely

from photocopy import build, views
from photocopy.raster import Grid
from photocopy.sources.overture import Feature


def test_views_are_open_dry_and_apart(world):
    V = views.find(world)
    assert V
    x, z = np.array([v["x"] for v in V]), np.array([v["z"] for v in V])
    assert (np.hypot(x, z) < 400).all()
    assert (world.height(x, z, "top") - world.height(x, z) < 0.6).all()  # not in a tree or a house
    for i in range(len(V)):
        for j in range(i):
            assert np.hypot(x[i] - x[j], z[i] - z[j]) >= 25
    assert len({v["name"] for v in V}) == len(V)
    assert [v["score"] for v in V] == sorted((v["score"] for v in V), reverse=True)


def test_a_view_is_not_of_a_wall(world):
    for v in views.find(world, many=3):
        if v["name"] == "Church of the Test":
            continue  # (looked at for its own sake)
        value, _, f = views._score(world, v["x"], v["z"], views._houses(world, 380))
        i = int(np.abs((f.az - v["yaw"] + 180) % 360 - 180).argmin())
        assert value[i] >= np.median(value)


def test_asking_for_a_bearing_turns_the_views(world):
    was, world.look = world.look, 90.0
    try:
        best = views.find(world, many=1)[0]
    finally:
        world.look = was
    assert abs((best["yaw"] - 90 + 180) % 360 - 180) < 75


def test_a_waterfall_is_what_one_comes_for(world):
    # a fall ten metres high is hung over level open ground, and the world opens before it, looking up at it
    v = views.find(world, many=1)[0]
    x, z, way = v["x"], v["z"], np.radians(v["yaw"])
    foot = [x + 22 * np.sin(way), 0.0, z - 22 * np.cos(way)]
    foot[1] = float(world.height(foot[0], foot[2], "top")[0])
    world.data["falls"] = [dict(foot=foot, top=foot[1] + 14, high=14.0, wide=6.0, way=[-np.sin(way), np.cos(way)], known=True, name="Test Falls", ring=0)]
    try:
        best = views.find(world, many=1)[0]
    finally:
        del world.data["falls"]
    assert best["name"] == "Test Falls" and best["pitch"] > 0
    to = np.degrees(np.arctan2(foot[0] - best["x"], best["z"] - foot[2]))
    assert abs((to - best["yaw"] + 180) % 360 - 180) < 3 and 8 < np.hypot(foot[0] - best["x"], foot[2] - best["z"]) < 60


def test_an_arch_of_rock_is_what_one_comes_for(world, monkeypatch):
    monkeypatch.setattr(views.windowrock, "views", lambda w, reach, free: [(8.0, 30.0, 10.0, 123.0, 4.0, None, "Test Arch", 31.0)])
    best = views.find(world, many=1)[0]
    assert (best["name"], best["x"], best["z"], best["yaw"], best["pitch"], best["lens"]) == ("Test Arch", 30, 10, 123, 4, 31)


def test_a_great_fall_nobody_gets_to_the_foot_of_is_looked_at_from_the_rim():
    from types import SimpleNamespace
    # the foot lies in a gorge under water: only the rim, 300 m off and as high as the lip, is left to stand on; one more spot lies behind the fall
    w = SimpleNamespace(data=dict(falls=[dict(foot=[0.0, -50.0, 0.0], top=0.0, high=50.0, wide=300.0, way=[0.0, 1.0], known=True, name="Test Falls")]), grids=[SimpleNamespace(contains=lambda *a: True)],
                        height=lambda x, z, what="ground": np.full(np.shape(np.atleast_1d(x)), -50.0) + (what == "top") * 9.0)
    fan = lambda x, z, seen=1: (x, z, SimpleNamespace(eye=np.array([x, 1.65, z]), sees=lambda P, by: np.full(len(P), bool(seen))))
    rim, behind, hidden = fan(20.0, 300.0), fan(0.0, -300.0), fan(5.0, 250.0, 0)
    (v, x, z, yaw, up, f, name), = views._falls(w, 380, [behind, hidden, rim])
    assert (x, z, name) == (20.0, 300.0, "Test Falls") and abs(views._between(yaw, 0)) < 6 and -8 < up < 0 and v > 4
    assert views._falls(w, 380, [behind, hidden]) == []
    w.data["falls"][0].update(known=False, name=None)
    assert views._falls(w, 380, [rim]) == []


def test_a_great_bridge_is_what_one_comes_for(world):
    from photocopy.bridges import Bridge
    # nine hundred metres of it, hung sixty metres over the valley and its houses, to one side of the best view
    v = views.find(world, many=1)[0]
    a = np.radians(v["yaw"])
    n = 200
    s = np.linspace(0, 900, n)
    mid = np.array([v["x"], v["z"]]) + 420 * np.array([np.sin(a), -np.cos(a)])
    way = np.array([np.cos(a + .5), np.sin(a + .5)])
    c = mid + (s[:, None] - 450) * way
    high = np.full(n, float(world.height(v["x"], v["z"])[0]) + 60)
    world.data["bridges"] = [Bridge(s=s, c=c, n=np.tile([-way[1], way[0]], (n, 1)), half=np.full(n, 12.0), y=high, low=high - 60, road=(-10, 10), name="Test Bridge", tags={}, kind="suspension")]
    try:
        best = views.find(world, many=1)[0]
    finally:
        del world.data["bridges"]
    assert best["name"] == "Test Bridge"
    to = np.degrees(np.arctan2(c[:, 0] - best["x"], best["z"] - c[:, 1]))
    assert np.abs((to - best["yaw"] + 180) % 360 - 180).min() < 12


def test_nobody_comes_for_a_footbridge(world):
    from photocopy.bridges import Bridge
    v = views.find(world, many=1)[0]
    a, n = np.radians(v["yaw"]), 40
    s = np.linspace(0, 80, n)
    way = np.array([np.cos(a), np.sin(a)])
    c = np.array([v["x"], v["z"]]) + 70 * np.array([np.sin(a), -np.cos(a)]) + (s[:, None] - 40) * way
    high = np.full(n, float(world.height(v["x"], v["z"])[0]) + 6)
    deck = lambda kind: Bridge(s=s, c=c, n=np.tile([-way[1], way[0]], (n, 1)), half=np.full(n, 2.0), y=high, low=high - 6, road=(-2, 2), name="Test Deck", tags={}, kind=kind)
    stood = [(v["x"], v["z"], views._score(world, v["x"], v["z"], views._houses(world, 380))[2])]
    try:
        got = {}
        for kind in ("covered", "arch"):
            world.data["bridges"] = [deck(kind)]
            got[kind] = views._bridges(world, stood, 380)[0][0]
        world.data["bridges"][0].name = "Basteibrücke"
        got["famous"] = views._bridges(world, stood, 380)[0][0]
        near = float(np.hypot(*c.T).min())
        planks = deck("boardwalk")
        planks.name, planks.s = None, s * 2.4  # a walk of planks along a quay, 190 m of it
        world.data["bridges"] = [planks]
        got["planks"] = views._bridges(world, stood, 380)
    finally:
        del world.data["bridges"]
    assert not got["planks"]
    assert got["arch"] - got["covered"] > .9
    assert got["famous"] > got["arch"] + (.4 if near < 180 else -1e-9), "what the world comes to see is what one sees"


def test_a_great_tower_is_what_one_comes_for(world):
    from photocopy.sources.overture import Feature
    # it stands before the best view, eighty metres high, and low houses all about it don't count
    v = views.find(world, many=1)[0]
    a = np.radians(v["yaw"])
    x, z = v["x"] + 130 * np.sin(a), v["z"] - 130 * np.cos(a)
    was = world.data["near"].get("building", [])
    tower = Feature(shapely.box(x - 6, z - 6, x + 6, z + 6), {"names": {"primary": "Test Tower"}, "height": 80.0, "class": "tower"})
    world.data["near"]["building"] = [*was, tower]
    try:
        best = views.find(world, many=1)[0]
        assert views._tilt(world, best["x"], best["y"], best["z"], best["yaw"]) > 5  # where people chose the spot and said no tilt, its top is taken in just so
        assert views._tilt(world, best["x"], best["y"], best["z"], (best["yaw"] + 90) % 360) == 3
    finally:
        world.data["near"]["building"] = was
    assert best["name"] == "Test Tower" and best["pitch"] > 5
    to = np.degrees(np.arctan2(x - best["x"], best["z"] - z))
    assert abs((to - best["yaw"] + 180) % 360 - 180) < 6 and 50 < np.hypot(x - best["x"], z - best["z"]) < 500


def test_a_lighthouse_is_looked_at_from_the_shore_across(world):
    from photocopy.sources.overture import Feature
    v = views.find(world, many=1)[0]
    a = np.radians(v["yaw"])
    x, z = v["x"] + 150 * np.sin(a), v["z"] - 150 * np.cos(a)
    was = world.data["near"].get("building", [])
    light = Feature(shapely.box(x - 2, z - 2, x + 2, z + 2), {"names": {"primary": "Test Point Lighthouse"}, "height": 12.5, "subtype": "entertainment"})
    world.data["near"]["building"] = [*was, light]
    try:
        best = views.find(world, many=1)[0]
    finally:
        world.data["near"]["building"] = was
    assert best["name"] == "Test Point Lighthouse" and 60 < np.hypot(x - best["x"], z - best["z"]) < 340


def test_the_tallest_there_are_are_looked_at_from_farther_off(world):
    from photocopy.sources.overture import Feature
    was = world.data["near"].get("building", [])
    tower = Feature(shapely.box(-25, -25, 25, 25), {"names": {"primary": "Test Khalifa"}, "height": 600.0})
    world.data["near"]["building"] = [*was, tower]
    try:
        best = views._sights(world, [], 380)
    finally:
        world.data["near"]["building"] = was
    v, x, z, yaw, up, f, name = best[0]
    assert name == "Test Khalifa" and 450 < np.hypot(x, z) < 960 and up > 10


def test_a_view_that_people_chose_goes_first(world):
    la, lo = world.frame.lat, world.frame.lon
    at = [float(k) for k in world.frame.latlon(30.0, -20.0)]
    here = dict(name="Test Meadow", at=[la, lo], within=200, view=dict(at=at, bearing=200, tilt=6, clear=40))
    try:
        world.data["places"] = [here]
        V = views.find(world)
        assert V[0]["clear"] == 40 and "clear" not in V[1]  # (the page keeps people so far off)
        assert V[0]["name"] == "Test Meadow" and V[0]["yaw"] == 200 and abs(V[0]["x"] - 30) < .1 and abs(V[0]["z"] + 20) < .1 and len(V) > 1
        world.data["places"] = [dict(here, within=200, at=[la + .003, lo])]  # a neighbour's is good to know of, but isn't where one asked to be
        V = views.find(world, many=30)
        assert V[0]["name"] != "Test Meadow" and V[-1]["name"] == "Test Meadow"
        world.data["places"] = [dict(here, view=dict(when="2026-06-01T17:00"))]  # an hour alone is no view
        assert views.find(world)[0]["name"] != "Test Meadow"
    finally:
        del world.data["places"]


def test_somebody_s_own_house_is_seen_from_its_street(world):
    from photocopy.sources.overture import Feature
    from shapely import LineString, Point
    w, had = world, {k: world.data["near"].get(k, []) for k in ("building", "segment")}
    house = shapely.box(-6, -5, 6, 5)
    away = lambda k: [f for f in had[k] if f.geom.distance(Point(0, 0)) > 70]
    w.data["near"]["building"] = [*away("building"), Feature(house, {"class": "house", "height": 7.0})]
    w.data["near"]["segment"] = [*away("segment"), Feature(LineString([(-60, 24), (60, 24)]), {"subtype": "road", "class": "residential"})]
    trees = w.data["trees"]
    w.data["trees"] = trees[np.hypot(trees[:, 0], trees[:, 2]) > 60]
    try:
        spot = views._home(w)
        assert len(spot) == 1
        _, x, z, yaw, up, _, name = spot[0]
        assert name == "The house at this spot" and 12 < z < 45 and abs(x) < 25 and up > 0
        assert abs((yaw - np.degrees(np.arctan2(-x, z)) + 180) % 360 - 180) < 3
        # a wall of leaves down to the ground before it: one steps aside, or doesn't go there at all
        row = np.zeros((9, trees.shape[1] if len(trees) else 12), np.float32)
        row[:, 0], row[:, 2], row[:, 3], row[:, 4] = np.linspace(-16, 16, 9), 12, 7, 2.6
        row[:, 1] = w.height(row[:, 0], row[:, 2])
        w.data["trees"] = np.vstack([w.data["trees"], row])
        hid = views._home(w)
        assert not hid or abs(hid[0][1]) > 12 or hid[0][2] < 12
        assert not any(v["name"] == name for v in views.find(w))  # a photo's spot isn't a house that anybody asked for
        # a wing of a castle isn't somebody's own house either
        w.data["near"]["building"].append(Feature(shapely.box(20, -8, 34, 8), {"height": 40.0, "names": {"primary": "Palas"}}))
        assert views._home(w) == []
    finally:
        w.data["near"].update(had)
        w.data["trees"] = trees


def test_one_stands_on_a_high_footbridge(world):
    """The castle is looked at from the bridge over the gorge, not from the gorge's floor under it."""
    from types import SimpleNamespace as Bridge
    deck = lambda up: lambda s: np.full(len(s), float(world.height(40, 30)[0]) + up)
    foot = Bridge(name="Marienbrücke", road=None, rail=False, length=50.0, y=np.zeros(2), low=np.zeros(2), at=lambda s: np.array([[40.0, 30.0]]), deck=deck(60))
    had = world.data.get("bridges")
    try:
        world.data["bridges"] = [foot, Bridge(**{**vars(foot), "road": (-3, 3)}), Bridge(**{**vars(foot), "deck": deck(2)})]
        (x, z, y), = views._decks(world, 350)
        houses = world.data["near"].get("building", [])
        world.data["near"]["building"] = [*houses, Bridge(geom=shapely.box(35, 25, 45, 35), props={"class": "bridge_structure"}, name="North Tower")]
        inside = views._decks(world, 350)
        world.data["near"]["building"] = houses
        assert not inside  # not in the gateway of a tower that the walk goes through
        assert (x, z) == (40, 30) and y > world.height(40, 30)[0] + 59
        there = [v for v in views.find(world) if (v["x"], v["z"]) == (40, 30)]
        assert all(abs(v["y"] - y - views.EYE) < .02 for v in there)
        assert views._score(world, x, z, floor=y)[2].elev.min() < views._score(world, x, z)[2].elev.min()  # and it's the depth that one sees
    finally:
        world.data["bridges"] = had or []


def test_the_finest_ground_lies_between_who_looks_and_the_place():
    assert build._lean(512, None) == (0, 0) and np.allclose(build._lean(512, 90), (256, 0))
    x, z = build._lean(512, 314, (370, 352))  # the Eiffel Tower from the lawns, half a kilometre off
    assert max(abs(x), abs(z)) <= 256 and max(abs(370 - x), abs(352 - z)) < 300


def test_a_skyline_is_looked_at_from_across_the_water(world):
    la, lo = world.frame.lat, world.frame.lon
    far = [float(k) for k in world.frame.latlon(1300.0, 0.0)]
    try:
        world.data["places"] = [dict(name="Test Skyline", at=[la, lo], within=1400, view=dict(at=far, bearing=270))]
        assert views.find(world)[0]["name"] == "Test Skyline"
    finally:
        del world.data["places"]


def test_one_stands_where_the_map_has_a_viewpoint(world):
    from types import SimpleNamespace
    v = views.find(world, many=1)[0]
    spot = (v["x"] + 3.0, v["z"] - 2.0)
    signs = [SimpleNamespace(geom=shapely.Point(p), props={"class": c}, name=None) for p, c in ((spot, "viewpoint"), ((spot[0] + 40, spot[1]), "bench"), ((5000, 0), "viewpoint"))]
    had = world.data["near"].get("infrastructure", [])
    try:
        world.data["near"]["infrastructure"] = [*had, *signs]
        found = views._signed(world, 380)
        best = views.find(world, many=1)[0]
    finally:
        world.data["near"]["infrastructure"] = had
    assert spot in [tuple(p) for p in found] and np.abs(found).max() < 400
    assert best["score"] > v["score"] + .4 and np.hypot(best["x"] - spot[0], best["z"] - spot[1]) < 12


def test_a_lodge_and_its_cabins_are_no_village(world):
    from types import SimpleNamespace
    az = np.arange(0, 360, views.STEP)
    look = SimpleNamespace(az=az, eye=np.array([0.0, 2, 0]), sees=lambda P, by: np.ones(len(P), bool))
    rows = lambda n: np.array([[(i % 10) * 12.0 - 54, 6, -200 - 15.0 * (i // 10), 200] for i in range(n)])
    north = int(np.abs(az).argmin())
    lodge, town = (views._village(look, rows(n))[north] for n in (14, 60))
    assert lodge < .1 and town > .6


def test_a_castle_in_a_wide_view_is_not_cut_off_at_its_edge():
    from types import SimpleNamespace
    # three hundred metres off, 30 degrees to the right and a hundred and fifty metres down
    x, z = 300 * np.sin(np.radians(30)), -300 * np.cos(np.radians(30))
    hall = SimpleNamespace(geom=shapely.Point(x, z).buffer(12), name="Test Hall", props={"height": 50.0})
    w = SimpleNamespace(data={"near": {"building": [hall]}}, height=lambda x, z: np.array([-150.0]))
    f = SimpleNamespace(sees=lambda P, by: np.ones(len(P), bool))
    yaw, pitch = views._aim(w, 0, 0, 0, 350.0, -1.0, f)
    foot = -np.degrees(np.arctan2(150, 300))
    assert abs(views._between(yaw, 30) - 14) < .1 and abs(views._between(yaw, 350) - 26) < .1 and pitch - 25 < foot - 4 and pitch >= -16
    f.sees = lambda P, by: np.zeros(len(P), bool)
    assert views._aim(w, 0, 0, 0, 350.0, -1.0, f) == (350.0, -1.0)  # behind a hill


def test_a_dead_city_is_looked_at_from_where_one_sees_how_it_lies():
    from types import SimpleNamespace
    az = np.arange(0, 360, views.STEP)
    lines = [SimpleNamespace(geom=shapely.LineString([(x, z), (x + 6, z)]), props={"class": "wall", "source_tags": [("wall", "dry_stone"), ("ruins", "yes")]}) for x in range(-60, 60, 12) for z in range(-280, -190, 12)]
    w = SimpleNamespace(data={"near": {"infrastructure": [*lines, SimpleNamespace(geom=shapely.LineString([(0, 0), (900, 0)]), props={"class": "wall"})]}}, height=lambda x, z: np.zeros(len(x)))
    walls = views._ruined(w)
    look = lambda z: views._city(SimpleNamespace(az=az, eye=np.array([0.0, 30, z]), sees=lambda P, by: np.ones(len(P), bool)), walls)
    north, south = (int(views._between(az, k).argmin()) for k in (0, 180))
    assert len(walls) == len(lines) and look(0.0)[north] == 1 and look(0.0)[south] == 0
    assert look(-240.0).max() < .7  # in the midst of it one sees the next wall
    assert views._ruined(SimpleNamespace(data={"near": {}})).shape == (0, 3)


def test_a_bridge_over_the_water_is_seen_from_the_quay(world):
    from photocopy.bridges import Bridge
    wet = world.data["wet"][0]
    g = world.grids[0]
    was, n = wet.copy(), 40
    s = np.linspace(0, 60, n)
    c = np.column_stack([s - 30, np.zeros(n)])
    b = Bridge(s=s, c=c, n=np.tile([0.0, 1.0], (n, 1)), half=np.full(n, 8.0), y=np.full(n, 6.0), low=np.zeros(n), road=None, name="Test Arch", tags={}, kind="arch")
    try:
        k = np.arange(len(wet)) * g.cell + g.cx - g.half
        wet[:, np.abs(k - 0) < 15] = 1  # a canal from north to south under it
        spots = views._quays(world, b)
        assert spots
        for x, z, f in spots:
            assert 15 <= abs(x) < 22 and abs(z) > 35  # on the bank, by the water, clear of the bridge
        wet[:] = 0
        assert views._quays(world, b) == []
    finally:
        wet[:] = was


def test_out_on_open_water_one_looks_from_a_boat(world, monkeypatch):
    wet = world.data["wet"][0]
    was, had = wet.copy(), world.data.get("water_level")
    try:
        wet[:] = 1
        world.data["water_level"] = [np.full(wet.shape, 500.0, np.float32)]  # a sea has no outline of its own among the lakes
        assert {y for *_, y in views._afloat(world, 380)} == {500.0}
        world.data["water_level"] = had
        boats = views._afloat(world, 380)
        monkeypatch.setattr(views, "_candidates", lambda w, reach: np.zeros((0, 2)))
        assert views._found(world, 380, 5)  # nobody can stand anywhere, and yet there is a first view
        wet[:] = 0
        assert views._afloat(world, 380)[0][:2] == (0, 0)  # no water on the map either: at least the spot itself
    finally:
        wet[:] = was
    x, z, y = np.array(boats).T
    assert 1 < len(boats) <= 40 and (np.hypot(x, z) < 380).all() and np.hypot(x[0], z[0]) <= np.hypot(x, z).max()
    assert (y >= world.height(x, z) - .01).all()


def test_a_chosen_spot_beside_a_bridge_is_on_it_and_one_over_water_in_a_boat(world):
    from photocopy.bridges import Bridge
    wet, w = world.data["wet"][0], world
    was, had, n = wet.copy(), w.data.get("bridges"), 40
    s = np.linspace(0, 80, n)
    b = Bridge(s=s, c=np.column_stack([s - 40, np.zeros(n)]), n=np.tile([0.0, 1.0], (n, 1)), half=np.full(n, 6.0), y=np.full(n, 60.0), low=np.zeros(n), road=None, name="Test Arch", tags={}, kind="arch")
    b.outline = shapely.box(-40, -6, 40, 6)
    here = [dict(name="Test Tower", at=[w.frame.lat, w.frame.lon], within=300, view=dict(at=[float(k) for k in w.frame.latlon(5.0, 8.5)], bearing=90))]
    try:
        w.data["places"], w.data["bridges"], wet[:] = here, [b], 1
        v = views.told(w)[0][0]
        assert v["y"] == 60 + views.EYE and abs(v["x"] - 5) < .1 and 4 < v["z"] < 5
        w.data["bridges"] = []
        v = views.told(w)[0][0]
        assert abs(v["z"] - 8.5) < .1 and v["y"] >= float(w.height(v["x"], v["z"])[0]) + views.EYE - .01
        w.data["bridges"], wet[:] = [b], 0  # on the bank under a bridge one stays on the bank
        assert abs(views.told(w)[0][0]["z"] - 8.5) < .1
    finally:
        wet[:] = was
        del w.data["places"]
        w.data["bridges"] = had
        if had is None:
            del w.data["bridges"]


def test_a_castle_whose_own_place_was_given_is_looked_at_from_outside(world):
    from photocopy.sources.overture import Feature
    if not world.data["near"].get("building"):
        return
    before = world.data["near"]["building"]
    spot = min((shapely.Point(x, z) for x in range(-24, 25, 8) for z in range(-24, 25, 8)), key=lambda p: -min(f.geom.distance(p) for f in before))
    keep = Feature(spot.buffer(14, cap_style="square"), {"class": "castle", "height": 24.0, "names": {"primary": "Castle of the Test"}})
    world.data["near"]["building"] = [*before, keep]
    try:
        castle = views._castle(world)
        assert castle.name == "Castle of the Test"
        assert castle(spot.x, spot.y + 20, None)[0] == 0  # from its own yard one sees a wall
        V = views.find(world, many=3)
    finally:
        world.data["near"]["building"] = before
    v = next(v for v in V if v["name"] == "Castle of the Test")
    to = np.degrees(np.arctan2(spot.x - v["x"], v["z"] - spot.y))
    assert abs((to - v["yaw"] + 180) % 360 - 180) < 32 and np.hypot(v["x"] - spot.x, v["z"] - spot.y) > 60
    assert views._castle(world) is None  # nobody asked for one


def test_a_chosen_spot_a_step_from_the_brink_of_a_quay_is_on_the_quay():
    class Shore:
        def __init__(self, height):
            self.height = lambda x, z: height(np.atleast_1d(np.asarray(x, float)))
    quay = Shore(lambda x: np.interp(x, [-1, 1], [-3.7, 0]))  # two metres of ramp, where in truth a wall stands at -1
    assert [round(views._level(quay, x, 0), 2) for x in (3, 1, .6, .1)] == [0, 0, 0, 0]
    assert [round(views._level(quay, x, 0), 2) for x in (-.6, -3)] == [-3.7, -3.7]
    hill = Shore(lambda x: x * .8)
    assert abs(views._level(hill, .5, 0) - .4) < 1e-9


def test_a_cathedral_is_met_where_its_towers_stand():
    dom = SimpleNamespace(props={"class": "cathedral"}, geom=shapely.box(-70, -30, 70, 30), name="Dom")
    tower = SimpleNamespace(props={"height": 150}, geom=shapely.box(50, -20, 68, 20))
    w = SimpleNamespace(place={"cc": "DE"}, data={"near": {"building_part": [tower]}})
    assert views._front(w, dom, np.zeros(2), 150, 76) == pytest.approx([1, 0])
    w.data["near"]["building_part"] = []
    assert views._front(w, dom, np.zeros(2), 60, 76)[0] < 0  # nobody drew its towers: to the west, as most were laid out
    dom.props["class"] = "castle"
    assert not views._front(w, dom, np.zeros(2), 60, 76).any()


def test_rocks_like_towers_are_what_one_looks_at():
    from types import SimpleNamespace as NS
    from photocopy import views
    tall = lambda x, z: np.where(np.hypot(np.asarray(x) - 0, np.asarray(z) + 800) < 60, 120.0, 0.0)  # one rock 800 m to the north, and a long hill to the south
    w = NS(data=dict(peaks=[dict(x=0.0, y=120.0, z=-800.0), dict(x=0.0, y=60.0, z=900.0)]), height=lambda x, z, what="ground": np.atleast_1d(tall(x, z) + np.clip((np.asarray(z) - 300) / 10, 0, 60)))
    t = views._towers(w)
    assert len(t) == 1 and t[0][3] > 100
    f = NS(az=np.arange(0, 360, 5.0), eye=(0, 1.7, 0), sees=lambda P, tol: np.ones(len(P), bool))
    v = views._rocks(f, t)
    assert v[0] > .6 and v[36] == 0 and not views._rocks(f, t[:0]).any()


def test_a_monastery_on_its_rock_is_what_one_looks_at():
    """Meteora's first view had one cone of rock and no monastery."""
    from types import SimpleNamespace as NS
    rock = lambda x, z: 70.0 * (np.hypot(np.atleast_1d(np.asarray(x, float)) - 300, np.atleast_1d(np.asarray(z, float))) < 40)
    place = lambda name, x, z, sure=.9: NS(name=name, geom=shapely.Point(x, z), props={"confidence": sure})
    w = NS(height=lambda x, z, *_: rock(x, z), data={"near": {"place": [place("Holy Monastery of the Test", 300, 0), place("Monastery Street Café", 0, 300), place("Holy Monastery of the Test", 306, 4)]}})
    P = views._perched(w)
    assert len(P) == 1 and abs(P[0, 0] - 300) < 1 and P[0, 3] > 60, "one on a rock, and the café in the plain is none"
    f = NS(az=np.arange(0, 360, 3.0), eye=np.array([0.0, 1.65, 0.0]), sees=lambda Q, by: np.ones(len(Q), bool))
    v = views._cloisters(f, P)
    assert v[30] > .6 and v[0] == 0 and v[90] == 0


def test_a_mountain_as_broad_as_the_town_is_what_one_looks_at():
    """Cape Town's first view had its back half turned on Table Mountain, for a table has no horn."""
    from types import SimpleNamespace as NS
    az, elev = np.arange(0, 360, 3.0), np.full((120, 2), -5.0)
    table = views._between(az, 180) < 30
    elev[:, 1] = np.where(table, 9, 1)
    f = NS(az=az, eye=np.array([0.0, 2, 0]), d=np.array([50.0, 6000.0]), elev=elev, skyline=elev.max(1))
    peak = dict(name="Table Mountain", x=0.0, z=6000.0, y=1000.0, known=4)
    v = views._massif([peak], f)
    assert v[60] > .6 and v[0] == 0 and v[60] > v[53] and not views._massif([dict(peak, known=0)], f).any()


def test_a_towns_gate_is_told_from_a_hotel_and_a_motor_works():
    from photocopy import views
    old = ["Markusturm", "Klingentor", "Brama Floriańska", "Staroměstská věž", "Porta Nuova", "Galata Kulesi", "Zytglogge clock tower", "Raekoja torn"]
    assert all(views.GATES.search(q) for q in old)
    assert not any(views.GATES.search(q) for q in ["Elektromotor", "Rathaus", "Turmcafé Müller", "Harry's Bar", "Portal Verlag"])


def test_a_fjord_is_a_look_between_two_walls():
    az = np.arange(0, 360, views.STEP)
    d = np.array([100.0, 1000.0, 4000.0])
    elev = np.full((len(az), 3), -5.0)
    side = views._between(az, 90)
    elev[(side >= 9) & (side <= 40), 2] = 20.0  # high to the left and to the right, a kilometre and more away
    f = SimpleNamespace(az=az, d=d, elev=elev, skyline=elev.max(1))
    t = views._trough(f, np.zeros(len(az), bool))
    assert t.max() > .9 and views._between(az[t.argmax()], 90) < 7
    assert t[views._between(az, 270) < 60].max() == 0
    assert views._trough(f, np.ones(len(az), bool)).max() == 0, "not from under a house's wall"


def test_a_city_of_towers_across_the_water_is_a_skyline():
    g = Grid(1024, 256)
    tower = lambda k, h: Feature(shapely.box(-600 + 40 * k, -920, -580 + 40 * k, -900), {"height": h})
    w = SimpleNamespace(grids=[g], data=dict(near=dict(building=[tower(k, 150.0 + 5 * k) for k in range(30)]), wet={0: np.ones((256, 256), bool)}))
    v = dict(x=0.0, y=2.0, z=0.0, yaw=0.0)
    assert 10 < views.skyline(w, v) < 25
    assert views.skyline(w, dict(v, yaw=180.0)) == 0
    w.data["wet"][0][:] = False
    assert views.skyline(w, v) == 0, "from a street it is only a street"


def test_lights_come_on_after_sunset():
    from datetime import datetime, timezone

    from photocopy import daylight, geo
    w = SimpleNamespace(when=datetime(2023, 7, 15, 1, 30, tzinfo=timezone.utc), frame=SimpleNamespace(lat=22.29, lon=114.17))
    t = daylight.dusk(w, lambda t: 0.0)
    assert -7.5 < geo.sun(22.29, 114.17, t)[0] < -6 and 11 <= t.hour <= 12, "half past seven in the evening there"
    assert daylight.dusk(w, lambda t: 1.0) is None


def test_a_mosque_is_met_from_its_court():
    w = SimpleNamespace(data=dict(near={}), place=dict(cc="TR"), frame=SimpleNamespace(lat=41.0054, lon=28.9768))
    f = SimpleNamespace(props={"class": "mosque"}, geom=shapely.box(-30, -30, 30, 30))
    x, z = views._front(w, f, np.zeros(2), 60.0, 40.0)
    assert x < -.3 and z < -.7, "Mecca lies to the south-east of Istanbul"


def test_a_new_world_church_is_met_from_its_street():
    seg = SimpleNamespace(props={"subtype": "road", "class": "residential"}, geom=shapely.LineString([(30, -90), (30, 90)]))
    w = SimpleNamespace(data=dict(near={"segment": [seg]}), place=dict(cc="US"), frame=SimpleNamespace(lat=32.1, lon=-81.1))
    f = SimpleNamespace(props={"class": "church"}, geom=shapely.box(-22, -8, 22, 8))
    assert views._front(w, f, np.zeros(2), 20.0, 22.0) @ (1, 0) > .99
    w.data["near"]["land_use"] = [SimpleNamespace(props={"class": "park"}, geom=shapely.box(-90, -30, -40, 30))]
    assert views._front(w, f, np.zeros(2), 20.0, 22.0) @ (1, 0) < -.99, "a square goes before a street that is nearer"
    w.place["cc"] = "DE"
    assert views._front(w, f, np.zeros(2), 20.0, 22.0)[0] < 0


def test_a_railing_at_ones_elbow_is_turned_away_from():
    from types import SimpleNamespace
    from photocopy import kit, views
    def seen(*ends):
        K = kit.Kit()
        for x0, z0, x1, z1 in ends:
            K.members.append((x0, 1.0, z0, .06, x1, 1.0, z1, .06, 0, "#333333", 0, 0))
        w = SimpleNamespace(data={"fences": kit.pack(K)})
        return views._off_rail(w, dict(x=0.0, y=1.65, z=0.0, yaw=0.0, pitch=0.0, lens=50))["yaw"]
    assert 350 < seen((1.4, 0, 1.4, -2)) < 360  # to the right of whoever looks north: a few degrees to the left
    assert seen((-2, -1.2, 2, -1.2)) == 0  # right across
    assert seen((30, 0, 30, -3)) == 0


def test_a_river_that_goes_round_a_rock_is_told_from_one_that_goes_by():
    az = np.arange(0, 360, views.STEP)
    off = np.abs((az - 285 + 180) % 360 - 180)
    by = np.where(off < 48, 90 - off, 0)  # nearest in the middle
    round_ = np.where(off < 36, 15 + 60 * np.exp(-((off - 26) / 6) ** 2), 0)  # an arm on each hand, and the far side of the bend between them
    assert views._round_a_rock(az, by) is None
    middle, wide = views._round_a_rock(az, round_)
    assert abs(middle - 285) < 4 and 66 <= wide <= 78


def test_a_cathedral_that_stands_apart_from_the_houses_is_as_high_as_its_towers():
    from photocopy import gothic
    kit = gothic.Scheme(np.array([0.0, 0.0]), np.array([1.0, 0.0]), 6.0, 80, 7, 25, 40, [], None, [gothic.Tower(6, v, 12, 12, 64, 64) for v in (-12, 12)], 20, 12)
    slab = np.array([[1.0, 6.3, 1.0], [70.0, 6.3, 1.0], [70.0, 6.3, -1.0]])
    w = SimpleNamespace(data={"buildings": {"position": slab}, "sheer": [dict(is_="kit", scheme=kit, near=True)]}, height=lambda x, z, *a: np.array([6.0]))
    f = Feature(shapely.box(0, -20, 90, 20), {"subtype": "religious", "class": "cathedral", "height": 21.0})
    (high, tips), = views._built(w, [f]).values()
    assert high == 73 and sorted(tips) == [(6.0, -12.0), (6.0, 12.0)]


def test_nobody_stands_in_a_dry_moat():
    from types import SimpleNamespace as N
    ground = lambda x, z, kind=None: np.where(np.abs(np.asarray(z, float)) < 5, -2.4, 0.0)
    w = N(height=ground, data={"near": {"building": [0] * 40}})
    assert views._open(w, np.array([0.0, 0.0]), np.array([0.0, 30.0]), by=1.5).tolist() == [False, True]
