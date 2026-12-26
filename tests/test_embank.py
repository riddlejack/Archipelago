"""Walls that hold a street up over a river: found in a survey that smeared them, and the ground on either side made level."""
from datetime import datetime, timezone
from types import SimpleNamespace

import numpy as np
import pytest
import shapely
from scipy import ndimage

from photocopy import embank, quays, surface, water
from photocopy.raster import Grid
from photocopy.sources.overture import Feature


def quay(slope: float, native: float = .5):
    """A straight river with streets five metres over it, and houses set back on both sides. The survey made each wall `slope` metres broad."""
    g = Grid(256, 512)
    x, z = g.centres()
    ground = np.interp(abs(x), [30 - slope / 2, 30 + slope / 2], [-6, 0]).astype(np.float32)
    wet = abs(x) < 30 - slope / 2
    houses = [Feature(shapely.box(s * a, b, s * (a + 12), b + 14) if s > 0 else shapely.box(-a - 12, b, -a, b + 14), {"id": f"{s}{a}{b}", "class": "apartments"})
              for s in (-1, 1) for a in (42, 62, 82) for b in range(-200, 200, 16)]
    w = SimpleNamespace(place={"cc": "FR"}, frame=SimpleNamespace(lat=48.8, lon=2.3), when=datetime(2026, 6, 1, 12, tzinfo=timezone.utc), origin_elevation=30.0, grids=[g], ground=[ground.copy()], notes=[],
                        data={"near": {"segment": [], "building": houses, "infrastructure": [], "water": []}, "scans": [None], "native": [np.full((g.n, g.n), native)], "survey": ground,
                              "wet": {0: wet}, "water_wet": [wet], "water_level": [np.full((g.n, g.n), -5., np.float32)]})
    w.note = lambda *a: w.notes.append(a)
    w.height = lambda x, z: g.sample(w.ground[0], np.atleast_1d(np.asarray(x, float)), np.atleast_1d(np.asarray(z, float)))
    return w


@pytest.mark.parametrize("slope", (2.0, 4.0))
def test_a_smeared_quay_becomes_a_wall_with_level_ground_behind_it(slope):
    w = quay(slope)
    embank.lay(w)
    walls = w.data["embanked"]
    assert sum(np.hypot(*np.diff(line, axis=0).T).sum() for line, *_ in walls) > 700  # both banks, but for the rim of the ring
    for line, top, foot, under, way in walls:
        assert np.all(abs(abs(line[:, 0]) - 30) < 2) and np.allclose(top, 0, atol=.35) and under and not way
    z = np.linspace(-150, 150, 40)
    for s in (-1, 1):
        assert w.height(np.full(40, s * 33.), z) == pytest.approx(np.zeros(40), abs=.2)
        assert w.height(np.full(40, s * 26.), z).max() < -4.5


@pytest.mark.parametrize("sort,least,most", [("canal", 700, 900), ("river", 0, 1)])
def test_a_canal_in_a_town_has_walls_however_low_its_streets_lie(sort, least, most):
    """Amsterdam's stand a metre over the water: every other stretch of the Keizersgracht was a grassy bank."""
    w = quay(2.0)
    low = np.interp(abs(w.grids[0].centres()[0]), [28, 31], [-.95, 0]).astype(np.float32)  # (the laser has the water's own face)
    w.ground, w.data["survey"], w.data["water_level"] = [low.copy()], low, [np.full_like(low, -.95)]
    w.data["near"]["water"] = [Feature(shapely.box(-29, -256, 29, 256), {"id": "gracht", "subtype": sort})]
    x = w.grids[0].centres()[0]
    w.data["wet"][0] &= (abs(x) < 23)  # (a bank had been laid within it, as a river has one)
    embank.lay(w)
    assert (w.data["wet"][0][:, abs(x[0]) < 27].mean() > .9) == (sort == "canal")
    assert least <= sum(np.hypot(*np.diff(line, axis=0).T).sum() for line, *_ in w.data["embanked"]) <= most


def test_a_house_built_out_over_the_water_has_the_wall_round_it():
    w, house = quay(2.0), shapely.box(12, -20, 36, 20)
    w.data["near"]["building"].append(Feature(house, {"id": "cafe", "class": "commercial"}))
    deck = shapely.contains_xy(house.buffer(2.4, join_style="mitre"), *w.grids[0].centres())
    w.ground[0][deck], w.data["decked"] = 0, deck  # as quays.stand leaves it; the survey has the river bed there
    w.data["wet"][0] &= ~deck
    embank.lay(w)
    front = shapely.LineString([(9.6, -15), (9.6, 15)])
    got = shapely.union_all([shapely.LineString(line).buffer(1.5) for line, *_ in w.data["embanked"]])
    assert front.intersection(got).length > 25


def test_a_bridge_in_the_survey_is_no_wall_across_the_river():
    w = quay(2.0)
    x, z = w.grids[0].centres()
    w.data["survey"] = np.where((abs(z) < 6) & (abs(x) < 34) & (x > -12), .5, w.data["survey"]).astype(np.float32)  # what the laser left of it
    embank.lay(w)
    assert w.data["embanked"] and all(np.all(abs(line[:, 0]) > 27) for line, *_ in w.data["embanked"])


def test_open_country_has_no_walls():
    w = quay(3.0)
    w.data["near"]["building"] = w.data["near"]["building"][:2]
    before = w.ground[0].copy()
    embank.lay(w)
    assert not w.data["embanked"] and np.array_equal(before, w.ground[0])


def river_miles_off(houses, shelving=False, inside=None, own=()):
    w = quay(3.0)
    if inside is not None:
        w.ground[0] = np.where(w.data["wet"][0], w.ground[0], inside).astype(np.float32)
    far = Grid(2048, 512)
    x, z = far.centres()
    wet = abs(x) < 60
    w.grids.append(far)
    w.ground.append(np.where(wet, np.interp(abs(x), [44, 60], [-8, -4.8]) if shelving else -8, np.interp(abs(x), [60, 90], [-4.6, 0])).astype(np.float32))
    w.data["wet"][1] = wet
    w.data["water_level"].append(np.full(wet.shape, -5., np.float32))
    w.data["embanked"] = [*own]
    w.data["mid"] = {"building": [Feature(shapely.box(s * a, b, s * (a + 30), b + 34) if s > 0 else shapely.box(-a - 30, b, -a, b + 34), {"class": "apartments"})
                                  for s in (-1, 1) for a in (80, 130, 180, 230) for b in houses]}
    embank.afar(w)
    return w, far


def test_a_river_miles_off_has_walls_too():
    w, far = river_miles_off(range(-2000, 2000, 50))
    walls = w.data["embanked"]
    assert sum(np.hypot(*np.diff(line, axis=0).T).sum() for line, *_ in walls) > 5000
    for line, top, foot, under, way, broad in walls:
        assert np.all(abs(line[:, 1]) > 200) and np.all(abs(abs(line[:, 0]) - 52.6) < 1) and np.all(top > -3.5) and np.all(foot < -5)
    behind = far.sample(w.ground[1], np.array([-66., 66.]), np.array([900., 900.]))
    assert np.all(behind > -3.5)  # the ground is up to the wall's height behind it, no beach


def test_behind_them_the_fine_ground_is_level_out_to_the_near_squares_edge():
    """Its own walls stop short of the edge, and the walk behind Tower Bridge's south parapet fell into a trough there."""
    w, _ = river_miles_off(range(-2000, 2000, 50))
    near = w.grids[0]
    x, z = near.centres()
    w.ground[0] = before = np.interp(abs(x), [54, 80], [-8, 0]).astype(np.float32)
    w.ground[0] = before.copy()
    embank.afar(w)
    at = np.array([-66., -58., 58., 66.])
    for rim in (near.half - 3, 3 - near.half):
        assert near.sample(before, at, np.full(4, rim)).min() < -6
        assert near.sample(w.ground[0], at, np.full(4, rim)).min() > -3.6
    assert np.array_equal(w.ground[0][60:-60], before[60:-60])  # farther in the square's own walls hold it


def test_they_are_as_high_at_the_near_squares_edge_as_the_streets_inside_it():
    """Past Tower Bridge the walk behind the parapet lay half a metre lower beyond the edge than before it."""
    houses = range(-2000, 2000, 50)
    was, now = river_miles_off(houses)[0], river_miles_off(houses, inside=-1.4)[0]
    tops = lambda w, far: np.concatenate([top[abs(line[:, 1] - far) < 30] for line, top, *_ in w.data["embanked"]])
    half = now.grids[0].half
    assert tops(was, half).max() < -2.5 and abs(tops(now, half) + 1.4).max() < .3
    assert np.allclose(tops(was, half + 300), tops(now, half + 300))
    low = river_miles_off(houses, inside=-5.5)[0]  # a quay down by the water, with the street's own wall behind it
    assert np.allclose(tops(was, half), tops(low, half))


def test_where_the_near_square_has_its_own_wall_out_to_its_edge_the_two_meet():
    """The outer one lay farther out over the Seine, ran on inside the square and ended in the water as a stump."""
    from shapely import LineString, Point
    n = quay(3.0).grids[0]
    own = [(np.array([[s * 41., n.half - 30], [s * 41., n.half - 2]]), np.full(2, -3.), np.full(2, -6.), True, False) for s in (-1, 1)]
    w, _ = river_miles_off(range(-2000, 2000, 50), own=own)
    outer = [LineString(q[0]) for q in w.data["embanked"] if len(q) > 5]
    ends = [Point(s * 41., n.half - 2) for s in (-1, 1)]
    for p in ends:
        q, top = min(((q[0], q[1]) for q in w.data["embanked"] if len(q) > 5), key=lambda t: LineString(t[0]).distance(p))
        k = np.hypot(*(q - np.array(p.coords[0])).T).argmin()
        assert np.allclose(q[k], p.coords[0]) and top[k] == -3
    inside = shapely.box(-n.half, 0, n.half, n.half - 3)
    assert not any(q.intersects(inside) for q in outer)
    assert any(q.intersects(shapely.box(-n.half, -n.half, n.half, 0)) for q in outer)  # at the other edge it has none, and they run on in


def test_no_bank_of_earth_lies_before_them():
    w, far = river_miles_off(range(-2000, 2000, 50), shelving=True)
    assert far.sample(w.ground[1], np.array([-52., 52.]), np.array([900., 900.])).max() < -6  # five is the water


def test_its_walls_run_on_past_a_broad_square_but_not_into_the_country():
    """The Seine lay between grassy slopes before the Place de la Concorde, where hardly a house stands near the water."""
    w, _ = river_miles_off([b for b in range(-900, 2000, 50) if not 700 < b < 1300])
    z = np.concatenate([line[:, 1] for line, *_ in w.data["embanked"]])
    assert np.diff(np.unique(np.r_[z[z > 300], 300, 1900])).max() < 120  # nowhere a gap
    assert z.min() > -1150  # and none along the fields


def test_a_wall_on_bare_rock_is_built_of_that_rock():
    g = Grid(64, 128)
    crag = np.zeros((128, 128), bool)
    crag[:, :40] = True
    assert embank._by(g, crag, np.array([(-22., 0.), (-18., 4.)])) and not embank._by(g, crag, np.array([(30., 0.), (34., 4.)]))
    grey = embank._native(SimpleNamespace(data={"rock_seen": np.array([.2, .2, .2])}))
    assert grey[1:3] == grey[3:5] and 0x70 < int(grey[1:3], 16) < 0xa0
    assert embank._native(SimpleNamespace(data={})) is None


def test_a_pier_in_a_lake_stands_in_it_with_walls_and_the_shore_beside_it_shelves():
    w = quay(2.0)
    g = w.grids[0]
    x, _ = g.centres()
    x = np.broadcast_to(x, (g.n, g.n))
    # the laser gave nothing back off the lake, and what is between its last returns was filled in level
    w.data["survey"] = np.zeros((g.n, g.n), np.float32)
    w.data["wet"][0] = w.data["water_wet"][0] = abs(x) < 30
    w.data["water_level"] = [np.full((g.n, g.n), -1.8, np.float32)]
    w.ground[0] = np.interp(abs(x), [20, 34], [-4, 0]).astype(np.float32)
    w.data["near"]["water"] = [Feature(shapely.box(-30, -256, 30, 256), {"id": "l", "subtype": "lake", "class": "lake"})]
    embank.lay(w)
    assert not w.data["embanked"]
    w.data["near"]["land_use"] = [Feature(shapely.box(30, -256, 41, 256), {"id": "p", "subtype": "pedestrian", "class": "pedestrian"})]
    embank.lay(w)
    assert sum(np.hypot(*np.diff(line, axis=0).T).sum() for line, *_ in w.data["embanked"]) > 350
    for line, top, foot, under, _ in w.data["embanked"]:
        assert under and np.all(abs(line[:, 0] - 30) < 2) and np.allclose(top, 0, atol=.2) and foot.max() < -2.5


def test_a_building_that_stands_in_the_river_opens_the_bank_under_its_edge():
    from photocopy import things
    w = quay(2.0)
    g = w.grids[0]
    x, _ = g.centres()
    x = np.broadcast_to(x, (g.n, g.n))
    w.data["wet"][0] = w.data["water_wet"][0] = x < 0
    w.data["water_level"] = [np.full((g.n, g.n), -7.0, np.float32)]
    w.data["survey"] = w.ground[0] = np.where(x < 0, -9, 0).astype(np.float32)
    w.height = lambda x, z: np.zeros(1)
    dock = {"is": "block", "of": "concrete", "colour": "#999999", "size": [40, 12, 60]}
    touch = {"thing": "Dock", "at": "0,0", "turn": 0, "instead": True, "parts": [{**dock, "at": [21, -11, 0]}]}
    w.data["touches"] = [touch]
    things_said, things.said = things.said, lambda w: w.data["touches"]
    spot, things._spot = things._spot, lambda w, t: (0.0, 0.0)
    try:
        things.docks(w)
        assert w.data["docked"].any() and w.data["wet"][0][(x > 1) & (x < 5) & w.data["docked"]].all()
        assert not w.data["docked"][x > 9].any() and w.ground[0][w.data["docked"]].max() < -8
        w.data.pop("docked")
        touch["parts"][0]["at"] = [21, 0, 0]  # and one that only stands beside the river leaves it alone
        w.data["wet"][0] = x < 0
        things.docks(w)
        assert "docked" not in w.data
        z = np.broadcast_to(g.centres()[1], (g.n, g.n))  # a spur of the bank that runs out before the dock's floor goes with it
        w.data["wet"][0] = (x < 0) & ~((abs(z) < 16) & (x > -13))
        w.ground[0] = w.data["survey"] = np.where(w.data["wet"][0], -9, 0).astype(np.float32)
        touch["parts"] = [{**dock, "size": [50, 12, 60], "at": [12, -11, 0]}, {**dock, "size": [12, .5, 60], "at": [4, -6, 0]}]
        things.docks(w)
        assert w.ground[0][(x < -3) & (abs(z) < 25)].max() < -8 and w.ground[0][x > 12].min() == 0
    finally:
        things.said, things._spot = things_said, spot


def test_no_trench_runs_along_a_house_whose_base_goes_deep_into_a_slope(monkeypatch):
    from photocopy import things
    w = quay(2.0)
    g = w.grids[0]
    w.data["wet"] = {}
    x, z = g.centres()
    w.ground[0] = before = (10 + .7 * np.clip(z, -8, 8)).astype(np.float32)
    w.height = lambda x, z: np.array([10.0])
    base = {"is": "block", "of": "plaster", "colour": "#999999", "size": [16, 3, 6], "at": [0, -2.7, 0]}
    sill = {"is": "block", "of": "metal", "colour": "#999999", "size": [16, .06, .4], "at": [0, 1.7, -2.9]}
    monkeypatch.setattr(things, "said", lambda w: [{"thing": "Pavilion", "at": "0,0", "turn": 0, "instead": True, "parts": [base, sill]}])
    monkeypatch.setattr(things, "_spot", lambda w, t: (0.0, 0.0))
    things.floors(w)
    near = (abs(x) < 7) & (abs(z) < 9)
    assert (w.ground[0] - before)[near & (z < 0)].min() > -.05  # its floor is cut into the hill behind, and nothing before it


def test_people_stand_on_a_pavement_a_thing_lays_over_lower_ground(monkeypatch):
    from photocopy import things
    w = quay(2.0)
    g = w.grids[0]
    w.data["wet"] = {}
    w.ground[0] = np.full((g.n, g.n), 5.0, np.float32)
    w.height = lambda x, z: np.array([5.0])
    slab = lambda y, at: {"is": "block", "of": "stone", "colour": "#999999", "size": [20, .2, 20], "at": [at, y, 0]}
    touch = {"thing": "Walk", "at": "0,0", "turn": 0, "parts": [slab(.2, 0), slab(3, 40)]}
    monkeypatch.setattr(things, "said", lambda w: [touch])
    monkeypatch.setattr(things, "_spot", lambda w, t: (0.0, 0.0))
    things.floors(w)
    at = lambda x: w.ground[0][tuple(int(round(float(v))) for v in g.rc(np.float64(x), np.float64(0)))]
    assert at(0) == pytest.approx(5.4 - things.LAID, abs=.02)  # the top of the slab lies at 5.4
    assert at(0) + .081 < 5.4  # and the map's own path, 8 cm of tar on the ground (paving-sums.ts), stays under it
    assert at(40) == at(-40) == 5  # not under a roof, nor beside it
    high = {"is": "prism", "of": "stone", "colour": "#999999", "line": [[-20, -20], [20, -20], [20, 20], [-20, 20]], "foot": 2, "tall": 6}
    for walked in (False, True):  # a platform as high as a house carries people if it is told to, and its slope stays inside it
        w.ground[0] = np.full((g.n, g.n), 5.0, np.float32)
        touch["parts"] = [{**high, "walked": walked}]
        things.floors(w)
        assert at(0) == pytest.approx(12.94 if walked else 5, abs=.02) and at(19.4) == at(21) == 5
    terrace = {**high, "line": [[-30, -30], [30, -30], [30, 30], [-30, 30]], "foot": -3, "tall": 4.2}  # and so it does where it stands on a terrace, as the Taj Mahal's
    monkeypatch.setattr(things, "said", lambda w: [touch, {**touch, "parts": [terrace]}])
    w.ground[0] = np.full((g.n, g.n), 5.0, np.float32)
    things.floors(w)
    assert at(0) == pytest.approx(12.94, abs=.02) and at(25) == pytest.approx(6.2 - things.LAID, abs=.05)
    monkeypatch.setattr(things, "said", lambda w: [touch])
    w.ground[0] = np.full((g.n, g.n), 5.0, np.float32)
    bar = {"is": "bar", "of": "stone", "colour": "#999999", "from": [10.5, 0, -20], "to": [10.5, 0, 20], "wide": 1.0, "deep": .9}  # a kerb of stone along its edge, sunk in the ground, and a rail
    rail = {**slab(1, -5.5), "size": [.9, .2, 18]}
    wall = {"is": "block", "of": "stone", "colour": "#999999", "size": [1.0, 3, 40], "at": [10.5, -3.4, 0]}
    touch["parts"] = [slab(.2, 0), wall, bar, rail]
    things.floors(w)
    across = [w.ground[0][tuple(int(round(float(v))) for v in g.rc(np.float64(q), np.float64(0)))] for q in np.arange(-8.5, 11)]
    assert min(across) > 5.2 and max(across) < 5.45  # neither a ditch under the kerb nor a ridge under the rail


def test_the_floor_of_a_house_heaps_no_ground_against_its_walls(monkeypatch):
    from photocopy import things
    w = quay(2.0)
    g = w.grids[0]
    w.data["wet"] = {}
    w.height = lambda x, z: np.array([5.0])
    monkeypatch.setattr(things, "_spot", lambda w, t: (0.0, 0.0))
    touch = {"thing": "Tower", "at": "0,0", "turn": 0, "parts": [{"is": "block", "of": "stone", "colour": "#999999", "size": [20, .8, 20], "at": [0, 0, 0]}]}
    monkeypatch.setattr(things, "said", lambda w: [touch])
    for house in (False, True):
        w.ground[0] = np.full((g.n, g.n), 5.0, np.float32)
        touch["instead"] = house
        things.floors(w)
        x, z = g.centres()
        up = w.ground[0] > 5.1
        assert w.ground[0][(abs(x) < 8) & (abs(z) < 8)].min() == pytest.approx(5.8 - things.LAID, abs=.02)
        assert bool(up[np.maximum(abs(x), abs(z)) > 9].any()) is not house  # the ground slopes down inside the walls, over the last metre


def test_the_ground_does_not_come_through_a_flight_of_steps(monkeypatch):
    from photocopy import things
    w = quay(2.0)
    g = w.grids[0]
    w.data["wet"], w.height = {}, lambda x, z: np.array([5.0])
    w.ground[0] = np.full((g.n, g.n), 5.0, np.float32)
    # the Opera House's: twelve steps of 15 cm, 42 cm deep, each block reaching in under the next, turned as they are there
    flight = {"is": "block", "of": "precast", "colour": "#a28a79", "size": [86.4, .5, .77], "at": [0, -.35, 0], "times": {"n": 12, "step": [0, .1511, -.42]}}
    turn = 8
    monkeypatch.setattr(things, "said", lambda w: [{"thing": "Steps", "at": "0,0", "turn": turn, "parts": [flight]}])
    monkeypatch.setattr(things, "_spot", lambda w, t: (0.0, 0.0))
    things.floors(w)
    M = things.moved(things.make([flight]), turn, (0, 5, 0))
    A = np.asarray(M.P, float)[np.asarray(M.T)]
    n = np.cross(A[:, 1] - A[:, 0], A[:, 2] - A[:, 0])
    A = A[n[:, 1] > .9 * np.linalg.norm(n, axis=1)]
    P = (A[:, None] * np.random.default_rng(1).dirichlet((1, 1, 1), (len(A), 300))[..., None]).sum(2).reshape(-1, 3)  # points all over the treads
    ground = ndimage.map_coordinates(w.ground[0], g.rc(P[:, 0], P[:, 2]), order=1)
    risen = P[:, 1] > 5.05
    assert (ground[risen] < P[risen, 1]).mean() > .995 and w.ground[0].max() > 5.2  # it was a sixth of them; and it comes along underneath


def test_the_ground_stays_under_a_floor_of_any_height(monkeypatch):
    from photocopy import things
    slab = lambda y: {"is": "block", "of": "stone", "colour": "#999999", "size": [20, .1, 20], "at": [0, y, 0]}
    for y in (.0, .16, .17, .22, .28, .3):
        w = quay(2.0)
        g = w.grids[0]
        w.data["wet"] = {}
        w.height = lambda x, z: np.array([5.0])
        w.ground[0] = np.full((g.n, g.n), 5.0, np.float32)
        w.ground[0][:, g.n // 2:] = 5.4  # half of it too low for the floor, and half standing through it
        monkeypatch.setattr(things, "said", lambda w: [{"thing": "Walk", "at": "0,0", "turn": 0, "parts": [slab(y)]}])
        monkeypatch.setattr(things, "_spot", lambda w, t: (0.0, 0.0))
        things.floors(w)
        i, j = (int(round(float(v))) for v in g.rc(np.float64(0), np.float64(0)))
        k = int(6 / g.cell)
        assert w.ground[0][i - k:i + k, j - k:j + k].max() <= 5 + y + .1 - .055


def test_the_higher_end_of_a_sloping_walk_does_not_lift_the_ground_through_the_lower(monkeypatch):
    from photocopy import things
    w = quay(2.0)
    g = w.grids[0]
    w.data["wet"] = {}
    w.height = lambda x, z: np.array([5.0])
    w.ground[0] = np.full((g.n, g.n), 5.0, np.float32)
    deck = lambda y, x: {"is": "block", "of": "stone", "colour": "#999999", "size": [20, .1, 20], "at": [x, y, 0]}
    monkeypatch.setattr(things, "said", lambda w: [{"thing": "Walk", "at": "0,0", "turn": 0, "parts": [deck(.1, 0), deck(.3, 20)]}])  # their tops at 5.2 and 5.4
    monkeypatch.setattr(things, "_spot", lambda w, t: (0.0, 0.0))
    things.floors(w)
    at = lambda x: w.ground[0][tuple(int(round(float(v))) for v in g.rc(np.float64(x), np.float64(0)))]
    assert 5.05 < at(0) < 5.15 and 5.25 < at(20) < 5.35


def test_the_ground_does_not_stand_up_to_a_window_sill_over_a_walk(monkeypatch):
    from photocopy import things
    w = quay(2.0)
    g = w.grids[0]
    w.data["wet"] = {}
    w.height = lambda x, z: np.array([5.0])
    x = g.cell * (np.arange(g.n) - g.n / 2 + .5)
    w.ground[0] = np.repeat(np.interp(x, [6, 11], [5, 9])[None], g.n, 0).astype(np.float32)  # the laser smears a wall over the walk at its foot
    walk = {"is": "block", "of": "stone", "colour": "#999999", "size": [20, .1, 40], "at": [0, .1, 0]}
    sill = {**walk, "size": [.75, .3, 40], "at": [9.5, 2.2, 0]}
    monkeypatch.setattr(things, "said", lambda w: [{"thing": "Walk", "at": "0,0", "turn": 0, "parts": [walk, sill]}])
    monkeypatch.setattr(things, "_spot", lambda w, t: (0.0, 0.0))
    things.floors(w)
    at = lambda x: w.ground[0][tuple(int(round(float(v))) for v in g.rc(np.float64(x), np.float64(0)))]
    assert max(at(q) for q in np.arange(-9.5, 9.6)) < 5.2


def test_no_street_is_laid_over_the_edge_of_a_told_quay(monkeypatch):
    from photocopy import paving, things
    w = quay(2.0)
    g = w.grids[0]
    w.data["wet"] = {}
    x = g.cell * (np.arange(g.n) - g.n / 2 + .5)
    w.ground[0] = np.repeat(np.interp(x, [9, 11], [0, 9])[None], g.n, 0).astype(np.float32)
    walk = {"is": "block", "of": "stone", "colour": "#999999", "size": [20, .1, 60], "at": [0, .1, 0]}
    monkeypatch.setattr(things, "said", lambda w: [{"thing": "Walk", "at": "0,0", "turn": 0, "parts": [walk]}])
    monkeypatch.setattr(things, "_spot", lambda w, t: (0.0, 0.0))
    things.hems(w)
    foot = shapely.union_all(w.data["hems"])
    assert foot.contains(shapely.Point(11, 0)) and foot.contains(shapely.Point(8, 0))  # the wall, and what lies right before it
    assert not foot.intersects(shapely.box(13, -30, 40, 30)) and not foot.intersects(shapely.box(-10, -20, 4, 20))  # neither the street above nor the rest of the walk
    assert shapely.union_all(paving.ledges(w)).contains(shapely.Point(11, 0))  # and paving knows it
    walk["size"][1] = 2
    assert len(things.solid(w)) == 1  # what trees keep clear of is another list, which this one must not stand in for


def test_the_strips_along_a_told_quay_are_known_before_the_streets_are_laid():
    import inspect
    from photocopy import build
    order = inspect.getsource(build)
    assert order.index("things.hems(w)") < order.index("paving.lay(w)") < order.index("things.floors(w)")


def test_a_path_over_a_dock_is_no_walk_beside_the_river():
    w = quay(2.0)
    g, wet = w.grids[0], w.data["wet"][0]
    w.data["near"]["segment"] = [Feature(shapely.LineString([(26, -60), (26, 60)]), {"id": "p", "class": "footway", "subtype": "road"})]
    level = w.data["water_level"][0]
    assert embank._berges(w, g, wet, level).sum() > 100  # at the foot of the quay
    x, z = g.centres()
    w.data["docked"] = (x > 20) & (x < 32) & (abs(z) < 80)
    assert embank._berges(w, g, wet, level) is None  # it lies on the roof of what stands there


def test_the_floor_a_thing_brings_tells_how_far_over_the_ground_it_lies(monkeypatch):
    from photocopy import things
    w = quay(2.0)
    g = w.grids[0]
    w.data["wet"] = {}
    w.ground[0][:] = 0
    walk = {"is": "block", "of": "stone", "colour": "#999999", "size": [20, .3, 30], "at": [0, -.1, 0]}
    seat = {"is": "block", "of": "wood", "colour": "#999999", "size": [.5, .45, 2], "at": [5, .2, 0]}
    monkeypatch.setattr(things, "said", lambda w: [{"thing": "Walk", "at": "0,0", "turn": 0, "parts": [walk, seat]}])
    monkeypatch.setattr(things, "_spot", lambda w, t: (0.0, 0.0))
    things.floors(w)
    n = 1024
    over = things.treads(w, n)
    at = lambda x, z: over[int((z - g.cz + g.half) * n / 2 / g.half), int((x - g.cx + g.half) * n / 2 / g.half)] / 500
    for x, z in ((0, 0), (-8, 12), (5, 0)):  # a seat is nothing to stand on
        assert at(x, z) + w.height(x, z)[0] == pytest.approx(.2, abs=.01)
    assert at(14, 0) == 0


def test_two_runs_of_a_wall_a_step_apart_meet_and_two_of_other_heights_do_not():
    run = lambda x0, x1, top: (np.array([[x0, 0.], [x1, 0.]]), np.array([top, top]), np.array([0., 0.]), True, False)
    runs = [run(0, 10, 3.), run(11.4, 20, 3.1), run(21.4, 30, 5.)]
    embank._met(runs)
    assert max(q[0][:, 0].max() for q in runs[:1]) == 11.4 or runs[1][0][:, 0].min() == 10
    assert runs[2][0][:, 0].min() == 21.4 and runs[1][0][:, 0].max() == 20


def test_a_pavement_laid_level_does_not_lean_on_the_wall_below():
    w = quay(4.0)
    embank.lay(w)
    k, g = w.data["ledges"], w.grids[0]
    p = (k["p"] + k["up"] * .6)[k["good"]]
    was = g.sample(w.ground[0], *p.T)
    x, z = g.centres()
    near = np.min([np.hypot(x - a, z - b) for a, b in p[::4]], 0) < 2
    w.ground[0] = np.where(near, w.ground[0].max(), w.ground[0]).astype(np.float32)  # what paving.level may do
    embank.again(w)
    assert np.abs(g.sample(w.ground[0], *p.T) - was).mean() < .8

    w.ground[0] = high = np.full_like(w.ground[0], w.ground[0].max())  # a street that lies level across it hides it, and gets no trench
    embank.again(w)
    assert np.array_equal(w.ground[0], high)

    w.ground[0] = laid = np.where(near, w.ground[0].max(), w.ground[0]).astype(np.float32)
    w.data["embanked"] = []  # and where the wall turned out to be none, the pavement stays as it was laid
    embank.again(w)
    assert np.array_equal(w.ground[0], laid)


def test_a_quay_wall_goes_on_where_the_survey_lost_it_for_a_few_metres_but_not_for_long():
    from photocopy import embank
    n = 200
    k = dict(p=np.stack([np.arange(n) * .5, np.zeros(n)], 1), at=[0, n], top=np.full(n, 2.0), foot=np.full(n, -3.0), under=np.ones(n, bool), good=np.ones(n, bool))
    k["good"][40:52] = k["good"][100:140] = k["good"][190:] = False  # 6 m, 20 m, and the wall's own end
    k["top"][40:52], k["foot"][40:52], k["under"][44:50] = -1.0, -1.5, False
    embank._closed(k)
    assert k["good"][:100].all() and k["under"][:100].all() and np.allclose(k["top"][:100], 2) and np.allclose(k["foot"][:100], -3)
    assert not k["good"][100:140].any() and not k["good"][190:].any()


def test_a_walk_a_step_over_a_city_river_has_a_kerb_of_stone_and_no_beach(monkeypatch):
    def walls(city):
        w = quay(2.0)
        x, z = w.grids[0].centres()
        low = np.interp(x, [28.5, 30.5, 40, 42], [-5, -4.2, -4.2, 0]).astype(np.float32)  # on one bank; the laser sees the water and not the bed
        w.data["survey"] = np.where(x > 0, low, np.maximum(w.data["survey"], -5)).astype(np.float32)
        w.ground[0], w.data["held"] = np.where(w.data["wet"][0], -6, w.data["survey"]).astype(np.float32), city
        w.data["near"]["water"].append(Feature(shapely.box(-29, -256, 29, 256), {"id": "river", "class": "river", "subtype": "river"}))
        w.data["near"]["land_use"] = [Feature(shapely.box(29, -256, 40, 256), {"id": "riverwalk", "class": "park", "subtype": "park"})]
        w.data["near"]["segment"].append(Feature(shapely.LineString([(33, -240), (33, 240)]), {"id": "walk", "class": "footway", "subtype": "road"}))
        embank.lay(w)
        return sum(np.hypot(*np.diff(line, axis=0).T).sum() for line, top, foot, under, way in w.data["embanked"] if under and np.all(abs(line[:, 0] - 30) < 2.5) and np.all(top < -3))
    from photocopy import folk
    monkeypatch.setattr(folk, "where", lambda w: SimpleNamespace(town=1.0))
    assert walls(True) > 350 and walls(False) < 50
    from photocopy import things  # where a thing lays the walk and its edge, no second wall comes up under it
    told = {"thing": "Riverwalk", "at": "0,0", "turn": 0, "parts": [{"is": "block", "of": "stone", "colour": "#999999", "size": [12, .2, 240], "at": [0, 0, z]} for z in (-120, 120)]}
    monkeypatch.setattr(things, "said", lambda w: [told])
    monkeypatch.setattr(things, "_spot", lambda w, t: (36.0, 0.0))
    assert walls(True) < 50


def test_a_wall_beside_a_ramp_is_no_crag_in_the_middle_of_a_city(monkeypatch):
    from photocopy import folk
    monkeypatch.setattr(folk, "where", lambda w: SimpleNamespace(town=1.0))
    w = quay(2.0)
    x, z = w.grids[0].centres()
    ramp = np.interp(z % 80, [0, 40, 80], [0, 10, 0])
    w.data["survey"] = np.where((x > 0) & (w.data["survey"] > -3), ramp, w.data["survey"]).astype(np.float32)
    w.ground[0], w.data["held"] = w.data["survey"].copy(), True
    embank.lay(w)
    assert sum(np.hypot(*np.diff(line, axis=0).T).sum() for line, *_ in w.data["embanked"] if np.all(line[:, 0] > 20)) > 350


def test_a_rock_out_in_the_sea_gets_no_wall_round_it():
    w = quay(2.0)
    x, z = w.grids[0].centres()
    w.data["skerry"] = (x > 29) & (z > 0)
    embank.lay(w)
    at = np.concatenate([line[:, :2] for line, *_ in w.data["embanked"]])
    assert not ((at[:, 0] > 0) & (at[:, 1] > 6)).any()
    assert ((at[:, 0] > 0) & (at[:, 1] < -6)).sum() > 20 and ((at[:, 0] < 0) & (at[:, 1] > 6)).sum() > 20


def test_no_bare_rock_beside_a_river_in_the_middle_of_a_town(monkeypatch):
    from photocopy import embank, folk, surface
    w = quay(2.0)
    g, wet = w.grids[0], w.data["wet"][0]
    G = w.ground[0]
    dry = ~wet & (G > G[wet].max() + 1)
    k = np.full((2 * g.n, 2 * g.n), surface.ROCK, np.uint8)
    k[np.kron(wet, np.ones((2, 2), bool))] = surface.BED
    near = np.kron(dry & (ndimage.distance_transform_edt(~wet) < 10), np.ones((2, 2), bool))
    far = np.kron(ndimage.distance_transform_edt(~wet) > 20, np.ones((2, 2), bool))
    midst = np.kron(ndimage.distance_transform_edt(wet) > 4, np.ones((2, 2), bool))
    monkeypatch.setattr(folk, "where", lambda w: SimpleNamespace(town=1.0))
    assert (embank.dressed(w, k) == k).all()  # a shore of the sea
    w.data["held"] = True
    new = embank.dressed(w, k)
    assert near.any() and (new[near] == surface.PAVING).all() and (new[far] == surface.ROCK).all() and (new[midst] == surface.BED).all()
    monkeypatch.setattr(folk, "where", lambda w: SimpleNamespace(town=.2))
    assert (embank.dressed(w, k) == k).all()


def test_the_walk_behind_a_quay_does_not_follow_the_ground_down_to_the_walls_foot():
    q = np.array([[0.0, 0], [6, 0], [12, 0]])

    class Dug:  # level at 2 m, but dug away beside the wall down to its foot, as `again` leaves it
        @staticmethod
        def height(x, z):
            return np.interp(np.abs(z), [1.3, 2.4], [-3.0, 2.0])
    rows, s = embank._deck(Dug, q, np.full(3, 2.1))
    assert rows[1:, :, 1].min() > 1.98 and rows[1:, :, 1].max() < 2.14
    assert (np.diff(rows[1:, :, 1], axis=0) > -1e-6).all()  # and it comes up to the coping evenly


def test_the_walks_of_two_pieces_of_one_wall_share_the_joint_at_a_bend():
    a, b = np.array([[0.0, 0], [6, 0]]), np.array([[6.0, 0], [11, -3]])

    class Flat:
        @staticmethod
        def height(x, z):
            return 2.0 + .03 * np.asarray(x) + .02 * np.asarray(z)
    one, two = embank._deck(Flat, a, np.full(2, 2.2), None, b[1])[0], embank._deck(Flat, b, np.full(2, 2.2), a[0], None)[0]
    assert np.abs(one[:, -1] - two[:, 0]).max() < 1e-9
    assert np.abs(embank._deck(Flat, a, np.full(2, 2.2))[0][:, -1] - two[:, 0]).max() > .5  # (as each would have it for itself)
    assert embank._deck(Flat, np.array([[3.0, 3], [3, 3]]), np.full(2, 2.2)) is None  # two corners on one spot


def test_no_wall_stands_out_in_the_stream_where_two_flights_of_the_survey_meet():
    w = quay(2.0)
    x, z = w.grids[0].centres()
    met = np.where((z % 200 < 60) & (x < 14), -5.4, -3.3)  # as the survey drew its surface from bank to bank, and as one flight met the water
    w.data["survey"] = np.where(abs(x) < 29, met, w.data["survey"]).astype(np.float32)
    embank.lay(w)
    assert w.data["embanked"]
    for line, *_ in w.data["embanked"]:
        assert np.all(abs(abs(line[:, 0]) - 30) < 3)
    assert w.data["wet"][0][(abs(x) < 25)].all()  # and no land behind it


def test_no_wall_lifts_the_ground_over_a_path_that_is_cut_into_a_cliff():
    g = Grid(64, 128)
    x, z = g.centres()
    path = Feature(shapely.LineString([(1, -60), (1, 60)]), {"id": "p", "class": "footway", "subtype": "road"})
    at = np.column_stack([np.zeros(60), np.arange(-30., 30)])
    k = dict(p=at, up=np.tile([1., 0.], (60, 1)), top=np.full(60, 4.0), at=[0, 60])
    w = SimpleNamespace(data={"near": {"segment": [path]}})
    cliff, street = (2.5 * x).astype(np.float32), np.clip(4 * x, 0, 4).astype(np.float32) * (x > 1.2)
    assert embank._buries(w, g, k, cliff - .5).all()
    assert not embank._buries(w, g, k, street).any()  # a street lies level behind its wall, though the map draws the path on the brink
    w.data["near"] = {}
    assert not embank._buries(w, g, k, cliff).any()


def test_a_harbours_wall_goes_on_level_where_the_cliff_comes_down_to_its_walk():
    top = np.where(np.arange(60) < 20, 6.0, 2.0)
    k = dict(at=[0, 60, 90], top=np.concatenate([top, np.full(30, 7.0)]), under=np.arange(90) < 60)
    over = (np.arange(90) < 20) | (np.arange(90) > 70)
    gone = embank._kept_low(k, over)
    assert not gone[:60].any() and np.all(k["top"][:60] == 2) and gone[71:].all()


def test_a_walk_the_map_draws_over_the_brink_runs_on_the_quay():
    w = quay(2.0)
    along = lambda x, kind="footway": Feature(shapely.LineString([(x, -100), (x, 100)]), {"id": f"{x}", "subtype": "road", "class": kind})
    over, behind, down = along(28.6), along(-40), Feature(shapely.LineString([(24, 0), (38, 0)]), {"id": "down", "subtype": "road", "class": "footway"})
    embank.lay(w)
    w.data["near"]["segment"] = [over, behind, down]
    before = [behind.geom, down.geom]
    embank.inland(w)
    x = shapely.get_coordinates(over.geom)[:, 0]
    assert x.min() > 31 and x.max() < 36  # past the slabs along the brink, on level ground
    assert w.height(*shapely.get_coordinates(over.geom).T).min() > -.4
    assert [behind.geom, down.geom] == before  # one that lies well stays, and so does one that goes down to the water


def test_a_wall_beside_told_paving_is_of_its_stone_and_dressed():
    w = SimpleNamespace(data={"grounds": [{"geom": shapely.box(0, 0, 10, 10), "colour": "#83604f", "laid": "stone"}, {"geom": shapely.box(0, 20, 10, 30), "colour": "#448844", "laid": "grass"}]})
    assert embank.dressed_as(w, shapely.LineString([(0, 18), (10, 18)])) == {"stone": "#83604f", "dressed": True}
    assert embank.dressed_as(w, shapely.LineString([(0, 80), (10, 80)])) == {}


def test_close_by_the_ground_is_level_out_to_a_wall_that_runs_aslant():
    """The metre grid ends its level a little further in here and there: a walk sagged by a foot along its whole quay."""
    from photocopy import close
    w = quay(2.0)
    g, slant = w.grids[0], .05
    x, z = g.centres()
    x = x + slant * z
    w.ground[0] = np.interp(abs(x), [29, 31], [-6, 0]).astype(np.float32)
    wet = abs(x) < 29
    w.data |= {"survey": w.ground[0].copy(), "wet": {0: wet}, "water_wet": [wet]}
    embank.lay(w)
    fine = Grid(64, 512)
    w.data["close"] = dict(grid=fine, more=np.zeros((512, 512), np.float32), spots=[])
    embank.sharp(w)
    seen = lambda x, z: w.height(x, z) + close.more(w, x, z)
    lines = [shapely.LineString(line) for line, *_ in w.data["embanked"]]
    z = np.linspace(-45, 45, 400)
    for off in np.arange(.4, 4, .1):
        x = 30 + off - slant * z
        inland = np.min([shapely.distance(q, shapely.points(x, z)) for q in lines], axis=0)
        on = np.array([any(q.dwithin(p, 6) for q in lines) for p in shapely.points(x, z)]) & (inland > .45) & (x + slant * z > 30.9)
        assert not on.any() or np.abs(seen(x, z)[on]).max() < .12


def harbour(shore, native: float = 30.0):
    """A coast at z = 0 with the sea south of `shore` (points), as a survey from space has it: a slope 60 m broad. Houses 25 m back, and one pier."""
    g = Grid(256, 512)
    x, z = g.centres()
    sea = shapely.Polygon([*shore, (400, 400), (-400, 400)])
    wet = shapely.contains_xy(sea, x, z)
    off = (ndimage.distance_transform_edt(~wet) - ndimage.distance_transform_edt(wet)) * g.cell
    ground = np.interp(off, [-30, 30], [-6, -1]).astype(np.float32)
    houses = [Feature(shapely.box(a, b, a + 14, b + 14), {"id": f"{a}{b}", "class": "warehouse"}) for a in range(-230, 230, 20) for b in (-90, -60)]
    pier = Feature(shapely.LineString([(40, -20), (40, 60)]), {"class": "pier"})
    w = SimpleNamespace(place={"cc": "ZA"}, frame=SimpleNamespace(lat=-33.9, lon=18.4), when=datetime(2026, 6, 1, 12, tzinfo=timezone.utc), origin_elevation=5.0, grids=[g], ground=[ground.copy()], notes=[],
                        data={"near": {"segment": [], "building": houses, "infrastructure": [pier], "water": []}, "scans": [None], "native": [np.full((g.n, g.n), native)],
                              "survey": ground.copy(), "shore": sea, "water_sea": [wet], "wet": {0: wet}, "water_wet": [wet], "water_level": [np.full((g.n, g.n), -5., np.float32)]})
    w.note = lambda *a: w.notes.append(a)
    w.height = lambda x, z: g.sample(w.ground[0], np.atleast_1d(np.asarray(x, float)), np.atleast_1d(np.asarray(z, float)))
    return w


def test_a_harbour_ends_in_an_upright_quay_where_the_survey_from_space_has_a_ramp():
    w = harbour([(-400, -20), (-60, -20), (-60, 20), (20, 20), (20, -20), (400, -20)])
    embank.lay(w)
    walls = w.data["embanked"]
    assert sum(np.hypot(*np.diff(line, axis=0).T).sum() for line, *_ in walls) > 350
    assert all(under and np.all(top > -5 + 1.9) for _, top, _, under, _ in walls)
    x = np.linspace(80, 220, 30)
    assert w.height(x, np.full(30, -23.)).min() > -3.2 and w.height(x, np.full(30, -16.)).max() < -5.5
    assert w.height(x, np.full(30, 20.)).max() < -8.5  # no shallows before it


def test_a_coast_that_nobody_built_keeps_its_slope():
    x = np.arange(-400, 401, 8.)
    w = harbour([(a, -20 + 9 * np.sin(a / 13) + 5 * np.sin(a / 5)) for a in x])
    before = w.ground[0].copy()
    embank.lay(w)
    assert not w.data["embanked"] and np.allclose(before, w.ground[0])


def test_a_village_on_a_lake_has_a_wall_where_a_street_runs_along_the_water_and_a_shore_elsewhere():
    x = np.arange(-400, 401, 8.)
    shore = [(a, -20 + 9 * np.sin(a / 13) + 5 * np.sin(a / 5)) for a in x]
    w = harbour(shore)
    lake = w.data["shore"]
    street = shapely.LineString([(a, z - 5) for a, z in shore if 40 < a < 200])
    near = w.data["near"]
    near["water"], near["segment"] = [Feature(lake, {"subtype": "lake"})], [Feature(street, {"subtype": "road", "class": "residential"})]
    at = quays.harbour(w, w.grids[0], sea=False)
    x_ = w.grids[0].centres()[0]
    assert at[(x_ > 60) & (x_ < 180)].any() and not at[x_ < 20].any()
    near["segment"][0].props["class"] = "path"
    assert not quays.harbour(w, w.grids[0], sea=False).any()


def test_no_bank_of_rock_between_a_house_and_its_pavement_in_a_hill_town(monkeypatch):
    from photocopy import folk
    g = Grid(64, 128)
    x, z = g.centres()
    ground = np.interp(x, [6, 10], [0, 3.4]).astype(np.float32)  # a street, a bank three metres high, and the houses on it
    houses = [Feature(shapely.box(10, b, 22, b + 8), {"id": f"h{b}", "class": "house"}) for b in range(-40, 40, 9)]
    street = Feature(shapely.LineString([(0, -60), (0, 60)]), {"class": "residential", "subtype": "road", "width": 7})
    def of(town):
        monkeypatch.setattr(folk, "where", lambda w: SimpleNamespace(town=town))
        w = SimpleNamespace(grids=[g], ground=[ground.copy()], note=lambda *a: None, data={"near": {"segment": [street], "building": houses}, "survey": ground.copy()})
        embank.fronts(w)
        return w
    w = of(.9)
    front = (x > 5) & (x < 9.5) & (abs(z) < 30)
    assert w.ground[0][front].max() < .4 and w.data["survey"][front].max() < .4
    assert w.ground[0][(x > 13) & (abs(z) < 30)].min() > 3 and (w.ground[0][abs(z) > 52] == ground[abs(z) > 52]).all()
    assert (of(.4).ground[0] == ground).all()  # a village on a crag keeps its rock


def test_the_pavement_runs_on_over_a_ramp_to_a_garage_and_a_sunken_street_stays(monkeypatch):
    from photocopy import folk
    g = Grid(64, 128)
    x, z = g.centres()
    ground = np.full(x.shape, 8., np.float32)
    ramp, sunken = (abs(x + 30) < 3) & (abs(z) < 12), (abs(x - 30) < 3.5) & (abs(z) < 50)
    ground[ramp], ground[sunken] = 5, 6
    ways = [Feature(shapely.LineString([(a, -60), (a, 60)]), {"class": c, "subtype": "road", "width": 7}) for a, c in ((-22, "residential"), (30, "residential"), (22, "footway"))]
    def of(town):
        monkeypatch.setattr(folk, "where", lambda w: SimpleNamespace(town=town))
        w = SimpleNamespace(grids=[g], ground=[ground.copy()], note=lambda *a: None, data={"near": {"segment": ways, "building": [None]}, "survey": ground.copy()})
        embank.pits(w)
        return w
    w = of(.9)
    assert np.allclose(w.ground[0][ramp], 8) and np.allclose(w.data["survey"][ramp], 8)
    assert np.allclose(w.ground[0][sunken], 6)
    assert (of(.4).ground[0] == ground).all()


def test_the_flagstones_behind_a_wall_reach_the_ground_though_it_stands_a_finger_higher():
    w = SimpleNamespace(height=lambda x, z: np.where(np.asarray(z) > -1.6, 3.0, 5.03) + 0 * np.asarray(x))
    line, top = np.array([[0., 0.], [10., 0.], [20., 0.]]), np.full(3, 5.)
    for q in (line, line[::-1]):
        broad, rear = embank._rear(w, q, top, .9)
        if rear is not None and rear.max() > 5.02:
            assert broad == embank.HIGH and np.allclose(rear, 5.05)
            break
    else:
        raise AssertionError("the walk ends short of the ground")
    assert embank._rear(w, line, top - 3, .9) == (.9, None) and embank._rear(w, line, top, 2.8) == (2.8, None)


def test_a_wall_that_bends_a_little_is_lit_as_one():
    ln = np.array([[0., 0], [10, 0], [20, 1.5], [20, 12]])
    n = embank._facing(ln, before=np.array([-10., -1.0]))
    assert np.isnan(n[2, 0])  # a corner has two sides
    assert np.allclose(np.hypot(n[:2, 0], n[:2, 2]), 1) and abs(n[0, 0]) > .03 and abs(n[1, 0]) > .05
    assert (n[:2, 2] > .9).all()


def test_a_scrap_too_short_for_a_wall_is_no_wall_at_all():
    n = 60
    good = np.zeros(n, bool)
    good[5:15] = True  # ten points of a piece of twenty eight: no wall is built there
    k = dict(at=[0, n], good=good)
    assert embank._pieces(k, np.zeros(n, bool)) == []
    good[3:28] = True
    assert embank._pieces(k, np.zeros(n, bool)) == [(0, 29)]


@pytest.mark.parametrize("among_houses", [True, False])
def test_a_path_over_a_wild_shores_flats_is_not_walled_and_paved(among_houses, monkeypatch):
    w = quay(2.0)
    g = w.grids[0]
    w.data["near"]["segment"] = [Feature(shapely.LineString([(26, -60), (26, 60)]), {"id": "p", "class": "footway", "subtype": "road"})]
    x, z = g.centres()
    town = np.ones((g.n, g.n), bool) if among_houses else (x < -100) & (z < -100)
    monkeypatch.setattr(embank, "_town", lambda w, g: (town, np.zeros((g.n, g.n), bool)))
    embank.lay(w)
    made = (w.data.get("made_ground") or {}).get(0)
    way = (abs(x - 26) < 1) & (abs(z) < 50)
    assert (made is not None and made[way].mean() > .9) == among_houses


def test_a_promenade_under_the_maps_too_wide_river_lies_as_high_as_its_bank():
    """The map had Tower Bridge's riverside walk in the water: it was laid a step over the Thames, two metres down in a ditch before its own pavement."""
    w = quay(2.0)
    x, z = w.grids[0].centres()
    w.data["near"]["segment"] = [Feature(shapely.LineString([(33, -200), (33, 200)]), {"id": "walk", "class": "footway", "subtype": "road"}),
                                 Feature(shapely.LineString([(-27, -200), (-27, 200)]), {"id": "berge", "class": "footway", "subtype": "road"})]
    w.data["wet"][0] |= (x > 0) & (x < 36)  # five metres too wide on this side
    w.data["water_wet"] = [w.data["wet"][0].copy()]
    w.ground[0] = np.where(w.data["wet"][0], -6, w.ground[0]).astype(np.float32)  # as water.fill leaves it
    embank.lay(w)
    s = np.linspace(-150, 150, 60)
    assert w.height(np.full(60, 33.), s) == pytest.approx(np.zeros(60), abs=.25)
    assert w.height(np.full(60, -29.), s) == pytest.approx(np.full(60, -3.65), abs=.3)  # and one that does lie at the water's side stays there


@pytest.mark.parametrize("cover,want", [(50, True), (30, False)])
def test_paving_that_nobody_could_stand_on_is_a_wall_and_a_green_bank_stays(cover, want):
    w = quay(2.0)
    x, z = w.grids[0].centres()
    w.data["survey"] = np.interp(x, [58, 63], [0, 2.6]).astype(np.float32) + np.where(abs(x) < 30, -6, 0)  # smeared over five metres
    w.ground[0] = w.data["survey"].copy()
    w.data["near"]["building"] = [f for f in w.data["near"]["building"] if not 60 < f.geom.centroid.x < 76]
    w.data["near"]["segment"] = [Feature(shapely.LineString([(69, -200), (69, 200)]), {"id": "street", "class": "residential", "subtype": "road"})]
    w.data["covers"] = [np.full(x.shape, cover, np.uint8)]
    embank.lay(w)
    got = [q for q in w.data["embanked"] if 55 < np.mean(q[0][:, 0]) < 66 and q[1].mean() > 2]
    assert (len(got) > 5) == want


def test_a_wall_whose_brink_was_cut_away_is_let_down_or_left_out():
    q, feet = np.array([[0.0, 0.0], [10.0, 0.0], [20.0, 0.0]]), np.zeros(3)
    at = lambda y: SimpleNamespace(height=lambda x, z, *a: np.full(len(np.atleast_1d(x)), y))
    assert (embank._grounded(at(-.2), q, feet) == feet).all()
    assert np.allclose(embank._grounded(at(-2.0), q, feet), -1.4)  # its foot, nine tenths deep, is in the ground again
    assert embank._grounded(at(-8.0), q, feet) is None
    tops = np.full(3, 5.0)
    street = SimpleNamespace(height=lambda x, z, *a: np.where(np.atleast_1d(z) < -2, 4.8, -4.0))  # the river's bed was dug, and the street still lies behind it
    assert np.allclose(embank._grounded(street, q, feet, tops), -3.4)
    assert embank._grounded(at(-4.0), q, feet, tops) is None  # nothing is left there to hold up
    assert embank._grounded(SimpleNamespace(height=lambda x, z, *a: np.where(np.atleast_1d(z) < -2, 4.8, -40.0)), q, feet, tops) is None  # nor does a wall go down a gorge


def test_a_broad_river_has_walls_only_where_a_town_stands_at_its_edge():
    """Luang Prabang: a coarse survey, houses well back from the Mekong, and eight metres of concrete along both its banks."""
    from types import SimpleNamespace as N
    from photocopy.raster import Grid
    g = Grid(256, 256, 0, 0)
    wet = np.zeros((256, 256), bool)
    wet[:, 96:160] = True  # 128 m across, north to south
    roofs = np.zeros_like(wet)
    for i in range(0, 256, 8):  # a dense town at the east bank's very edge; on the west one houses from 40 m back
        for j in range(161, 250, 8):
            roofs[i:i + 6, j:j + 6] = True
        for j in range(4, 74, 8):
            roofs[i:i + 5, j:j + 5] = True
    w = N(grids=[g], data=dict(near={}, wet={0: wet}))
    f = embank._fronted(w, g, roofs)
    assert f[100:150, 161].all() and not f[100:150, 94].any()
    narrow = np.zeros_like(wet)
    narrow[:, 120:130] = True
    assert embank._fronted(w, g, roofs, wet=narrow).all()  # a canal keeps its walls


@pytest.mark.parametrize("street,moved", [(57, True), (71, False)])
def test_a_wall_stands_past_the_pavement_of_the_street_it_holds_up(street, moved):
    w = quay(2.0)
    x, z = w.grids[0].centres()
    w.data["survey"] = np.interp(x, [62, 64], [2.6, 0]).astype(np.float32) + np.where(abs(x) < 30, -8.6, 0) - np.where(x < 0, 2.6, 0)
    w.ground[0] = w.data["survey"].copy()
    w.data["near"]["building"] = [f for f in w.data["near"]["building"] if not 60 < f.geom.centroid.x < 76]
    w.data["near"]["segment"] = [Feature(shapely.LineString([(street, -200), (street, 200)]), {"id": "street", "class": "residential", "subtype": "road"}),
                                 Feature(shapely.LineString([(64, -200), (64, 200)]), {"id": "walk", "class": "footway", "subclass": "sidewalk", "subtype": "road"})]
    embank.lay(w)
    got = [q[0][:, 0].mean() for q in w.data["embanked"] if 59 < q[0][:, 0].mean() < 69 and abs(q[0][:, 1]).max() < 150]
    assert got and (np.mean(got) > 64.3) == moved  # one at the foot of the wall belongs to the street below


def test_a_bank_in_wide_cells_meets_the_water_along_a_line_and_not_in_teeth():
    n = 80
    i, j = np.mgrid[:n, :n].astype(float)
    off = (i - n / 2) * np.cos(.35) - (j - n / 2) * np.sin(.35)  # cells from the shore: a river along a slanting line
    wet = off < 0
    rng = np.random.default_rng(3)
    G = np.where(wet, -4.0, 4.0 + rng.uniform(-1.5, 1.5, wet.shape)).astype(np.float32)
    level = np.zeros_like(G)

    def shore(G):  # how far the line where the ground crosses the water's level strays from a straight one
        got = []
        for k in range(20, 60):
            c = G[:, k]
            a = np.flatnonzero((c[:-1] < 0) & (c[1:] >= 0))[0]
            got.append(a - c[a] / (c[a + 1] - c[a]))
        k = np.arange(20, 60)
        return np.abs(np.array(got) - np.polyval(np.polyfit(k, got, 1), k)).max()

    a, b = np.meshgrid(np.arange(n * 4) / 4 - 3 / 8, np.arange(n * 4) / 4 - 3 / 8, indexing="ij")
    part = (((a - n / 2) * np.cos(.35) - (b - n / 2) * np.sin(.35)) < 0).reshape(n, 4, n, 4).mean((1, 3))
    now = embank._shored(G, level, wet, part)
    assert shore(G) > .4 and shore(embank._shored(G, level, wet)) < .3 and shore(now) < .1
    far = np.abs(off) > 4
    assert np.array_equal(now[far], G[far])  # beyond it all stays as it was


def test_a_quay_newer_than_the_survey_does_not_fall_back_into_its_builders_pit():
    """London's Tyburn Quay was told level in a place file, and lay in strips eight metres deep: the walls were found in a survey that had only the pit."""
    w, new = quay(2.0), shapely.box(16, -60, 41, 60)
    on, pit = (shapely.contains_xy(q, *w.grids[0].centres()) for q in (new, shapely.box(31, -50, 40, 50)))
    w.data["survey"] = np.where(pit, -9, w.data["survey"]).astype(np.float32)
    w.data["wet"][0] &= ~on
    w.ground[0][on], w.data["told_level"] = 0, [new]  # as things.lands leaves it
    embank.lay(w)
    assert w.ground[0][shapely.contains_xy(new.buffer(-3), *w.grids[0].centres())].min() > -.5


def test_the_fine_edge_of_a_wall_goes_where_the_ground_was_laid_anew():
    """Lombard Street: a kerb climbed five feet over an edge reckoned from ground that was no longer there."""
    g, f = Grid(64, 64), Grid(16, 64)
    was, now = np.zeros((g.n, g.n), np.float32), np.zeros((g.n, g.n), np.float32)
    x, z = g.centres()
    now[x < -2] = 1
    q = {"grid": f, "edge": np.full((f.n, f.n), .8, np.float32), "quiet": np.ones((f.n, f.n), bool)}
    embank.eased(SimpleNamespace(grids=[g], ground=[now], data={"close": q}), was)
    fx, _ = f.centres()
    assert not q["edge"][fx < -3].any() and not q["quiet"][fx < -3].any()
    assert (q["edge"][fx > 0] == np.float32(.8)).all() and q["quiet"][fx > 0].all()
    embank.eased(SimpleNamespace(grids=[g], ground=[now], data={}), was)


def test_a_builders_dam_in_the_survey_is_no_wall_out_in_the_stream():
    """By Westminster the map's bank is newer than the survey, which still had a wall swinging out into the Thames: a slab of masonry stood in the water."""
    w = quay(2.0)
    z = np.arange(-20, 20, .5)
    x = np.interp(z, [-5, 5], [29, 21])  # along the bank, and from its corner out into the river
    k = {"p": np.stack([x, z], 1), "up": np.tile([1.0, 0.0], (len(z), 1)), "at": [0, len(z)]}
    out = embank._adrift(w.grids[0], k, w.data["wet"][0])
    assert not out[z < -4].any() and out[z > 4].all()


def test_a_landing_that_lay_awash_is_no_broken_ring_in_the_river():
    """The ground inside a small mapped landing had been dug out under water, and its rim stood in the Thames round a hole with no water in it."""
    w = quay(2.0)
    g = w.grids[0]
    x, z = g.centres()
    rim, hole = (abs(x) < 6) & (abs(z) < 6), (abs(x) < 4) & (abs(z) < 4)
    ground = np.where(rim & ~hole, -4.6, np.where(hole, -8, w.ground[0])).astype(np.float32)
    wet = w.data["wet"][0] & ~rim
    w.data["wet"][0], w.data["water_wet"][0], w.ground = wet, wet, [ground.copy()]
    level = np.full_like(ground, -5.)
    embank._unwalled(w, g, {"p": np.zeros((0, 2))}, [], ground, wet, level, np.zeros_like(wet))
    assert w.data["wet"][0][rim].all() and w.data["water_wet"][0][rim].all() and w.ground[0][rim].max() < -5.5
    island = np.where(rim, -3, ground).astype(np.float32)  # one that stands clear of the water stays
    w.data["wet"][0], w.data["water_wet"][0], w.ground = wet, wet, [island.copy()]
    embank._unwalled(w, g, {"p": np.zeros((0, 2))}, [], island, wet, level, np.zeros_like(wet))
    assert not w.data["wet"][0][rim].any() and np.allclose(w.ground[0][rim], -3)


def test_two_streets_side_by_side_at_two_heights_have_a_wall_between_them_and_a_street_that_goes_down_has_none_across_it():
    """The Quai Jacques Chirac runs three metres under the street beside it. By the map's round breadths the two overlap, and the tar hung down the bank between them like a cloth."""
    w = quay(2.0)
    w.data["wet"], w.data["water_wet"], w.data["water_level"] = {}, [None], [None]
    street = lambda *c: Feature(shapely.LineString(c), {"id": str(c), "class": "primary", "subtype": "road", "road_surface": [{"value": "asphalt"}], "width_rules": [{"value": 14.0}]})
    w.data["near"]["segment"] = [street((24.5, -220), (24.5, 220)), street((35.5, -220), (35.5, 220)), street((-60, 0), (0, 0))]
    assert embank._driven(w, w.grids[0])[300, 285:288].all()  # the wall lies in what the map takes for a carriageway
    embank.lay(w)
    got = shapely.union_all([shapely.LineString(q[0]) for q in w.data["embanked"]])
    assert got.intersection(shapely.box(27, -180, 33, 180)).length > 320
    assert got.intersection(shapely.box(-33, -4, -27, 4)).length < 1


def test_a_wall_before_a_house_turns_the_corner_and_runs_back_to_it():
    g = Grid(64, 256)
    x, z = g.centres()
    terrace = (abs(x) < 10.6) & (z < 0) & (z > -3)  # a house stands behind it, and beside it the ground is as low as before it
    w = SimpleNamespace(grids=[g], ground=[np.where(terrace, 4., 0.).astype(np.float32)], data={"near": {"building": [Feature(shapely.box(-20, -30, 20, -2), {})]}})
    w.height = lambda x, z: g.sample(w.ground[0], np.asarray(x, float), np.asarray(z, float))
    along = np.arange(-10, 10.1, 1.0)
    line = np.column_stack([along, np.zeros_like(along)])
    v, _ = embank._signed([line], g, 2)
    assert v[(abs(x) < 9) & (z < 0) & (z > -1.5)].min() > 0  # (that is the side where such a line has its high ground)
    flat = lambda v: np.full(len(line), float(v))
    w.data["embanked"] = [(line, flat(4), flat(0), False, False)]
    assert embank.returned(w) == 2
    wall, *corners = w.data["embanked"]
    assert 20.4 < np.ptp(wall[0][:, 0]) < 23 and len(wall[0]) == len(wall[1]) == len(wall[2])
    for q, top, foot, *_ in corners:
        assert np.ptp(q[:, 0]) < .01 and 10.3 < abs(q[0, 0]) < 11.5 and q[:, 1].max() == 0 and -2.4 < q[:, 1].min() < -2
        assert (top == 4).all() and (foot < .5).all()
        v, near = embank._signed([q], g, 1.5)
        assert v[near & terrace & (z < -.6) & (z > -1.6)].min() > -.3  # and so do they
    w.data["embanked"] = [(line, flat(4), flat(0), True, False)]
    assert embank.returned(w) == 0  # a river's wall goes on elsewhere


def test_no_strip_of_bare_rock_lies_between_a_sea_wall_and_its_square():
    g = Grid(32, 64)
    x, z = np.meshgrid(np.arange(128) / 2 - 31.75, np.arange(128) / 2 - 31.75)
    k = np.where(z < -3, surface.PAVING, surface.ROCK).astype(np.uint8)  # it was steep there; and before the wall lie the stones of the shore
    k[:, 90:][k[:, 90:] == surface.PAVING] = surface.ROCK  # farther on there is a crag behind it
    along = np.arange(-31, 31.1, 2.)
    w = SimpleNamespace(grids=[g], data={"fine": Grid(32, 128), "embanked": [(np.column_stack([along, along * 0]), along * 0, along * 0 - 5, True, False)]})
    out = embank.behind(w, k)
    assert (out[(z < 0) & (x < 11)] == surface.PAVING).all() and (out[z > .5] == surface.ROCK).all() and (out[:, 96:] == surface.ROCK).all()
    x, z = g.centres()
    steep = np.where((z < -4.5) & (x < 10), .02, 2.0)  # (the ground is dug down to the wall's foot)
    calm = embank.no_crag(w, g, steep)
    assert calm[(abs(z) < 4) & (abs(x) < 9) & (z < 2)].all() and not calm[(z < -5) | (z > 3)].any() and not calm[(z < -2.5) & (x > 13)].any()


def test_a_steep_side_between_the_streets_of_a_city_is_masonry(monkeypatch):
    from photocopy import embank, folk, surface
    w = quay(2.0)
    g = w.grids[0]
    w.data["held"] = True
    away = ndimage.distance_transform_edt(~w.data["wet"][0]) > 24
    k = np.full((2 * g.n, 2 * g.n), surface.ROCK, np.uint8)
    cover = np.full((g.n, g.n), 50, np.uint8)
    cover[:g.n // 2] = 10  # a wood
    w.data["covers"] = [cover]
    monkeypatch.setattr(folk, "where", lambda w: SimpleNamespace(town=1.0))
    new = embank.dressed(w, k)[::2, ::2]
    assert (new[away & (cover == 50)] == surface.PAVING).all() and (new[away & (cover == 10)] == surface.ROCK).all()
    crag = np.zeros((g.n, g.n), bool)  # a city on a crag keeps it: Edinburgh
    i, j = np.argwhere(away & (cover == 50))[-1]
    crag[i, j] = True
    w.data["cliff"] = {0: crag}
    assert embank.dressed(w, k)[2 * i, 2 * j] == surface.ROCK
    monkeypatch.setattr(folk, "where", lambda w: SimpleNamespace(town=.2))
    assert (embank.dressed(w, k)[::2, ::2][away] == surface.ROCK).all()


def test_before_a_quay_that_somebody_told_of_the_old_bank_is_gone(monkeypatch):
    from photocopy import folk
    monkeypatch.setattr(folk, "where", lambda w: SimpleNamespace(town=1.0))
    w = quay(12.0)  # (a natural slope from twenty-four to thirty-six metres)
    g = w.grids[0]
    x, z = (np.broadcast_to(a, (g.n, g.n)) for a in g.centres())
    tilt = lambda z: 30 + .3 * z
    quay_ = shapely.Polygon([(tilt(-12), -12), (tilt(12), 12), (70, 12), (70, -12)])
    w.data.update(held=True, cut=[quay_], told_level=[quay_])
    was = w.ground[0].copy()
    w.ground[0][on := shapely.contains_xy(quay_, x, z)] = 0
    w.data["near"]["building"] = []
    embank.trued(w)
    G, off = w.ground[0], (x - tilt(z)) / np.hypot(1, .3)
    row = abs(z) < 6
    assert (was[row & (off < -.8) & (off > -8)] > -5).any() and G[row & (off < -.8) & (off > -8)].max() < -5
    assert (G[on] == 0).all() and (G[abs(z) > 30] == was[abs(z) > 30]).all()


def test_a_floor_laid_beside_a_wall_later_lies_there_once():
    """The finer ground by a wall counted from where the ground lay before, and stood behind the railing as high again."""
    w = quay(2.0)
    f = Grid(64, 512)
    w.data["close"] = {"grid": f}
    embank.lay(w)
    embank.sharp(w)
    q, g = w.data["close"], w.grids[0]
    x, z = (np.broadcast_to(a, (f.n, f.n)) for a in f.centres())
    total = lambda: g.sample(w.ground[0], x, z) + q["edge"]
    was, at = total(), (abs(z) < 40) & (x > 30.6) & (x < 34)
    assert np.abs(was[at]).max() < .3
    X = g.centres()[0]
    w.ground[0][:, (X[0] > 28) & (X[0] < 40)] = 0  # a floor, up to the wall and into it
    assert total()[at].max() > 1.5
    embank.trued(w)
    assert np.abs(total()[at]).max() < .3


def test_a_gangway_that_the_map_lays_along_a_told_quay_is_no_bridge():
    b = lambda line, road=None: SimpleNamespace(c=np.asarray(line, float), road=road, length=shapely.LineString(line).length)
    along, off, road = b([(0, -1), (10, 1)]), b([(5, 0), (5, -14)]), b([(0, 5), (20, 5)], (-3, 3))
    w = SimpleNamespace(data={"told_level": [shapely.box(-5, 0, 40, 12)], "bridges": [along, off, road]})
    embank.aground(w)
    assert w.data["bridges"] == [off, road]


def test_water_let_in_before_a_quay_is_the_seas_beside_the_sea_and_a_ponds_beside_a_pond():
    """The strip between Dumbo's quay and the map's East River was called a pond's, and nothing lay over its bed."""
    x, _ = np.meshgrid(np.arange(60), np.arange(40))
    sea, pond = x < 20, x > 44
    more = (x == 20) | (x == 21) | (x == 44)
    w = SimpleNamespace(data={"water_sea": [sea.copy()], "water_wet": [pond.copy()]})
    water.flooded(w, more)
    assert np.array_equal(w.data["water_sea"][0], x < 22) and np.array_equal(w.data["water_wet"][0], x > 43)
    w = SimpleNamespace(data={"water_sea": [None], "water_wet": [pond.copy()]})
    water.flooded(w, more)
    assert np.array_equal(w.data["water_wet"][0], pond | more)
    # and what only counts as wet is somebody's before it is packed
    w = SimpleNamespace(data={"wet": {0: sea | pond | more}, "water_sea": [sea.copy()], "water_wet": [pond.copy()]})
    water.owned(w)
    assert np.array_equal(w.data["water_sea"][0], x < 22) and np.array_equal(w.data["water_wet"][0], x > 43)


def test_the_ground_does_not_come_up_through_the_flagstones_behind_a_wall():
    """A street climbs beside Hallstatt's lake: one flat slab from bend to bend had gray plates of ground standing in it."""
    g = Grid(32, 64)
    x, z = g.centres()
    G = (.1 * z + .25 * np.sin(z / 3) + .3 * np.clip(x - 2.5, 0, 9) + .12 * np.cos(x * 2)).astype(np.float32)  # it climbs, unevenly, with the hillside behind it
    w = SimpleNamespace(height=lambda a, b: g.sample(G, np.asarray(a), np.asarray(b)))
    line = np.array([[0., 14.], [0., 0.], [0., -14.]])[::-1]
    for broad in (2.8, 1.4):
        P, _ = embank._deck(w, line, g.sample(G, line[:, 0], line[:, 1]) + .1, broad=broad)
        assert P[..., 0].max() > .9 * broad  # (the land lies to its right)
        for a in np.linspace(0, 1, 5):
            Q = P[1:-1] * (1 - a) + P[2:] * a  # (its last edge at the back dips in)
            for b in np.linspace(0, 1, 5):
                q = (Q[:, :-1] * (1 - b) + Q[:, 1:] * b).reshape(-1, 3)
                assert (w.height(q[:, 0], q[:, 2]) - q[:, 1]).max() < 0


def test_a_walls_flagstones_leave_the_street_behind_it_its_kerb():
    line = np.array([[0., 0.], [10., 0.], [20., 0.]])
    room = lambda tar: max(embank._room(SimpleNamespace(data={"tar": tar}), q) for q in (line, line[::-1]))
    one = lambda tar: min(embank._room(SimpleNamespace(data={"tar": tar}), q) for q in (line, line[::-1]))
    assert embank._room(SimpleNamespace(data={}), line) == room(shapely.box(-9, -20, 30, -9)) == np.inf
    street = shapely.box(-9, -9, 30, -2.4)
    assert 1.7 <= one(street) < 2.4 and room(street) == np.inf  # it lies behind the one, and before the other


def test_a_mill_stream_between_houses_is_filled_from_wall_to_wall():
    """Colmar's Lauch is mapped as a stream, and of its seven metres the survey knew three."""
    g = Grid(64, 128)
    X, _ = g.centres()
    stream = lambda broad: SimpleNamespace(geom=shapely.box(-broad / 2, -60, broad / 2, 60), props={"subtype": "stream"})
    w = lambda broad: SimpleNamespace(data={"near": {"water": [stream(broad)]}})
    town, wild = np.abs(X) > 5, np.zeros(X.shape, bool)
    lane = embank._dug(w(8.), g, town)
    assert lane[30:-30][:, np.abs(X[0]) < 3.5].all() and not lane[np.abs(X) > 5].any()
    assert embank._dug(w(8.), g, wild) is None and embank._dug(w(40.), g, town) is None  # not in a meadow, and no river with shores


def test_the_ground_under_a_kerb_close_behind_a_wall_is_not_dug_away_again():
    g = Grid(32, 64)
    x, z = g.centres()
    p = np.column_stack([np.zeros(61), np.arange(30., -31., -1)])
    def after(tar):
        w = SimpleNamespace(grids=[g], ground=[np.where(x < 0, 2.0, .6)], data={"near": {}, "embanked": [(p, np.full(61, 2.0), np.full(61, .6), False, False)], "tar": tar,
                            "ledges": {"lines": [p], "p": p, "up": np.tile([-1., 0.], (61, 1)), "good": np.ones(61, bool), "top": np.full(61, 2.0), "foot": np.full(61, .6)}})
        embank.again(w)
        return w.ground[0]
    behind = (x > -1.2) & (x < -.4) & (abs(z) < 25)
    dug = after(None)
    assert dug[behind].max() < .7
    assert after(shapely.box(-9, -32, -1.6, 32))[behind].min() > 1.9 and np.array_equal(after(shapely.box(-20, -32, -9, 32)), dug)


def test_the_ground_beside_a_street_is_filled_up_to_the_wall_again():
    g = Grid(32, 64)
    x, z = g.centres()
    n = 61
    k = {"p": np.c_[np.zeros(n), np.linspace(-30, 30, n)], "up": np.tile([1., 0.], (n, 1)), "lines": [np.array([[0., -30.], [0., 30.]])],
         "top": np.full(n, 2.), "foot": np.full(n, -8.), "good": np.ones(n, bool)}
    ground = np.where(np.broadcast_to(x, (64, 64)) > 1.6, 1.9, -8.).astype(np.float32)
    w = SimpleNamespace(data={"tar": shapely.box(2.4, -30, 12, 0)})  # a street along half of it
    made = embank._shored_up(w, g, k, ground, k["good"])
    at = lambda x_, z_: float(g.sample(made, np.array([x_]), np.array([z_]))[0])
    assert at(1.5, -15) == pytest.approx(1.9, abs=.02) and at(-.5, -15) == pytest.approx(-8)  # level under its kerb, and nothing stands out before the wall
    assert at(1.5, 15) == pytest.approx(-8)  # where no street runs it stays as it was
    assert (embank._shored_up(w, g, k, ground, ~k["good"]) == ground).all()


def test_a_wall_that_steps_back_a_pace_and_goes_on_loses_that_corner():
    q = np.array([[325.13, -426.6], [324.66, -425.56], [325.5, -427.44], [326.3, -430.67]])
    line, top = embank._unspurred(q, np.array([2.5, 2.6, 2.7, 2.8]))
    assert np.array_equal(line, q[[0, 2, 3]]) and np.array_equal(top, [2.5, 2.7, 2.8])
    square = np.array([[0., 0.], [8., 0.], [8., 1.], [16., 1.]])
    assert embank._unspurred(square)[0].shape == (4, 2)


def test_two_walks_that_meet_are_as_broad_and_as_high_as_each_other_at_the_joint():
    """Behind Hallstatt's wall one piece was 1.8 m broad, the next 2.8, and the ground had lifted each for itself: a dark crack ran across the way."""
    g = Grid(32, 64)
    x, z = g.centres()
    G = (.08 * z + .1 * np.sin(z / 2) + .9 * np.clip(x - 1.9, 0, 9) * (z < 0)).astype(np.float32)  # on one side of the joint a bank comes near the wall
    w = SimpleNamespace(data={}, height=lambda a, b: g.sample(G, np.asarray(a), np.asarray(b)))
    top = lambda q: g.sample(G, q[:, 0], q[:, 1]) + .1
    one, two = np.array([[0., -14.], [0., -7.], [0., 0.]]), np.array([[0., 0.], [0., 7.], [2., 14.]])
    walls = [(q, top(q), top(q) - 4, False, False) for q in (one, two)]
    comes, goes = {(0., 0.): one[1]}, {(0., 0.): two[1]}
    (a, narrow, _), (b, wide, _) = embank._walks(w, walls, True, comes, goes)
    assert narrow < wide  # (each as broad as its own ground allows)
    assert np.abs(a[0][:, -1] - b[0][:, 0]).max() < 1e-6
    assert np.ptp(b[0][:, -2, 0]) > np.ptp(b[0][:, 0, 0]) + .3  # and farther on the second is as broad as it can be
    # its rear edge lies close to the paving that goes on there, also where the street climbs
    rear = b[0][1, 1:-1]
    assert (rear[:, 1] - w.height(rear[:, 0], rear[:, 2])).max() < .1


def test_a_wall_that_only_goes_there_and_back_is_none():
    spur = np.array([[3.0, 3], [4, 3], [3, 3]])
    assert embank._unspurred(spur, np.ones(3))[0].shape == (2, 2)
    from types import SimpleNamespace as NS
    none = NS(data={"embanked": [(spur, np.full(3, 2.0), np.zeros(3), True, None)], "near": {}, "village": False}, place={}, frame=NS(lat=41.9, lon=-87.6), origin_elevation=180.0)
    assert not list(embank.things(none))


def test_the_walk_behind_a_high_wall_does_not_go_down_into_the_pits_dug_beside_it():
    """Beside a wall 13 m high the ground was dug away two metres and more in places, and the flagstones went up and down by metres from slab to slab (Hallstatt)."""
    class Pits:
        @staticmethod
        def height(x, z):
            x, z = np.asarray(x, float), np.asarray(z, float)
            return np.where(np.abs(z) < 1.6 + .8 * (np.sin(x * 1.7) > .3), -12.0, .05 * x)
    q = np.array([[0.0, 0], [15, 0]])
    for broad in (2.0, 2.8):
        P, s = embank._deck(Pits, q, .05 * q[:, 0], broad=broad)
        assert np.abs(P[1:, :, 1] - .05 * P[1:, :, 0]).max() < .3
    # nor at the wall's end, where all the ground behind it is gone
    gone = SimpleNamespace(height=lambda x, z: np.where(np.asarray(x) > 11, -12.0, Pits.height(x, z)))
    P, s = embank._deck(gone, q, .05 * q[:, 0])
    assert np.abs(P[1:, :, 1] - .05 * P[1:, :, 0]).max() < .3
    empty = SimpleNamespace(height=lambda x, z: np.full(np.shape(x), -12.0))
    assert embank._deck(empty, q, np.zeros(2))[0][1:, :, 1].min() > -2.5  # and where nothing is behind the wall it is no slide


def test_no_wall_is_built_twice():
    wall = lambda *q, y=2.0, up=False: (np.array(q, float), np.full(len(q), y), np.zeros(len(q)), True, up)
    long = wall((0, 0), (10, 0), (20, 1))
    again, higher, back, on = wall((2, .3), (9, .3)), wall((2, .3), (9, .3), y=6.0), wall((9, .3), (2, .3)), wall((19, 1), (30, 1))
    left = embank._once([again, long, higher, back, on, (*long[:4], True, 2.8)])
    assert [q[0].tolist() for q in left] == [q[0].tolist() for q in (long, higher, back, on)] or len(left) == 4
    # and one that begins beside another's end is not led back to it
    runs = [wall((0, 0), (10, 0)), wall((8.5, .4), (20, .4))]
    embank._met(runs)
    assert all((np.diff(q[0], axis=0)[:, 0] > 0).all() for q in runs)


def test_a_walk_in_a_village_covers_the_ditch_behind_its_wall():
    """The ground is dug away up to 2.6 m behind a wall: a walk 2 m broad, where the street rises a hand's breadth, had holes under its rear edge (Hallstatt)."""
    q = np.array([[0.0, 0], [14, 0]])
    lies = lambda rise: SimpleNamespace(data={}, height=lambda x, z: np.where(np.abs(z) < 1.7, -9.0, rise * np.maximum(np.abs(z) - 1.7, 0)))
    broad = lambda rise: np.ptp(embank._walks(lies(rise), [(q, np.zeros(2), np.full(2, -9.0), False, False)], True, {}, {})[0][0][0][:, 0, 2]) + .2
    assert abs(broad(.1) - 2.8) < .01
    assert broad(.8) < 2.1  # but it climbs no bank


def test_two_ends_of_one_wall_along_a_river_are_joined():
    """Setenil: the survey lost the quay for four metres, and one looked through the gap at bare earth."""
    g = Grid(64, 128, 0, 0)
    x, z = np.broadcast_arrays(*g.centres())
    wet = z > 1
    line = lambda a, b, y=0.0: np.column_stack([np.linspace(a, b, 9), np.full(9, y)])
    whole = embank._rejoined([line(4, 30), line(-30, 0), line(4, 30, -20), line(-30, 0, -20)], wet, g)
    assert sorted(len(q) for q in whole) == [9, 9, 18]  # far from the water a gap between two walls is a gap
    long = next(q for q in whole if len(q) == 18)
    assert (np.diff(long[:, 0]) > 0).all() and long[0, 0] == -30 and long[-1, 0] == 30
    assert len(embank._rejoined([line(-30, 0), line(12, 30)], wet, g)) == 2                       # too far apart
    assert len(embank._rejoined([line(-30, 0), np.array([[3, -3.], [3, -12], [3, -30]])], wet, g)) == 2  # it turns away from the river


def test_a_heap_before_a_river_wall_is_under_water_too():
    n = 40
    k = dict(at=[0, n], p=np.column_stack([np.arange(n) * .5, np.zeros(n)]), under=np.ones(n, bool), foot=np.full(n, -6.6))
    k["under"][15:22], k["foot"][15:22] = False, -5.0
    k["under"][36:] = False
    embank._afloat(k, np.full(n, -5.5))
    assert k["under"][:36].all() and np.allclose(k["foot"][:36], -6.6) and not k["under"][36:].any()  # where the wall runs up the bank it stands dry
    k["under"][15:22], k["foot"][15:22] = False, -3.0
    embank._afloat(k, np.full(n, -5.5))
    assert not k["under"][15:22].any()                                                              # and on a landing well over the water


def test_a_pavement_does_not_lift_the_rivers_bed():
    from photocopy import paving
    was = np.array([[-6.8, -6.8, 0.0, 0.0]], np.float32)
    w = SimpleNamespace(ground=[np.array([[-3.8, -7.0, .4, -.2]], np.float32)], data=dict(wet={0: np.array([[True, True, False, False]])}))
    paving._bed_kept(w, was)
    assert np.allclose(w.ground[0], [[-6.8, -7.0, .4, -.2]])


def test_what_is_left_of_the_old_bank_before_a_wall_goes_under_water():
    g = Grid(32, 64, 0, 0)
    x, z = np.broadcast_arrays(*g.centres())
    heap = lambda a, b, y: (np.abs(x - a) < 2) & (np.abs(z - b) < 1.5)
    wet = (z > 1) & ~heap(-15, 5, 0) & ~heap(10, 24, 0) & ~heap(12, 5, 0)
    G = np.where(z > 1, -2.0, 1.5).astype(np.float32)
    G[heap(-15, 5, 0)], G[heap(10, 24, 0)], G[heap(12, 5, 0)] = .4, .4, 3.0
    n = 120
    k = dict(p=np.column_stack([np.linspace(-30, 30, n), np.zeros(n)]))
    level = np.zeros((g.n, g.n), np.float32)
    w = SimpleNamespace(grids=[g], ground=[G], data=dict(wet={0: wet.copy()}, water_level=[level.copy()], water_wet=[wet.copy()], water_sea=[None]))
    embank._deepen(w, g, k, np.ones(n, bool), np.zeros_like(wet), z < 0, level)
    now = w.data["wet"][0]
    assert now[heap(-15, 5, 0)].all() and w.ground[0][heap(-15, 5, 0)].max() < -1
    assert not now[heap(10, 24, 0)].any() and not now[heap(12, 5, 0)].any() and not now[z < 0].any()  # an island far out stays, and a rock that stands high out of it


def test_bluestone_lies_on_a_wall_of_brick():
    """Half of the bricks' red in it, the quays of Bruges were edged in pink."""
    from photocopy import embank, facades as fa
    f = embank.stone("low", next(iter(fa.FAMILIES.values())))
    for c in f.trim:
        r, g, b = (int(c[i:i + 2], 16) for i in (1, 3, 5))
        assert max(r, g, b) - min(r, g, b) < 14 and r > 110


def test_the_low_quay_under_a_street_is_not_dug_out_with_the_wall_behind_it(monkeypatch):
    """The Seine has a promenade a step and a half over the water, and the wall of the street rises behind it. All of that slope was one wall to us, down to the river's bed."""
    from photocopy import folk
    monkeypatch.setattr(folk, "where", lambda w: SimpleNamespace(town=1.0))
    w = quay(2.0)
    x, z = w.grids[0].centres()
    w.data["survey"] = np.where(x > 0, np.interp(x, [28.5, 29.5, 33, 36], [-5, -3.4, -3.4, 2.7]), np.maximum(w.data["survey"], -5)).astype(np.float32)
    w.ground[0], w.data["held"] = np.where(w.data["wet"][0], -6, w.data["survey"]).astype(np.float32), True
    w.data["near"]["water"].append(Feature(shapely.box(-29, -256, 29, 256), {"id": "river", "class": "river", "subtype": "river"}))
    w.data["near"]["segment"].append(Feature(shapely.LineString([(31.5, -240), (31.5, 240)]), {"id": "walk", "class": "footway", "subtype": "road"}))
    embank.lay(w)
    along = np.arange(-200, 200, 5.)
    assert abs(np.median(w.height(np.full(80, 32.), along)) + 3.4) < .3 and w.height(np.full(80, 32.), along).min() > -4.2
    assert abs(np.median(w.height(np.full(80, 38.), along)) - 2.7) < .3
    def metres(on):
        return sum(np.hypot(*np.diff(line, axis=0).T).sum() for line, top, foot, under, way in w.data["embanked"] if line[0, 0] > 0 and on(float(np.median(line[:, 0])), float(np.median(top)), under))
    assert metres(lambda x, top, under: under and x < 31.5 and top < -3) > 300  # one wall in the water,
    assert metres(lambda x, top, under: not under and x > 32 and top > 2) > 300  # and one that stands on the quay


def test_the_walls_up_to_a_stone_bridge_are_of_its_stone():
    b = lambda **k: SimpleNamespace(outline=shapely.box(0, 0, 30, 10), more=k)
    w = SimpleNamespace(data={"bridges": [b(), b(stone="#aaa292")]})
    assert embank.up_to_a_bridge(w, shapely.LineString([(40, 0), (70, 0)])) == {"stone": "#aaa292", "dressed": True}
    assert not embank.up_to_a_bridge(w, shapely.LineString([(400, 0), (430, 0)]))
    assert not embank.up_to_a_bridge(SimpleNamespace(data={}), shapely.LineString([(0, 0), (9, 0)]))
