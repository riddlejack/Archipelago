"""Where a mountain is seen from, for whoever gave its top."""

import math
from types import SimpleNamespace

import numpy as np
import shapely

from photocopy import overlook, views
from photocopy.geo import Frame
from photocopy.raster import Grid

G = Grid(13000, 500)
X, Z = G.centres()


def _horn(high=900.0, wall=False):
    h = 400 + high * np.exp(-np.hypot(X, Z) / 700).astype(np.float32)
    if wall:  # a ridge as high as the horn, all along its south side
        h = np.maximum(h, 400 + high * np.exp(-((Z - 1800) / 200) ** 2))
    return h.astype(np.float32)


def _up(h, x, z):
    return math.degrees(math.atan2(h.max() - G.sample(h, np.array([x]), np.array([z]))[0], math.hypot(x, z)))


def test_one_stands_where_the_mountain_fills_the_picture():
    h = _horn()
    x, z, sign = overlook.choose(G, h, None, (0.0, 0.0), 420.0, np.zeros((0, 2)), 6000.0)
    assert not sign and 6 < _up(h, x, z) < 20
    assert z > 0  # from the south, where the sun is


def test_a_viewpoint_goes_before_a_better_field():
    x, z, sign = overlook.choose(G, _horn(), None, (0.0, 0.0), 420.0, np.array([[-3600.0, 900.0], [300.0, 100.0]]), 6000.0)
    assert sign and (x, z) == (-3600.0, 900.0)


def test_nobody_looks_at_a_mountain_through_another():
    x, z, _ = overlook.choose(G, _horn(wall=True), None, (0.0, 0.0), 420.0, np.array([[0.0, 4000.0]]), 6000.0)
    assert z < 1800 or z < 2200 and _up(_horn(wall=True), x, z) > 0


def test_nobody_stands_in_the_lake_but_on_its_shore():
    cover = np.where(Z > 1500, 80, 30)
    for north in (1, -1):
        x, z, _ = overlook.choose(G, _horn(), cover, (0.0, 0.0), 420.0, np.zeros((0, 2)), 6000.0, north)
        assert G.sample((cover == 80).astype(np.float32), np.array([x]), np.array([z]))[0] < .5


def _asked(monkeypatch, h, feats):
    monkeypatch.setattr(overlook.spine, "asked", lambda fr, top: False)  # (tests/test_spine.py)
    monkeypatch.setattr(overlook.dem, "terrarium", lambda fr, g: G.sample(h, *(v.ravel() for v in g.centres())).reshape(g.n, g.n).astype(np.float32))
    monkeypatch.setattr(overlook.imagery, "worldcover", lambda fr, g: None)
    monkeypatch.setattr(overlook.overture, "index", lambda: {})
    monkeypatch.setattr(overlook.overture, "query", lambda ty, fr, half, idx, classes=None: [f for f in feats if f.props["class"] in classes])
    return overlook.find(46.0, 7.0)


def _peak(name, x, z, high, tongues=0, kind="peak"):
    return SimpleNamespace(name=name, geom=shapely.Point(x, z), props={"class": kind, "elevation": high, "names": dict(common=[("en", name)] * tongues)})


def test_the_top_of_a_mountain_is_told_from_a_place_beside_one(monkeypatch):
    got = _asked(monkeypatch, _horn(), [_peak("The Knob", 5, 5, 1300), _peak("Great Horn (Grosses Horn)", 60, -90, 1295, 40, "volcano")])
    assert got["name"] == "Great Horn"  # as the world calls it
    x, z = Frame(46.0, 7.0).xz(*got["at"])
    assert abs(math.hypot(x, z) - got["off"]) < 20 and abs((math.degrees(math.atan2(-x, z)) - got["bearing"] + 180) % 360 - 180) < 1
    assert _asked(monkeypatch, _horn(), [_peak("Far Horn", 2500, 0, 700)]) is None
    assert _asked(monkeypatch, _horn(60), [_peak("Mole Hill", 0, 0, 460)]) is None  # one sees all of a hill from beside it
    assert _asked(monkeypatch, _horn(), [_peak(None, 0, 0, 1300)]) is None


def test_a_village_under_a_horn_is_not_its_top(monkeypatch):
    h = np.roll(_horn(), 3, 1)  # the horn stands 156 m to the east of the spot, and a higher one just past it
    h = np.maximum(h, np.roll(_horn(1200), 12, 1))
    assert _asked(monkeypatch, h, [_peak("Little Horn", 156, 0, 1300)]) is None


def test_the_first_look_is_at_the_mountain(world):
    far = world.height(0, 0)[0] + world.origin_elevation + 900
    world.data["overlook"] = dict(name="Great Horn", top=(-300.0, -5000.0, far))
    try:
        best = views.find(world, many=1)[0]
    finally:
        del world.data["overlook"]
    assert best["name"] == "Great Horn" and abs(best["yaw"] - math.degrees(math.atan2(-300 - best["x"], 5000 + best["z"])) % 360) < 1
    assert 3 < best["pitch"] < 14


def test_a_long_bridge_is_seen_from_the_shore_and_not_from_its_deck():
    """A strait 900 m wide, a hill on its southern shore, and a bridge from north to south across it."""
    g = Grid(2000, 250)
    x, z = g.centres()
    wet = np.abs(z) < 450
    h = np.where(wet, -90.0, np.clip(np.abs(z) - 450, 0, 60) * .5 + 5).astype(np.float32)
    h += 70 * np.exp(-((x - 600) ** 2 + (z - 750) ** 2) / 120 ** 2)
    line = shapely.LineString([(0, -700), (0, 700)])
    got = overlook.beside(g, h, np.where(wet, 80, 30), line, np.zeros((0, 2)))
    assert got and overlook.BESIDE[0] < abs(got[0]) < overlook.BESIDE[1] + 1 and abs(got[1]) > 440 and not got[2]
    assert overlook.beside(g, h, np.where(wet, 80, 30), line, np.array([[-400.0, 760.0]]))[2]  # a viewpoint on the map
    assert overlook.beside(g, h, np.full(h.shape, 80), line, np.zeros((0, 2))) is None  # nowhere to stand


def test_a_bay_of_islands_is_seen_from_a_boat_among_them():
    """Steep islands 3 km to the south of the spot, and to the north a long low shore that is nearer."""
    g = Grid(4500, 384)
    x, z = g.centres()
    h = np.full(np.broadcast_shapes(x.shape, z.shape), -5, np.float32)
    for a, b in ((-700, 2900), (0, 3300), (700, 2800)):
        h = np.where(np.hypot(x - a, z - b) < 160, 110, h).astype(np.float32)
    wet = h < 0
    at = overlook.among(g, h, wet)
    assert at and 1200 < at[1] < 2700 and abs(at[2] - 180) < 40
    assert overlook.among(g, np.where(z < -1500, 4, -5).astype(np.float32), ~np.broadcast_to(z < -1500, h.shape)) is None


def test_the_boat_lies_on_the_water_and_not_on_an_island():
    """Ha Long: the only dry spots within reach were in the wood on top of one, and one of them won."""
    w = SimpleNamespace(data=dict(overlook=dict(bay=True, bearing=176.0)), origin_elevation=0.0, height=lambda x, z, what="ground": np.array([60.0 if z > 300 else -4.0]))
    az = np.arange(0, 360, 3.0)

    def fan(way, high):  # a wall of one height all round, but for four islands one behind the other
        sky, d = np.full(120, 1.0), np.full(120, 9000.0)
        for k, (h, far) in enumerate(((high, 400), (5, 2500), (8, 900), (3, 5000))):
            on = views._between(az, way - 24 + 15 * k) < 6
            sky[on], d[on] = h, far
        return SimpleNamespace(az=az, skyline=sky, skyline_distance=lambda: d)
    (v, x, z, yaw, _, _, name), = views._mountain(w, [(10.0, 310.0, fan(90, 13)), (120.0, 260.0, fan(200, 40)), (0.0, 80.0, fan(200, 13))], 380)
    assert (x, z, name) == (0.0, 80.0, "Among the islands") and views._between(yaw, 200) < 12


def test_a_walled_hill_is_seen_from_across_the_valley():
    """The Alhambra given by its middle: a garden inside it was the first view, and people know it from the hill over the river."""
    g = Grid(1500, 256)
    x, z = g.centres()
    h = 60 * np.exp(-((x / 320) ** 2 + (z / 160) ** 2) ** 2) + 45 * np.clip((-z - 380) / 200, 0, 1)  # the hill, the valley north of it, and a hill across from it
    towers = np.array([(a, b) for a in np.linspace(-240, 240, 7) for b in (-90, 90)], float)
    whole = shapely.convex_hull(shapely.MultiPoint(towers))
    sx, sz, sign, (tx, tz, y), wide = overlook.across(g, h, None, whole, towers, np.array([(40.0, -640.0), (60.0, 20.0)]), 1)
    assert sign and (sx, sz) == (40, -640), "from the viewpoint across the valley, and not from the one inside the walls"
    assert abs(tx) < 60 and -100 < tz < 40 and 60 < y < 90 and 30 < wide < 60
    sx, sz, sign, *_ = overlook.across(g, h, None, whole, towers, np.zeros((0, 2)), 1)
    assert not sign and whole.distance(shapely.Point(sx, sz)) > overlook.BEFORE[0]


def test_the_edge_of_a_wall_is_no_mountains_top():
    g = Grid(3500, 200)
    x, z = g.centres()
    wall = np.where(x < 30, 0, 600 + 400 * np.exp(-np.hypot(x - 300, z) / 900)).astype(np.float32)  # the top is 300 metres in from the edge, as at Preikestolen
    assert overlook._edge(g, np.roll(wall, -3, 1))
    assert not overlook._edge(g, 700 * np.exp(-np.hypot(x, z) / 900).astype(np.float32))  # the top itself
    crater = np.where(np.hypot(x, z) < 400, 2300, 2700 - np.hypot(x, z) / 5).astype(np.float32)
    assert not overlook._edge(g, crater)


def test_a_mountain_with_a_fall_at_its_foot_is_seen_from_below_the_fall():
    from photocopy import fallpeak
    g = Grid(3500, 200)
    x, z = np.broadcast_arrays(*g.centres())
    h = 460 * np.clip(1 - np.hypot(x, z) / 600, 0, 1)
    got = fallpeak.spot(g, h, (0.0, 0.0), 460.0, 0.0, [(100.0, 1500.0, "Foss"), (0.0, 3000.0, "Too far"), (-900.0, 0.0, None)])
    assert got and got[2][2] == "Foss" and 1560 < np.hypot(got[0], got[1]) < 1590
    # nor where a hill stands between them
    assert fallpeak.spot(g, h + 300 * np.exp(-((x - 60) ** 2 + (z - 1000) ** 2) / 200**2), (0.0, 0.0), 460.0, 0.0, [(100.0, 1500.0, "Foss")]) is None


def test_a_car_park_named_for_a_lookout_means_the_lookout(monkeypatch):
    f = lambda name, kind, x, z: SimpleNamespace(name=name, geom=shapely.Point(x, z), props={"class": kind})
    feats = [f("Zion Canyon Overlook Parking", "parking", 4, 3), f("Canyon Overlook", "viewpoint", -485, -4), f("Pullout", "viewpoint", 600, 0), f(None, "viewpoint", 90, 0)]
    monkeypatch.setattr(overlook.overture, "index", lambda: {})
    monkeypatch.setattr(overlook.overture, "query", lambda ty, fr, half, idx, classes=None: [q for q in feats if classes is None or q.props["class"] in classes])
    name, lat, lon = overlook.lot(37.2133, -112.9405)
    assert name == "Canyon Overlook" and abs(Frame(37.2133, -112.9405).xz(lat, lon)[0] + 485) < 2
    feats[1] = f("Observation Point", "viewpoint", -485, -4)  # another one's
    assert overlook.lot(37.2133, -112.9405) is None
    feats[0] = f("Zion Lodge", "hotel", 4, 3)
    assert overlook.lot(37.2133, -112.9405) is None
