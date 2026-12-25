"""East Asia's palaces and temples are known by the names of their halls."""
from types import SimpleNamespace

import numpy as np
import pytest
import shapely

from photocopy import eastern, landmarks


def _world(cc):
    w = SimpleNamespace(place={"cc": cc}, data={"near": {}}, said=[])
    w.note = lambda *a: w.said.append(a)
    return w


def _court(names, d=60.0):
    raw = [({"id": n, "name": n}, shapely.box(-18, k * d, 18, k * d + 14), True) for k, n in enumerate(names)]
    raw[0] = (raw[0][0], shapely.box(-32, -30, 32, 7), True)
    return raw + [({"id": "side"}, shapely.box(30, 60, 38, 90), True), ({"id": "far"}, shapely.box(400, 0, 412, 9), True)]


@pytest.mark.parametrize("cc, names", [
    ("CN", ["Hall of Supreme Harmony (太和殿)", "中和殿", "保和殿", "Gate of Supreme Harmony (太和门)"]),
    ("KR", ["Geunjeongjeon (근정전)", "Sajeongjeon (사정전)", "Gangnyeongjeon (강녕전)", "Geunjeongmun (근정문)"]),
    ("JP", ["Great Buddha Hall (大仏殿)", "中門", "念仏堂", "俊乗堂"]),
    ("VN", ["Điện Thái Hòa", "Tả Vu", "Hữu Vu", "Hiển Hựu Môn"])])
def test_halls_are_known_by_their_names_and_what_stands_among_them_too(cc, names):
    w, raw = _world(cc), _court(names, 45.0)
    assert eastern.mark(w, raw) == 5
    assert "eastern" not in raw[-1][0] and raw[-2][0]["eastern"]["roof"]
    assert raw[0][0]["eastern"]["great"] and 24 < raw[0][0]["height"] < 30  # the Hall of Supreme Harmony stands 27 m over its terrace
    assert 7 < raw[1][0]["height"] < 14
    look, f = landmarks.look("temple", raw[0][0], "east_asia", raw[0][1].area, 1, cc, 35.0)
    assert look.what == "temple" and f.walls == raw[0][0]["eastern"]["walls"]


def test_shops_and_towers_with_such_a_word_are_no_palace():
    shops = ["交银金融大厦", "ホテル本殿", "3号楼", "Palace Hotel (宮殿飯店)", "天安门店"]
    assert eastern.mark(_world("CN"), _court(shops, 45.0)) == 0
    assert eastern.mark(_world("CN"), _court(["东门", "西门", "书楼", "兰亭"], 45.0)) == 0  # gates and pavilions, and no hall that they lead to
    assert eastern.mark(_world("FR"), _court(["太和殿", "中和殿", "保和殿", "太和门"], 45.0)) == 0


def test_a_gallery_round_a_court_is_as_high_as_it_is_deep():
    ring = shapely.box(0, 0, 60, 80).difference(shapely.box(8, 8, 52, 72))
    assert not eastern.oblong(ring) and 6 < eastern.rise(ring) < 10


@pytest.mark.parametrize("poly", [shapely.box(-32, -18, 32, 18), shapely.box(-9, -5, 9, 5), shapely.box(-12, -12, 12, 12), shapely.box(0, 0, 60, 80).difference(shapely.box(8, 8, 52, 72)), shapely.box(0, 0, 40, 8).union(shapely.box(0, 0, 8, 50))])
def test_halls_and_galleries_stand_as_high_as_they_are_said_to(poly):
    from photocopy import facades as fa
    from photocopy.buildings import Job, build_one
    w, raw = _world("CN"), _court(["太和殿", "中和殿", "保和殿", "太和门"], 45.0)
    raw[1] = (raw[1][0], shapely.affinity.translate(poly, 0, 45), True)
    eastern.mark(w, raw)
    p = {**raw[1][0], "eastern": eastern.halls("CN", raw)[0] | {"great": poly.area > 2000}}
    p["height"] = eastern.rise(poly, poly.area > 2000)
    kin, f = landmarks.look("temple", p, "china", poly.area, 7, "CN", 39.9)
    top = build_one(Job(poly, 0.0, 0.0, p["height"], 0, None, None, fa.settle(f, 7), 7, True, {**p, "look": kin}))[0][:, 1].max()
    assert .75 * p["height"] < top < 1.3 * p["height"]


def test_the_greatest_hall_wears_four_slopes_and_has_eleven_bays():
    from photocopy import facades as fa
    from photocopy.buildings import Job, build_one
    raw = _court(["太和殿", "中和殿", "保和殿", "太和门"], 45.0)
    raw[0] = (raw[0][0], shapely.box(-32, -18, 32, 18), True)
    eastern.mark(_world("CN"), raw)
    p = raw[0][0]
    assert p["eastern"]["hipped"] and p["eastern"]["great"]
    kin, f = landmarks.look("temple", p, "china", 2300, 7, "CN", 39.9)
    P = np.asarray(build_one(Job(raw[0][1], 0.0, 0.0, p["height"], 0, None, None, fa.settle(f, 7), 7, True, {**p, "look": kin}))[0], float)
    top = P[:, 1].max()
    ridge = P[P[:, 1] > top - .12 * top]
    assert 25 < np.ptp(ridge[:, 0]) < 48 and np.ptp(ridge[:, 2]) < 8, "a long ridge, and no gable under its ends"
    eave = P[(P[:, 2] > 18.5) & (P[:, 1] > .2 * top)]
    corner, middle = eave[np.abs(eave[:, 0]) > 31][:, 1].max(), eave[np.abs(eave[:, 0]) < 8][:, 1].max()
    assert corner > middle + .6, "its corners sweep up"


def test_a_japanese_castle_is_a_keep_of_many_roofs_on_a_stone_foot():
    from photocopy import castles, facades as fa, tenshu
    from photocopy.buildings import Job, build_one
    w = _world("JP")
    raw = [({"id": "k", "name": "Himeji Castle (姫路城)", "height": 46.4, "num_floors": 6}, shapely.box(-16, -12, 16, 12), True), ({"id": "t", "name": "ちの櫓"}, shapely.box(60, 0, 76, 8), True),
           ({"id": "h", "name": "Castle Hotel (ホテル姫路城)"}, shapely.box(90, 0, 120, 30), True), ({"id": "x"}, shapely.box(160, 40, 170, 50), True)]
    assert castles.mark(w, raw) == 0 and eastern.mark(w, raw) == 2
    p = raw[0][0]
    assert p["eastern"]["keep"] and raw[1][0]["eastern"]["height"] < 12
    assert tenshu.tiers(46.4, 6) == 5 and tenshu.tiers(20, None) == 2
    kin, f = landmarks.look("temple", p, "japan", 768, 7, "JP", 34.8)
    for near in (True, False):
        top = build_one(Job(raw[0][1], 0.0, 0.0, 46.4, 0, None, None, fa.settle(f, 7), 7, near, {**p, "look": kin}))[0][:, 1].max()
        assert 42 < top < 52


def _pieces(at=0.0):
    b = lambda x, z: shapely.box(-x, at - z, x, at + z)
    wood = lambda h, q, **k: ({"height": h, "facade_material": "wood", **k}, q)
    return [({"height": 9.0, "facade_material": "stone"}, b(32, 19)), wood(21.0, b(28, 15)), ({"height": 24.0, "min_height": 21.0, "roof_shape": "skillion"}, b(30, 17)),
            wood(27.0, b(24, 11)), ({"height": 35.0, "min_height": 27.0, "roof_shape": "hipped"}, b(27, 14))]


def test_a_hall_that_somebody_drew_in_pieces_stands_as_they_have_it():
    from photocopy import facades as fa
    from photocopy.buildings import Job, build_one
    g = shapely.box(-32, -19, 32, 19)
    q = eastern.drawn(g, _pieces())
    assert (q["stand"], q["height"], q["eave"], q["great"]) == (9.0, 26.0, 12.0, True)
    w, raw = _world("CN"), _court(["太和殿", "中和殿", "保和殿", "太和门"], 45.0)
    raw[0] = ({**raw[0][0], "parts": _pieces(-11.5)}, shapely.box(-32, -30.5, 32, 7.5), True)
    eastern.mark(w, raw)
    p = raw[0][0]
    assert "parts" not in p
    kin, f = landmarks.look("temple", p, "china", 2432, 7, "CN", 39.9)
    P = build_one(Job(raw[0][1], 0.0, 0.0, p["height"], 0, None, None, fa.settle(f, 7), 7, True, {**p, "look": kin}))[0]
    assert 33 < P[:, 1].max() < 38 and P[:, 1].min() > -2


def test_an_outline_of_stone_alone_is_a_terrace_in_steps_with_stairs():
    from photocopy import facades as fa
    from photocopy.buildings import Job, build_one
    b = lambda h, r: ({"height": h, "facade_material": "stone"}, shapely.box(-r, -r, r, r))
    parts = [b(3.0, 50), b(6.0, 45), b(6.0, 12), b(9.0, 40), ({"height": 3.0, "facade_material": "stone", "roof_shape": "skillion"}, shapely.box(-4, 50, 4, 58))]
    g = shapely.box(-50, -50, 50, 58)
    q = eastern.drawn(g, parts)
    assert [h for h, _ in q["steps"]] == [3.0, 6.0, 6.0, 9.0] and not q["great"]
    p = {"id": "t", "height": 9.0, "eastern": {**eastern._coat("CN", True, ""), **q}}
    kin, f = landmarks.look("temple", p, "china", g.area, 7, "CN", 39.9)
    P = build_one(Job(g, 0.0, 0.0, 9.0, 0, None, None, fa.settle(f, 7), 7, True, {**p, "look": kin}))[0]
    assert 9 < P[:, 1].max() < 11
    foot = P[(P[:, 2] > 55.5) & (np.abs(P[:, 0]) < 4.1)]
    assert len(foot) and foot[:, 1].min() < .01  # the stairs come down to the court


def test_a_stair_over_three_steps_is_three_flights_with_landings():
    from photocopy import terrace
    steps = [(3.0, shapely.box(-50, -50, 50, 50)), (6.0, shapely.box(-45, -45, 45, 41)), (9.0, shapely.box(-40, -40, 40, 33))]
    f = terrace.flights(shapely.box(-4.5, 32, 4.5, 63), steps, 9.0)
    assert [(low, high) for *_, low, high in f] == [(0, 3.0), (3.0, 6.0), (6.0, 9.0)]
    for (foot, head, half, _, _), z in zip(f, (50, 41, 33)):
        assert half == 4.5 and abs(head[1] - z) < .5 and 5.5 < foot[1] - head[1] < 6.5 and abs(foot[0]) < 1e-6


def test_a_great_hall_by_itself_in_its_cloister_is_one_too():
    """Nara's Great Buddha Hall: nothing else with a hall's name within a hundred metres."""
    raw = [({"name": "Great Buddha Hall (大仏殿)", "class": "shrine", "subtype": "religious", "height": 48.7}, shapely.box(0, 0, 86, 56), True),
           ({"name": "東大寺学園幼稚園", "class": "kindergarten", "subtype": "education"}, shapely.box(200, 0, 240, 30), True)]
    got = eastern.halls("JP", raw)
    assert list(got) == [0] and got[0]["great"] and got[0]["height"] == 48.7


def test_the_ground_of_a_palace_is_laid_with_gray_bricks():
    """The Forbidden City: its courts came out in the red paving stones of a new Chinese street."""
    from types import SimpleNamespace as NS

    from photocopy import paving
    raw = _court(["太和殿", "中和殿", "保和殿", "太和门", "乾清宫", "交泰殿"], 45.0)
    near = {"building": [NS(props={k: v for k, v in p.items() if k != "name"}, geom=g, name=p.get("name")) for p, g, *_ in raw]}
    w = NS(place={"cc": "CN"}, data={"near": near}, note=lambda *a: None)
    c = raw[2][1].centroid
    pick, tint, _ = paving._stone(w)
    assert pick(c.buffer(5)) == paving.BLOCKS and tint(paving.BLOCKS, c.x, c.y) == paving.OLD_BRICK
    assert tint(paving.BLOCKS, c.x + 3000, c.y) != paving.OLD_BRICK
    w.place, w.data = {"cc": "FR"}, {"near": near}
    assert eastern.court(w) is None


def test_the_walls_of_a_japanese_castle_go_on_from_turret_to_turret():
    w = _world("JP")
    raw = [({"id": "k", "name": "姫路城", "height": 46.4}, shapely.box(-16, -12, 16, 12), True)]
    raw += [({"id": f"t{i}", "name": f"{c}の渡櫓"}, shapely.box(60 + 75 * i, 0, 90 + 75 * i, 6), True) for i, c in enumerate("イロハニホ")]
    raw += [({"id": "s", "name": "ヘの渡櫓"}, shapely.box(60, 900, 90, 906), True), ({"id": "h"}, shapely.box(400, 30, 412, 42), True)]
    assert eastern.mark(w, raw) == 6 and "eastern" not in raw[-1][0] and "eastern" not in raw[-2][0]


def test_a_gallery_that_turns_corners_is_cut_into_plain_halls():
    """Seoul's goes round three sides of the throne hall's court: whole, it carried the one broad roof of a barn."""
    from photocopy import towers
    gallery = shapely.box(-40, -50, 40, 50).difference(shapely.box(-32, -60, 32, 42))  # three sides of a court, eight metres deep
    halls = towers._straight(gallery)
    assert len(halls) == 3 and all(eastern.oblong(h) for h in halls)
    assert sum(h.area for h in halls) == pytest.approx(gallery.area, rel=.01)
    assert len(towers._straight(shapely.box(0, 0, 30, 9))) == 1  # a plain hall stays as it is


def test_the_walls_round_a_japanese_keep_are_of_great_fitted_stones():
    box = lambda x, z, s: shapely.box(x - s, z - s, x + s, z + s)
    keep = SimpleNamespace(props={"id": "k", "class": "castle"}, name="大阪城天守閣", geom=box(0, 0, 18))
    w = SimpleNamespace(place={"cc": "JP"}, data={"near": {"building": [keep]}})
    walls = [landmarks.Thing(what, box(x, 0, 3), dict(sort="stone")) for what, x in (("embankment", 120), ("terrace wall", 200), ("garden wall", 60), ("embankment", 900))]
    eastern.fitted(w, walls)
    assert [bool(q.props.get("fitted")) for q in walls] == [True, True, True, False]
    assert landmarks.look("embankment", walls[0].props, "japan", 40, 1, "JP", 34.7)[1].name == eastern.GREAT
    from photocopy import facing
    assert facing.BROAD[eastern.GREAT] > 2


def test_a_pagoda_has_as_many_roofs_as_it_is_told_and_its_top_wall_ends_under_the_last():
    from photocopy import facades as fa, landmarks
    from photocopy.buildings import Job, build_one
    q, p = shapely.box(-4.6, -4.6, 4.6, 4.6), {"id": "x", "name": "Chureito Pagoda", "height": 19.5, "num_floors": 5, "class": "temple"}
    look, f = landmarks.look("temple", p, "japan", q.area, 7, "JP", 35.5)
    R = build_one(Job(q, 0., 0., 19.5, 5, None, None, fa.settle(f, 7), 7, True, {**p, "look": look}))
    V, K = np.asarray(R[0], float), np.asarray(R[3])
    out = np.abs(V[:, [0, 2]]).max(1)
    eaves = np.unique(np.round(V[(K == 1) & (out > 3.4), 1]))
    assert 5 <= len(eaves) <= 10 and out[K == 1].max() < 6
    assert V[K == 3, 1].max() < V[(K == 1) & (out < .3), 1].max() - 1.5  # plaster stays below the last roof's tip
