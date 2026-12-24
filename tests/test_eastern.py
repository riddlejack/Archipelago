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
    assert "hall" not in raw[-1][0] and raw[-2][0]["hall"]["roof"]
    assert raw[0][0]["hall"]["great"] and 24 < raw[0][0]["height"] < 30  # the Hall of Supreme Harmony stands 27 m over its terrace
    assert 7 < raw[1][0]["height"] < 14
    look, f = landmarks.look("temple", raw[0][0], "east_asia", raw[0][1].area, 1, cc, 35.0)
    assert look.what == "temple" and f.walls == raw[0][0]["hall"]["walls"]


def test_shops_and_towers_with_such_a_word_are_no_palace():
    shops = ["交银金融大厦", "ホテル本殿", "3号楼", "Palace Hotel (宮殿飯店)", "天安门店"]
    assert eastern.mark(_world("CN"), _court(shops, 45.0)) == 0
    assert eastern.mark(_world("CN"), _court(["东门", "西门", "书楼", "兰亭"], 45.0)) == 0  # gates and pavilions, and no hall that they lead to
    assert eastern.mark(_world("FR"), _court(["太和殿", "中和殿", "保和殿", "太和门"], 45.0)) == 0


def test_a_gallery_round_a_court_is_as_high_as_it_is_deep():
    ring = shapely.box(0, 0, 60, 80).difference(shapely.box(8, 8, 52, 72))
    assert not eastern.oblong(ring) and 6 < eastern.rise(ring) < 10
