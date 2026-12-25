"""Cars on the open floors of a garage, told as parts of a thing."""
import math
from types import SimpleNamespace

import numpy as np
import pytest
import shapely

from photocopy import surface, things
from photocopy.earth import No
from photocopy.raster import Grid


def test_a_garage_tells_its_cars_in_one_line_and_each_stands_on_its_floor_with_its_nose_where_it_is_told():
    parts = [{"is": "block", "of": "concrete", "colour": "#888888", "size": [1, 1, 1]},
             {"is": "car", "at": [0, 10.0, 16.0], "turn": 180, "times": {"n": 32, "round": [0, 0], "rows": [14, 2.7]}}]
    things.check(parts)
    w = SimpleNamespace(data={"touches": [{"thing": "Garage", "at": "0,0", "parts": parts}]}, grids=[Grid(200, 400)], frame=SimpleNamespace(xz=lambda a, b: (30.0, 5.0)),
                        height=lambda x, z, what="ground": np.full(np.size(x), 2.0))
    A = np.array(things.cars(w))
    assert .8 * 448 < len(A) < 448
    x, z, yaw = A[:, 0] - 30, A[:, 1] - 5, A[:, 2]
    assert np.allclose(np.hypot(x, z), 16)
    assert np.allclose(np.sin(yaw) * x + np.cos(yaw) * z, -16)  # each looks at the middle
    assert set(np.round((A[:, 4] - 12) / 2.7, 3)) == set(range(14))


def test_a_car_needs_neither_stuff_nor_colour():
    with pytest.raises(No):
        things.check([{"is": "car", "at": [0, 0, 0], "colour": "#ff0000"}])


def test_a_string_of_lamps_spaces_them_evenly_and_a_ring_of_them_has_no_two_in_one_spot():
    ring = [[np.cos(a), 5.0, float(np.sin(a))] for a in np.linspace(0, 2 * np.pi, 61)]
    parts = [{"is": "block", "of": "metal", "colour": "#888888", "size": [1, 1, 1]}, {"is": "bulbs", "line": [[0, 3, 0], [2, 3, 0]], "apart": .2, "wide": .1},
             {"is": "bulbs", "line": [[float(v) for v in q] for q in ring], "apart": .2, "wide": .1, "colour": "#ff0000"}]
    things.check(parts)
    w = SimpleNamespace(data={"touches": [{"thing": "Sign", "at": "0,0", "parts": parts}]}, grids=[Grid(200, 400)], frame=SimpleNamespace(xz=lambda a, b: (0.0, 0.0)),
                        height=lambda x, z, what="ground": np.full(np.size(x), 2.0))
    B = things.bulbs(w)
    line, ring = B[:11], B[11:]
    assert np.allclose(np.diff(line[:, 0]), .2) and np.allclose(line[:, 1], 5) and np.allclose(B[:, 3], .05)
    far = np.linalg.norm(ring[:, None, :3] - ring[None, :, :3], axis=2) + 9 * np.eye(len(ring))
    assert far.min() > .15 and ring[0, 4] == 1 and ring[0, 5] == 0


def test_ground_that_a_told_wall_holds_up_does_not_come_out_through_it():
    g = Grid(80, 160)
    x, z = g.centres()
    ground = np.clip(3 - 2.5 * z, 0, 6).astype(np.float32)  # as a survey sees it: a slope, its foot 1.2 m before the wall
    parts = [{"is": "prism", "of": "stone", "colour": "#b5ab98", "line": [[-20, -.25], [20, -.25], [20, .25], [-20, .25]], "foot": -7, "tall": 7.2}]
    w = SimpleNamespace(data={"touches": [{"thing": "Terrace", "at": "0,0", "parts": parts}]}, grids=[g], ground=[ground], frame=SimpleNamespace(xz=lambda a, b: (0.0, -8.0)))
    w.height = lambda x, z, what="ground": g.sample(w.ground[0], np.atleast_1d(np.asarray(x, float)), np.atleast_1d(np.asarray(z, float)))
    parts[0]["line"] = [[a, b + 8] for a, b in parts[0]["line"]]  # its spot is up on the terrace
    things.backs(w)
    mid = abs(x) < 18
    assert w.ground[0][mid & (z > .3)].max() < .1 and w.height(0, .25)[0] < .3  # nothing before it
    assert w.ground[0][mid & (z < -1)].min() == ground[mid & (z < -1)].min() > 5  # and all of it behind
    assert things._base(w, 0.0, -8.0) == 6


def test_of_a_wall_surveyed_and_told_the_told_one_stands():
    g = Grid(80, 160)
    wall = {"is": "wall", "of": "stone", "colour": "#b5ab98", "from": [-20, 0], "to": [20, 0], "foot": -.1, "tall": 6, "thick": .4}
    def left(run, **more):
        w = SimpleNamespace(data={"touches": [{"thing": "Terrace", "at": "0,0", "parts": [{k: v for k, v in {**wall, **more}.items() if v is not None}]}], "embanked": [run]}, grids=[g], ground=[np.zeros((160, 160), np.float32)],
                            frame=SimpleNamespace(xz=lambda a, b: (0.0, 0.0)), height=lambda x, z, what="ground": np.zeros(np.size(x)))
        things.faced(w)
        return w.data["embanked"]
    run = lambda *q, top=5.0: (np.array(q, float), np.full(len(q), top), np.zeros(len(q)), False, False)
    (q, top, foot, *_), = left(run((-15, .6), (0, -.5), (35, .3)))  # a step off, and it goes on past the end of the told one
    assert 19 < q[0, 0] < 23 and q[-1, 0] == 35 and len(q) == len(top) == len(foot) and (top == 5).all()
    assert len(left(run((-15, .6), (15, .6)))) == 0
    for kept in (left(run((-15, 5), (15, 5))), left(run((0, -12), (.5, 12))), left(run((-15, .6), (15, .6), top=9.0)), left(run((-15, .6), (15, .6)), holes={"wide": 2, "tall": 3, "foot": 1, "every": 4})):
        assert len(kept) == 1 and len(kept[0][0]) == 2
    ribbon = lambda deep: {"is": "prism", "line": [[-20, -deep], [20, -deep], [20, deep], [-20, deep]], "from": None, "to": None, "thick": None}
    assert len(left(run((-15, .9), (15, .9)), **ribbon(.25))) == 0  # a wall told by its outline
    assert len(left(run((-15, .9), (15, .9)), **ribbon(4))) == 1  # but not a whole house


def test_a_walk_that_climbs_brings_the_ground_up_with_it():
    g = Grid(80, 160)
    x, z = g.centres()
    parts = [{"is": "skin", "of": "stone", "colour": "#a59e92", "grid": [[[a, .06 * a + 3, b] for b in (-2., 2.)] for a in (-30., -15., 0., 15., 30.)]}]
    w = SimpleNamespace(data={"touches": [{"thing": "Walk", "at": "0,0", "parts": parts}]}, grids=[g], ground=[(.06 * x + 2.95).astype(np.float32)], frame=SimpleNamespace(xz=lambda a, b: (0.0, 0.0)), height=lambda x, z, what="ground": np.zeros(np.size(x)))
    things.floors(w)
    off = w.ground[0] - (.06 * x + 3)
    assert off[(abs(x) < 27) & (abs(z) < 2)].max() < 0 and off[(abs(x) < 27) & (abs(z) < 8)].min() > -.35


def test_no_surveyed_wall_stands_up_through_a_walk_that_is_told():
    g = Grid(80, 160)
    walk = {"is": "skin", "of": "stone", "colour": "#a59e92", "grid": [[[a, 5.2, b] for b in (-4., 0., 4.)] for a in np.arange(-20., 21., 5).tolist()]}
    def left(z, top=5.0):
        run = (np.array([[-30., z], [10., z]]), np.full(2, top), np.zeros(2), False, False)
        w = SimpleNamespace(data={"touches": [{"thing": "Walk", "at": "0,0", "parts": [walk]}]}, grids=[g], ground=[np.zeros((160, 160), np.float32)], frame=SimpleNamespace(xz=lambda a, b: (0.0, 0.0)), height=lambda x, z, what="ground": np.zeros(np.size(x)))
        return things._walked_over(w, [run])
    under, before = sorted(left(0.0), key=lambda q: -q[0][:, 0].max())
    assert under[4] and under[1].max() < 5 and abs(under[0][0, 0] + 20) < .6 and under[0][-1, 0] == 10  # it ends under the walk, without a parapet
    assert not before[4] and before[1].min() == 5 and before[0][0, 0] == -30
    for z, top in ((3.9, 5.0), (0.0, 2.0), (0.0, 6.0)):  # the walk's own edge, a wall far below it, and one at whose foot it lies
        (q, y, _, _, way), = left(z, top)
        assert not way and (y == top).all()


def test_ground_ends_at_the_face_of_the_wall_that_is_told():
    """The survey had its wall 80 cm before the told one, and the ground stood high up to there."""
    g, near = Grid(80, 160), Grid(20, 160)
    high = lambda g: np.where(g.centres()[1] < .8, 4.0, .1).astype(np.float32)
    parts = [{"is": "prism", "of": "stone", "colour": "#b5ab98", "line": [[-15, -.2], [15, -.2], [15, .2], [-15, .2]], "foot": -.1, "tall": 4.2}]
    run = (np.array([[-19., .8], [19., .8]]), np.full(2, 4.0), np.full(2, .1), False, False)
    close = {"grid": near, "edge": high(near) - g.sample(high(g), *near.centres()), "quiet": np.ones((160, 160), bool)}
    w = SimpleNamespace(data={"touches": [{"thing": "Terrace", "at": "0,0", "parts": parts}], "embanked": [run], "close": close}, grids=[g], ground=[high(g)],
                        frame=SimpleNamespace(xz=lambda a, b: (0.0, 0.0)), height=lambda x, z, what="ground": np.zeros(np.size(x)))
    things.faced(w)
    x, z = near.centres()
    y = g.sample(w.ground[0], x, z) + close["edge"]
    beside = abs(x) < 9
    assert abs(y[beside & (z > .25)] - .1).max() < .01  # nothing before its face
    assert abs(y[beside & (z < -.25)] - 4).max() < .01  # and the terrace behind it whole
    x, z = g.centres()
    assert w.ground[0][(abs(x) < 13) & (z > .8)].max() < .2 and w.ground[0][(abs(x) > 17) & (z < .7) & (z > 0)].min() > 3.9  # past its end the survey's wall stands
    (face,), (one, two) = w.data["faced"], sorted(w.data["embanked"], key=lambda q: q[0][0, 0])
    assert abs(face[:, 1] - .2).max() < .01 and one[0][-1, 0] < -14 and two[0][0, 0] > 14


def test_a_walk_told_as_a_sheet_is_a_floor_and_no_heap_of_the_survey_lies_on_it():
    g = Grid(80, 160)
    x, z = g.centres()
    ground = (.3 * np.exp(-((z - 1) / 1.2)**2)).astype(np.float32)
    parts = [{"is": "skin", "of": "stone", "colour": "#a59e92", "grid": [[[a, .05, b] for b in (-2.5, 0., 2.5)] for a in np.arange(-22., 23., 4.4).tolist()]}]
    w = SimpleNamespace(data={"touches": [{"thing": "Walk", "at": "0,0", "parts": parts}]}, grids=[g], ground=[ground], frame=SimpleNamespace(xz=lambda a, b: (0.0, -8.0)))
    parts[0]["grid"] = [[[a, y, b + 8] for a, y, b in q] for q in parts[0]["grid"]]
    w.height = lambda x, z, what="ground": g.sample(w.ground[0], np.atleast_1d(np.asarray(x, float)), np.atleast_1d(np.asarray(z, float)))
    things.floors(w)
    on = (abs(x) < 20) & (abs(z) < 2)
    assert -.2 < w.ground[0][on].min() and w.ground[0][on].max() < .04


@pytest.mark.parametrize("shift", [0.0, .3, .45, .7])
def test_the_floor_inside_a_house_does_not_come_out_through_the_foot_of_its_wall(shift):
    g = Grid(80, 160)
    x, z = g.centres()
    parts = [{"is": "block", "of": "stone", "colour": "#cfc4a8", "size": wide, "at": at, "stones": 3.2} for wide, at in (([60, .3, 60], [0, 0, 0]), ([20, .3, 20], [shift, .8, shift]))]
    w = SimpleNamespace(data={"touches": [{"thing": "House in its yard", "at": "0,0", "turn": 30, "parts": parts}]}, grids=[g], ground=[np.full(x.shape, 1.1, np.float32)], frame=SimpleNamespace(xz=lambda a, b: (0.0, 0.0)))
    w.height = lambda x, z, what="ground": np.zeros(np.size(x))
    things.floors(w)
    r = shapely.Polygon([things._turned(shift + a, shift + b, 30) for a, b in ((-10, -10), (10, -10), (10, 10), (-10, 10))])
    P = shapely.get_coordinates(shapely.segmentize(r.buffer(.05, join_style="mitre").exterior, .1))
    assert g.sample(w.ground[0], P[:, 0], P[:, 1]).max() < .33


@pytest.mark.parametrize("deep", [0.0, .4, .8])
def test_a_street_above_a_told_walk_by_the_river_keeps_its_sidewalk(deep):
    """The top of the wall between them, as broad as a tread, was taken for a stair of the walk nine metres below."""
    g = Grid(80, 160)
    x, z = g.centres()
    stone = {"is": "block", "of": "stone", "colour": "#cfc4a8"}
    parts = [{**stone, "size": [60, .3, 12], "at": [0, -.3, 6]}, {**stone, "size": [60, 9, .7], "at": [0, 0, -.35]}, {**stone, "size": [60, .2, .9], "at": [0, 9, -deep]}]
    w = SimpleNamespace(data={"touches": [{"thing": "River walk", "at": "0,0", "turn": 30, "parts": parts}]}, grids=[g], frame=SimpleNamespace(xz=lambda a, b: (0.0, 0.0)))
    a, b = things._turned(x, z, -30)
    w.ground = [np.where(b < 0, 9.05, .1).astype(np.float32)]
    w.height = lambda x, z, what="ground": np.zeros(np.size(x))
    things.floors(w)
    street, walk = (abs(a) < 24) & (b < -1), (abs(a) < 24) & (b > 1) & (b < 11)
    assert w.ground[0][street].min() > 8.8 and w.ground[0][walk].max() < 0


@pytest.mark.parametrize("shift", [0.0, .3, .45, .7])
def test_the_ground_comes_through_none_of_the_steps_of_a_stack_of_slabs(shift):
    g = Grid(80, 160)
    x, z = g.centres()
    rows = [(16 + .9 * i, .76 - .15 * i) for i in range(4)]  # how far each reaches, and its top
    parts = [{"is": "block", "of": "stone", "colour": "#cfc4a8", "size": [2 * a, .75, 2 * a + 30], "at": [shift, top - .75, shift], "stones": 3.2} for a, top in rows]
    ground = np.where(x < 17, .64, .04).astype(np.float32) + (.5 * np.exp(-((z + 3.5)**2 + (x - 17)**2) / .5)).astype(np.float32)
    w = SimpleNamespace(data={"touches": [{"thing": "Steps", "at": "0,0", "parts": parts}]}, grids=[g], ground=[ground], frame=SimpleNamespace(xz=lambda a, b: (0.0, 0.0)))
    w.height = lambda x, z, what="ground": np.zeros(np.size(x))
    things.floors(w)
    X, Z = np.meshgrid(np.arange(10, shift + rows[-1][0] - .05, .1), np.arange(-25, 25, .25))
    tread = np.select([X - shift < a for a, _ in rows], [top for _, top in rows])
    assert (g.sample(w.ground[0], X, Z) < tread + .07).all()  # (a tread narrower than a cell may lie between two of them)


def test_a_square_of_the_maps_does_not_come_through_a_floor_that_a_thing_lays(monkeypatch):
    g = Grid(64, 128)
    x, z = g.centres()
    X, Z = (q.ravel() for q in np.meshgrid(np.arange(-20., 21), np.arange(-20., 21)))
    P = np.column_stack([X, Z, np.full(len(X), .1), np.zeros((len(X), 6))]).astype(np.float32)
    at = lambda i, j: i * 41 + j
    tri = np.array([[at(i, j), at(i + 1, j), at(i, j + 1)] for i in range(40) for j in range(40)] + [[at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)] for i in range(40) for j in range(40)], np.uint32).ravel()
    w = SimpleNamespace(grids=[g], ground=[np.zeros((g.n, g.n), np.float32)], data={"squares": (P, tri), "floored": (abs(x) < 8) & (abs(z) < 8)})
    w.height = lambda x, z: g.sample(w.ground[0], np.atleast_1d(x), np.atleast_1d(z)) - 5.0
    things._unpaved(w)
    Q, new = w.data["squares"]
    assert new.dtype == np.uint32 and new.ndim == 1 and 0 < len(new) < len(tri)
    near = np.maximum(abs(Q[:, 0]), abs(Q[:, 1])) < 6
    assert not near[new].any()  # no slab left inside the floor
    T = Q[new.reshape(-1, 3), :2]
    u, v = T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]
    assert 1600 - np.abs(u[:, 0] * v[:, 1] - u[:, 1] * v[:, 0]).sum() / 2 < 15**2  # and none missing beside it
    assert Q[new, 2].min() >= .02 - 1e-6  # still over the ground, or that comes through:
    assert Q[new, 2].min() < .03  # and those at its edge go down under it, not five metres into the ground because the town lies that low
    assert Q[(abs(Q[:, 0]) > 11) | (abs(Q[:, 1]) > 11), 2] == pytest.approx(.1)  # and beside it they lie as they did


def test_no_bush_comes_up_through_a_told_floor_but_trees_stay():
    from photocopy import build
    g = Grid(20, 40)
    x, z = g.centres()
    w = SimpleNamespace(data={"floored": x < 0}, grids=[g])
    T = np.array([[-5, 0, 1.0, .5], [-5, 3, 9.0, 3], [5, 0, 1.0, .5], [60, 0, 1.0, .5]], np.float32)
    assert build._through_floor(w, T).tolist() == [True, False, False, False]
    assert not build._through_floor(SimpleNamespace(data={}, grids=[g]), T).any()


def test_a_lamp_told_by_the_brink_of_a_quay_stands_on_the_quay():
    from photocopy import touches
    g = Grid(20, 40)
    x, z = g.centres()
    quay = np.where(z > 0, 0.0, -4.0).astype(np.float32)
    w = SimpleNamespace(grids=[g], height=lambda x, z: g.sample(quay, np.asarray(x, float), np.asarray(z, float)),
                        data={"lamps": [(0.0, .2, {"sort": "globe"}), (5.0, 6.0, {"sort": "globe"}), (5.0, -9.0, {})]})
    touches.footed(w)
    (a, b, how), away, below = w.data["lamps"]
    assert w.height(a, b) > -.1 and np.hypot(a, b - .2) < 1 and how == {"sort": "globe"}
    assert away[:2] == (5.0, 6.0) and below[:2] == (5.0, -9.0)


def test_people_stand_at_a_rail_and_look_out_over_it(monkeypatch):
    """`people`: along a line on the floor a thing brings, each looking to the right of it."""
    t = {"thing": "a stage", "at": "0,0", "turn": 90, "parts": [{"is": "people", "line": [[-4, 6, 2], [4, 6, 2]], "apart": 2}]}
    assert things.check(t["parts"])
    monkeypatch.setattr(things, "said", lambda w: [t])
    monkeypatch.setattr(things, "_spot", lambda w, t: (10.0, 20.0))
    monkeypatch.setattr(things, "_base", lambda w, x, z: 3.0)
    (name, floor, at), = things.rails(None)
    assert name == "a stage" and floor == 9 and len(at) == 4
    assert np.allclose([math.hypot(x - 10, z - 20) for x, z, _ in at], [math.hypot(3, 2), math.hypot(1, 2)] * 1 + [math.hypot(1, 2), math.hypot(3, 2)])
    x, z, yaw = at[0]  # the way one looks is the way from the middle to the line
    mid = np.mean([q[:2] for q in at], 0) - (10, 20)
    assert np.allclose(np.array([math.sin(yaw), math.cos(yaw)]) * 2, mid)


def test_water_that_a_thing_throws_is_a_jet_of_the_pages_fountains_and_comes_down_where_it_is_told():
    parts = [{"is": "block", "of": "stone", "colour": "#888888", "size": [1, 1, 1]},
             {"is": "jet", "of": "plaster", "colour": "#eef3f4", "from": [0, 9, 2], "to": [0, -1, 14], "tall": .5, "wide": .1}]
    w = SimpleNamespace(data={"touches": [{"thing": "Lion", "at": "0,0", "turn": -90, "parts": things.check(parts)}]}, grids=[Grid(200, 400)], frame=SimpleNamespace(xz=lambda a, b: (30.0, 5.0)),
                        height=lambda x, z, what="ground": np.full(np.size(x), 2.0))
    (f,) = things.jets(w)
    (x, y, z, vx, vy, vz, wide, land), = f["jets"]
    assert np.allclose((x, y, z, land), (32, 11, 5, 1)) and wide == .1  # its front looks east
    t = (vy + math.sqrt(vy * vy + 2 * 9.81 * (y - land))) / 9.81
    assert np.allclose((x + vx * t, z + vz * t), (44, 5), atol=.05)


def test_a_thing_far_off_shapes_the_coarser_ground():
    """Canada Place lies across the harbor from the seawall, past the finest ground: its pier stood there as a grassy hill."""
    parts = [{"is": "ground", "line": [[-60, -30], [60, -30], [60, 30], [-60, 30]], "foot": -11, "soft": 1}]
    grids = [Grid(50, 100), Grid(800, 400)]
    w = SimpleNamespace(data={"touches": [{"thing": "A pier", "at": "0,0", "parts": parts}]}, grids=grids, ground=[np.full((g.n, g.n), 8.0) for g in grids],
                        frame=SimpleNamespace(xz=lambda a, b: (300.0, 400.0)), height=lambda x, z: np.array([8.0]), note=lambda *a: None)
    things.lands(w)
    near, far = w.ground
    r, c = (int(v) for v in grids[1].rc(300, 400))
    assert (near == 8).all() and far[r, c] == -3 and far[r, c - 20] == 8


def test_ground_told_under_the_sea_is_water_there():
    """The map draws Canada Place's pier as land; a bank of grass and mud lay round its foot."""
    part = lambda foot: {"is": "ground", "line": [[-60, -30], [60, -30], [60, 30], [-60, 30]], "foot": foot}
    w = SimpleNamespace(data={"touches": [{"thing": "A pier", "at": "0,0", "parts": [part(-11), part(-8), part(.5)]}]}, origin_elevation=0.0,
                        frame=SimpleNamespace(xz=lambda a, b: (300.0, 400.0)), height=lambda x, z: np.array([8.0]))
    q, = things.drowned(w)  # 3 m under it, not level with it, nor over it
    assert q.bounds == (240, 370, 360, 430)
    w.data["touches"] = []
    assert things.drowned(w) == []


def test_a_finer_sheet_does_not_bring_back_land_that_was_told_away():
    from photocopy import relief
    ring, fine = Grid(400, 100), Grid(400, 400)
    x, z = fine.centres()
    old = 8 + 4 * np.sin(x / 9) * np.sin(z / 9)
    flat = np.full((ring.n, ring.n), 8.0, np.float32)
    line = shapely.box(-60, -60, 60, 60)
    flat[surface.rasterize([(line, 1)], ring) > 0] = -11
    w = SimpleNamespace(grids=[Grid(50, 100), ring], ground=[None, flat], data={"lay": {1: flat.copy()}, "told_land": [line]})
    name, (r, key) = next((k, v) for k, v in relief.OVER.items() if v[0] == 1)
    w.data[key] = dict(grid=fine, ground=old.astype(np.float32), native=np.full(old.shape, 1.0))
    relief.settle(w)
    a = w.data["lands"][name]["ground"]
    assert a[200, 200] == -11 and np.ptp(a[60:120, 60:120]) > 6


def test_a_leaning_tower_leans_and_what_is_told_after_it_does_not():
    pole = {"is": "block", "of": "stone", "colour": "#888888", "size": [1, 40, 1]}
    by = lambda *way: things.measured(things.check([pole, {"is": "lean", "by": 4, **dict(way)}]))[1]
    b = by()
    assert abs(b[5] - (40 * math.sin(math.radians(4)) + .5)) < .1 and b[4] < 40.1 and abs(b[0] + .5) < .02  # to the front, which looks south
    assert by(("way", 90))[0] < -2.5  # clockwise from there: to the west
    b = things.measured([{"is": "lean", "by": 4}, pole])[1]
    assert abs(b[5] - .5) < .01


def test_tar_runs_up_to_a_told_sidewalk_but_not_over_the_streets_own():
    from photocopy import surface
    g, fine = Grid(80, 160), Grid(80, 320)
    parts = [{"is": "block", "of": "stone", "colour": "#cfc4a8", "size": [60, .3, 6], "at": [0, -.2, -4]}]  # from z -7 to -1
    def after(kerbs):
        k = np.full((320, 320), surface.PAVING, np.uint8)
        w = SimpleNamespace(data={"touches": [{"thing": "Sidewalk", "at": "0,0", "parts": parts}], "fine": fine, "classes": [k], "tar": shapely.box(-40, 0, 40, 7), "kerbs": kerbs}, grids=[g],
                            ground=[np.zeros((160, 160), np.float32)], frame=SimpleNamespace(xz=lambda a, b: (0.0, 0.0)), height=lambda x, z, what="ground": np.zeros(np.size(x)))
        things.gutters(w)
        return k == surface.ASPHALT
    x, z = fine.centres()
    gap = (z > -1) & (z < 0) & (abs(x) < 29)
    bare = after(np.zeros((0, 6), np.float32))
    assert bare[gap].all() and not bare[(z < -2) | (z > 7.5) | (abs(x) > 32)].any()
    assert not after(np.column_stack([np.arange(-40, 40.5, .5), np.zeros(161)]).astype(np.float32)).any()
