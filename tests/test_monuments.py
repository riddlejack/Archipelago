"""Whole kinds of old building in a word: amphitheatres, Mughal niches and domes, Khmer galleries and towers; and land that a thing shapes."""
from pathlib import Path
from types import SimpleNamespace

import numpy as np
import pytest
import shapely

from photocopy import arena, earth, slot, things
from photocopy.raster import Grid

OVAL = {"is": "amphitheatre", "of": "stone", "colour": "#c2b294", "size": [133, 101], "arena": [68, 38], "bays": 60, "storeys": [9.5, 9.5]}
OLD = [
    {"is": "iwan", "of": "marble", "from": [-10, 0], "to": [10, 0], "tall": 24, "arch": [11, 17], "band": 1.2, "parapet": 1.4, "thick": 6, "trim": "#e0dbd0"},
    {"is": "chattri", "of": "marble", "at": [0, 5, 0], "wide": 5, "tall": 7},
    {"is": "cupola", "of": "marble", "wide": 12, "tall": 9, "drum": 4, "finial": 2},
    {"is": "podium", "of": "stone", "line": [[-20, -20], [20, -20], [20, 20], [-20, 20]], "tall": 5},
    {"is": "gallery", "of": "stone", "from": [-20, 0], "to": [20, 0], "wide": 3, "tall": 5, "sides": ["windows", "pillars"]},
    {"is": "prasat", "of": "carved", "wide": 9, "tall": 24},
    {"is": "stair", "of": "stone", "size": [3, 9, 6], "steps": 30},
    {"is": "naga", "of": "weathered", "from": [-20, 3], "to": [20, 3], "tall": 1},
    {"is": "podium", "of": "weathered", "line": [[-30, -20], [30, -20], [30, 20], [-30, 20]], "tall": 3, "steps": 2, "paved": "#a59a8c"},
]


def made(*parts):
    k = things.make(things.check([dict({"colour": "#98584a"}, **p) for p in parts]))
    return k, np.asarray(k.P, float), np.asarray(k.N, float), np.asarray(k.T, int)[:, :3]


@pytest.mark.parametrize("part", OLD, ids=lambda p: p["is"])
def test_an_old_building_faces_out_and_costs_little(part):
    k, P, N, T = made(part)
    c = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    assert ((c * N[T[:, 0]]).sum(1) > -1e-6).mean() > .985
    assert 8 <= len(T) < 14_000 and np.isfinite(P).all()


def test_an_amphitheatre_fills_its_oval_and_leaves_the_sand_free():
    _, P, _, T = made(OVAL)
    assert len(T) <= arena.MOST
    assert abs(np.ptp(P[:, 0]) - 133) < 5 and abs(np.ptp(P[:, 2]) - 101) < 5 and 18 < P[:, 1].max() < 26
    inside = (P[:, 0] / 31) ** 2 + (P[:, 2] / 16) ** 2 < 1
    assert not (inside & (P[:, 1] > 1)).any()
    assert arena.pit(OVAL) is None and arena.pit(OVAL | {"cellars": 6})[1] == 6


def test_a_bar_of_stone_is_no_steel_member():
    bar = {"is": "bar", "from": [0, 1, 0], "to": [6, 1, 0], "wide": 0.4, "deep": 0.2}
    k, P, N, T = made(bar | {"of": "marble"})
    assert not k.members and len(T) == 12 and np.allclose(np.ptp(P, 0), (6, 0.2, 0.4))
    assert (((P - (3, 1, 0)) * N).sum(1) > 0).all()
    sort = lambda of: things.make([bar | {"of": of, "colour": "#444444"}]).members[0][8]
    assert sort("stone") == sort("concrete") == things.K.HEWN != sort("metal")  # drawn with its grain and joints, and no rivets


def test_the_same_ruin_each_time():
    ruin = OVAL | {"front": [120, 200], "seats": 0}
    assert np.array_equal(made(ruin)[1], made(ruin)[1])


def test_land_is_brought_to_a_height_inside_its_line_and_left_alone_beyond():
    g = Grid(100, 200)
    w = SimpleNamespace(ground=[np.full((200, 200), 5, np.float32)])
    square = shapely.box(-20, -20, 20, 20)
    x, z = g.centres()
    far, near = np.maximum(abs(x), abs(z)) > 32, np.maximum(abs(x), abs(z)) < 18
    things._level(w, g, square, 45, 8, wild=2, only="down")
    assert np.allclose(w.ground[0], 5)
    things._level(w, g, square, 45, 8, wild=2, only="up")
    assert np.allclose(w.ground[0][far], 5) and w.ground[0][near].min() > 40
    before = w.ground[0].copy()
    things._level(w, g, shapely.box(400, 400, 480, 480), 45, 8, wild=2)  # told beyond the edge of the finest survey
    assert np.array_equal(w.ground[0], before)


def test_ground_alone_is_a_thing():
    p = {"is": "ground", "line": [[0, 0], [20, 0], [20, 20], [0, 20]], "foot": 30, "wild": 4, "only": "up"}
    assert things.check([p]) and earth.touch({"thing": "The gorge", "at": "30.32,35.45", "why": "cut by water", "parts": [p]})
    for wrong in ({"foot": 900}, {"only": "sideways"}, {"line": [[0, 0], [1, 1]]}):
        with pytest.raises(earth.No):
            things.check([p | wrong])


def test_corners_told_by_latitude_are_noticed():
    with pytest.raises(earth.No, match="metres"):
        earth.touch({"patch": "27.1712,78.0422", "line": [[27.1715, 78.0416], [27.1715, 78.0428], [27.1709, 78.0428]], "laid": "stone", "why": "paved"})


@pytest.mark.parametrize("name", ["n41e012/colosseum", "n27e078/taj-mahal", "n13e103/angkor-wat", "n13e103/angkor-wat-western-gate", "n30e035/petra-treasury"])
def test_the_monuments_are_in_order(name):
    path = Path(__file__).parents[1] / "earth" / name / "place.json"
    assert earth.read(path.read_bytes(), f"earth/{name}/place.json")


def test_a_row_of_spouts_is_not_the_canal_it_stands_in(monkeypatch):
    canal, spouts, fountain = shapely.box(-3, -50, 3, 50), shapely.box(-0.6, -49, 0.6, 49), shapely.box(-4, -4, 4, 4)
    monkeypatch.setattr(things, "said", lambda w: [])
    monkeypatch.setattr(things, "grounds", lambda w: [(w, w.centroid, False)])
    assert not things.covered(spouts, canal)
    assert things.covered(fountain, shapely.box(-5, -5, 5, 5)) and things.covered(fountain, shapely.Point(5, 0).buffer(.5))
    assert not things.covered(fountain, canal)
    assert things.covered(spouts, shapely.Point(1, 20).buffer(1.5))  # but the map's own fountains in that canal give way to them


def test_no_jet_comes_up_through_a_platform_somebody_told_of(monkeypatch):
    deck = {"is": "prism", "line": [[-18, 2], [18, 2], [18, 14], [-18, 14]], "foot": -.6, "tall": 1.5}
    monkeypatch.setattr(things, "_spot", lambda w, t: (100., 50.))
    for turn, inside, beside in ((0, (100, 58), (100, 45)), (90, (92, 50), (100, 58))):
        monkeypatch.setattr(things, "said", lambda w: [{"thing": "tank", "turn": turn, "parts": [deck]}])
        assert things.buried(None, shapely.Point(inside)) and not things.buried(None, shapely.Point(beside))
    monkeypatch.setattr(things, "said", lambda w: [{"thing": "a floor level with the lawn", "parts": [{**deck, "tall": .7}]}])
    assert not things.buried(None, shapely.Point(100, 58))


def test_a_told_pool_takes_the_place_of_the_maps():
    from photocopy import touches, water

    assert "water" in touches.GROUND
    pool = dict(cls="basin", kind="human_made", poly=shapely.box(-3, -500, 3, 500), id="told/0.0/0.0")
    assert water._basin(pool) and not water._basin({**pool, "cls": "river", "kind": "river"})


def test_flowers_run_along_the_foot_of_an_iwan():
    wall = {"is": "iwan", "of": "marble", "colour": "#e6e0d6", "from": [-12, 0], "to": [12, 0], "tall": 28, "arch": [13.8, 20], "deep": 6.6}
    plain, flowers = (things.make([w]) for w in (wall, {**wall, "flowers": 1.4}))
    assert len(flowers.T) > len(plain.T) + 100


def test_a_great_vault_is_a_net_of_slabs_that_stays_behind_its_arch():
    k, P, N, T = made({"is": "iwan", "of": "marble", "colour": "#e6e0d6", "from": [-12, 0], "to": [12, 0], "tall": 28, "arch": [13.8, 20], "deep": 6.6, "windows": False, "inlay": False})
    vault = (abs(P[:, 0]) < 5) & (P[:, 1] > 13) & (P[:, 1] < 20.3) & (P[:, 2] < -.5)
    assert len(np.unique(np.round(N[vault], 2), axis=0)) > 100  # folded, not one shell
    assert P[:, 2].min() > -7.2 and P[:, 2].max() < .3


def test_a_great_sight_is_known_to_whoever_picks_a_spot_to_fish():
    from photocopy import crush, geo

    frame = geo.Frame(13.4125, 103.8646)
    near = [m for b, e, m in crush.sights(SimpleNamespace(frame=frame)) if crush._far((20, -40), b, e) < m]
    assert near == [160]


def test_the_walls_of_a_cleft_have_no_room_to_swell_and_those_of_a_wide_canyon_have(monkeypatch):
    from photocopy import cliffs

    g = Grid(100, 200)
    x, z = g.centres()
    h = np.where((abs(x + 40) < 3.5) | (abs(x - 40) < 20), 0, 50).astype(np.float32)
    monkeypatch.setattr(cliffs, "_cache", {})
    monkeypatch.setattr(cliffs, "_smooth", lambda w, r, s: h)
    w = SimpleNamespace(grids=[g], data={})
    monkeypatch.setattr(cliffs, "grid", lambda w, r: g)
    room = cliffs._about(w, 0, 1., "room")
    inner = abs(z) < 60
    assert room[(abs(x + 40) < 5) & inner].max() < .4 and room[(abs(x - 40) < 24) & inner].min() > .9
    # and none swells over the edge of what people cut
    cliffs._cache.clear()
    w.data["cut"] = [shapely.box(55, -10, 70, 10)]
    room = cliffs._about(w, 0, 1., "room")
    assert room[(abs(z) < 5) & (abs(x - 60) < 2)].max() < .3 and room[(z > 40) & inner & (abs(x - 60) < 2)].min() > .9


def test_each_storey_of_an_amphitheatre_has_capitals_of_its_own():
    three = {**OVAL, "storeys": [10, 10, 10]}
    k, P, N, T = made(three)
    plain = made({**three, "order": False})[0]
    assert len(k.T) > len(plain.T) + 60 * 40 and len(k.T) < arena.MOST


def test_flowers_tell_the_page_where_in_their_panel_a_corner_lies():
    k = made({"is": "iwan", "of": "marble", "from": [-10, 0], "to": [10, 0], "tall": 24, "arch": [11, 17], "flowers": 1.2, "thick": 6})[0]
    k = things.moved(k, 30, (5, 100, -3))
    told = (np.asarray(k.F) < -2.5e4) & (np.asarray(k.F) > -3.5e4)
    assert told.any() and {s for s, t in zip(k.S, told) if t} == {things.K.CARVED}
    up, across = -np.asarray(k.F)[told] - 3e4, np.asarray(k.U, float)[told, 0]
    assert abs(up.min()) < 1e-6 and abs(up.max() - .82 * 1.2) < 1e-6  # counted from the panel's own foot, wherever the thing was moved to
    assert abs(across.min() + across.max()) < 1e-6
    rope = np.asarray(k.F) < -4.2e4  # and the rope round a great arch tells how far across it one is, 0 to 1
    assert rope.any() and np.ptp(np.asarray(k.F)[rope]) <= 1 and np.asarray(k.F).min() >= -4.3e4 - 1


def test_a_small_niche_is_carved_with_rows_of_blind_arches():
    k = made({"is": "iwan", "of": "marble", "from": [-4, 0], "to": [4, 0], "foot": 6, "tall": 12, "arch": [5, 9], "sill": 1})[0]
    F, up = np.asarray(k.F), np.asarray(k.P)[:, 1]
    told = (F < -3.5e4) & (F > -4.2e4)
    assert told.any() and {s for s, t in zip(k.S, told) if t} == {things.K.CARVED}
    assert np.allclose(-F[told] - 4e4, up[told] - 7)  # counted from the sill


def test_an_amphitheatre_tells_how_far_below_a_ledge_its_walls_lie_and_props_its_broken_end_in_steps():
    k, P, _, _ = made({**OVAL, "storeys": [9.5, 9.5, 9.5], "attic": 9, "front": [180, 180], "ends": ["steps", "cut"], "ruin": .8})
    F = np.asarray(k.F)
    vault = F < -4.9e4  # (which tells how far round its curve it lies)
    assert (F < -1.5e4).all() and (F[~vault] > -2.5e4).all()  # every corner, or half a face would be told and half not
    assert vault.any() and P[vault, 1].min() > 4 and {s for s, v in zip(k.S, vault) if v} == {things.K.CONCRETE}  # its corridors are vaulted, and one walks upright under them
    wall = np.hypot(P[:, 0] / 66.5, P[:, 2] / 50.5) > .985
    ends = [P[wall & (abs(P[:, 1] - y) < 1.2), 2][P[wall & (abs(P[:, 1] - y) < 1.2), 0] < 0].max() for y in (2, 11.5, 21)]
    assert ends[0] > ends[1] > ends[2]  # each storey goes on further than the one it carries
    # and there a wall put up again joins it to the bare ring behind, lower than the old one
    top = lambda Q, a, b: Q[(np.hypot(Q[:, 0] / 66.5, Q[:, 2] / 50.5) < .93) & (np.hypot(Q[:, 0] / 66.5, Q[:, 2] / 50.5) > .75) & (np.degrees(np.arctan2(Q[:, 2], Q[:, 0])) % 360 > a) & (np.degrees(np.arctan2(Q[:, 2], Q[:, 0])) % 360 < b), 1].max()
    bare = made({**OVAL, "storeys": [9.5, 9.5, 9.5], "attic": 9, "front": [180, 180], "ends": ["cut", "cut"], "ruin": .8})[1]
    assert top(P, 174, 180) < top(bare, 174, 180) - 1 and abs(top(P, 150, 165) - top(bare, 150, 165)) < .1


def test_weathered_khmer_stone_tells_how_far_below_a_ledge_it_lies_and_where_people_walk():
    M, *_ = made({"is": "podium", "of": "weathered", "line": [[-30, -20], [30, -20], [30, 20], [-30, 20]], "tall": 3, "steps": 2, "paved": "#a59a8c"})
    F, y = np.asarray(M.F), np.asarray(M.P)[:, 1]
    walked = F == -1.4e4
    assert walked.any() and np.allclose(y[walked], 3)
    below = -1.2e4 - F[~walked]
    assert below.min() >= 0 and below.max() < 1.6  # a ledge to each step, not one for the whole
    rail, *_ = made({"is": "naga", "of": "weathered", "from": [-20, 3], "to": [20, 3], "tall": 1})
    assert (-1.2e4 - np.asarray(rail.F)).max() < 1.1  # under its own back, however high its heads rear


def test_a_slot_canyon_is_smooth_and_leaves_its_way_open():
    line, wide = [[0, 0], [15, 3], [30, 0], [45, -8]], [8, 5, 4.5, 6]
    M, *_ = made({"is": "slot", "of": "stone", "colour": "#a5674c", "stones": 5.1, "line": line, "wide": wide, "tall": 40})
    P, N = np.asarray(M.P), np.asarray(M.N)
    at, _, left, how = slot.along(line, wide, .7)
    near = np.hypot(P[:, None, 0] - at[None, :, 0], P[:, None, 2] - at[None, :, 1])
    k = near.argmin(1)
    walkers = P[:, 1] < 2
    assert (near.min(1)[walkers] > how[k[walkers]] * .40).all()
    deep = (P[:, 1] < 30) & (k > 8) & (k < len(at) - 9)
    inward = -np.sign(((P[:, [0, 2]] - at[k]) * left[k]).sum(1)) * (N[:, [0, 2]] * left[k]).sum(1)
    assert (inward[deep] > 0).mean() > .97  # both walls look into the cleft
    one, *_ = made({"is": "slot", "of": "stone", "colour": "#a5674c", "stones": 5.1, "line": line, "wide": wide, "tall": 40, "side": "left"})
    assert len(one.P) * 2 == len(M.P)
    tone = lambda c: int(c[1:3], 16)
    low, high = [np.mean([tone(c) for c, m in zip(M.C, q) if m]) for q in (deep & (P[:, 1] < 5), deep & (P[:, 1] > 25))]
    assert low < high  # hardly any sky gets down to its floor
