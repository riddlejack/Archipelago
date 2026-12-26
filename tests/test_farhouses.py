"""The houses of a great city that have no front of their own (photocopy/farhouses.py)."""
from types import SimpleNamespace

import numpy as np
import shapely
from shapely import affinity

from photocopy import buildings, farhouses as fh
from photocopy.raster import Grid
from photocopy.sources.overture import Feature


class Writer:
    def bin(self, name, a, land=0):
        self.a = a
        return name


class World:
    def __init__(self, rest, mesh):
        self.data = dict(unraised=rest, buildings=mesh)

    def height(self, x, z):
        return np.full(np.shape(x), 12.0)

    def note(self, *a):
        pass


def house(x, z, long=12.0, deep=8.0, turn=0.0):
    return affinity.rotate(shapely.box(x - long / 2, z - deep / 2, x + long / 2, z + deep / 2), turn)


def town(n=30):
    facts = np.zeros((2, 72), np.float32)
    facts[0, :8] = [.5, .3, .2, 17, .1, .1, .1, fh.fa.FELT]
    facts[1, :8] = [.6, .6, .6, 18, .3, .1, .05, fh.fa.TILE]
    spans = [["block", 0, 3, 0., 12., 0., 40., 52., 30.], ["cottage", 0, 3, 90., 12., 0., 100., 19., 8.]]
    rest = [(dict(id=f"{i}-{j}", height=7.0), house(600 + 20 * i, 600 + 20 * j, turn=30)) for i in range(n) for j in range(n)]
    return World(rest + [(dict(id="shed", height=2.6), house(900, 300, 3, 3))], dict(facts=facts, spans=spans))


def test_every_house_left_out_is_told():
    w, W = town(), Writer()
    d = fh.told(w, W)
    q = W.a.astype(float)
    assert d["n"] == len(q) == 900  # and no shed
    assert np.allclose(q[:, 4] * d["fine"], 12, atol=.1) and np.allclose(q[:, 5] * d["fine"], 8, atol=.1)
    assert np.allclose(q[:, 6] / 65535 * 180, 30, atol=.5)
    assert np.allclose(q[:, 2] * d["fine"] + d["base"], 12, atol=.1)
    x = q[:, 0] * d["step"] - 32768 * d["step"]
    assert abs(x.min() - 600) < .3 and abs(x.max() - 1180) < .3


def test_cells_hold_each_house_once():
    w, W = town(60), Writer()
    d = fh.told(w, W)
    assert sum(c[3] for c in d["cells"]) == d["n"]
    x, z = (W.a[:, k] * d["step"] - 32768 * d["step"] for k in (0, 1))
    for i, j, first, n, lo, hi in d["cells"]:
        assert (np.floor(x[first:first + n] / d["cell"]) == i).mean() > .99 and (np.floor(z[first:first + n] / d["cell"]) == j).mean() > .99
        assert lo <= 12 and hi >= 19


def test_a_cottage_looks_like_the_cottage():
    """Not like the block that stands nearer: a town would mix its towers with its houses."""
    size, high = np.full(4, 90.), np.full(4, 7.)
    was, fh.KIN = fh.KIN, 1
    try:
        wall, _, slopes = fh._looks(town(8).data["buildings"], np.full((4, 2), 30.), size, high, np.random.default_rng(1))
    finally:
        fh.KIN = was
    assert slopes.all() and np.allclose(wall, .6)


def test_a_village_has_none():
    assert fh.told(town(3), Writer()) is None


def test_every_wing_of_a_building_in_several_pieces_stands_far_off_too():
    wings = shapely.MultiPolygon([shapely.box(-600, -400, -560, -300), shapely.box(-400, -600, -300, -560)])
    palace = Feature(wings, {"id": "palace", "height": 30.0, "has_parts": True})
    parts = [Feature(shapely.box(-600, -400, -590, -390), {"id": "a", "building_id": "palace", "height": 32.0}),
             Feature(shapely.box(-310, -601, -300, -590), {"id": "b", "building_id": "palace", "height": 32.0})]
    house = Feature(shapely.box(700, 0, 712, 10), {"id": "house"})
    w = SimpleNamespace(grids=[Grid(512, 1024, 0, 0)], data={"near": {"building": [palace]}, "mid": {"building": [palace, house], "building_part": parts}})
    found = buildings._footprints(w)
    assert sorted(p["id"] for p, *_ in found) == ["house", "palace", "palace"]
    of = {round(g.centroid.x): [q["id"] for q, _ in p.get("parts", [])] for p, g, _ in found if p["id"] == "palace"}
    assert set(of) == {-580, -350}
    assert all(len(v) <= 1 for v in of.values()) and sorted(sum(of.values(), [])) in ([], ["a", "b"])
