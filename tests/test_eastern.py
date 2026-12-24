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
    p = {**raw[1][0], "eastern": eastern.halls(w, raw)[0] | {"great": poly.area > 2000}}
    p["height"] = eastern.rise(poly, poly.area > 2000)
    kin, f = landmarks.look("temple", p, "china", poly.area, 7, "CN", 39.9)
    top = build_one(Job(poly, 0.0, 0.0, p["height"], 0, None, None, fa.settle(f, 7), 7, True, {**p, "look": kin}))[0][:, 1].max()
    assert .75 * p["height"] < top < 1.3 * p["height"]


def test_a_japanese_castle_is_a_keep_of_many_roofs_on_a_stone_foot():
    from photocopy import castles, facades as fa, tenshu
    from photocopy.buildings import Job, build_one
    w = _world("JP")
    raw = [({"id": "k", "name": "Himeji Castle (姫路城)", "height": 46.4, "num_floors": 6}, shapely.box(-16, -12, 16, 12), True), ({"id": "t", "name": "ちの櫓"}, shapely.box(60, 0, 76, 8), True),
           ({"id": "h", "name": "Castle Hotel (ホテル姫路城)"}, shapely.box(90, 0, 120, 30), True), ({"id": "x"}, shapely.box(60, 40, 70, 50), True)]
    assert castles.mark(w, raw) == 0 and eastern.mark(w, raw) == 2
    p = raw[0][0]
    assert p["eastern"]["keep"] and raw[1][0]["eastern"]["height"] < 12
    assert tenshu.tiers(46.4, 6) == 5 and tenshu.tiers(20, None) == 2
    kin, f = landmarks.look("temple", p, "japan", 768, 7, "JP", 34.8)
    for near in (True, False):
        top = build_one(Job(raw[0][1], 0.0, 0.0, 46.4, 0, None, None, fa.settle(f, 7), 7, near, {**p, "look": kin}))[0][:, 1].max()
        assert 42 < top < 52
