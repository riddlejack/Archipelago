"""Tibet's palaces and monasteries (dzong.py): one outline over a hillside, raised in blocks."""
import numpy as np
import shapely
from types import SimpleNamespace as NS

from photocopy import buildings, dzong, eastern


class W:
    place, frame = {"cc": "CN", "rc": "CN-XZ"}, NS(lat=29.65, lon=91.12)

    def __init__(self):
        self.data, self.said = {}, []

    def height(self, x, z, *_):
        return 40 - .7 * np.maximum(np.atleast_1d(np.asarray(z, float)), 0)  # level behind, and falling to the south

    def note(self, *a):
        self.said.append(a)


def raised(poly=shapely.box(-120, -30, 120, 60), name="布达拉宫 ཕོ་བྲང་པོ་ཏ་ལ།"):
    w = W()
    raw = [({"id": "house", "name": None}, shapely.box(200, 0, 210, 10), True), ({"id": "p", "name": name}, poly, True)]
    return w, raw, dzong.mark(w, raw)


def test_one_outline_becomes_blocks_that_follow_the_slope():
    w, raw, n = raised()
    stairs = [r for r in raw if "leg" in r[0].get("eastern", {})]
    blocks = [r for r in raw if r[0].get("eastern") and "leg" not in r[0]["eastern"]]
    assert len(stairs) == 4 and all(r[1].centroid.y > 45 and r[0]["eastern"]["leg"]["y1"] > r[0]["eastern"]["leg"]["y0"] + 4 for r in stairs), "the great stairs climb before its face"
    assert n == 1 and len(blocks) > 12 and raw[0][0]["id"] == "house" and w.said
    assert abs(shapely.union_all([r[1] for r in blocks]).area - 240 * 90) < 300 and sum(r[1].area for r in blocks) < 240 * 90 * 1.01
    top = lambda r: r[0]["stands"] + r[0]["height"]
    back, front = [r for r in blocks if r[1].centroid.y < 0], [r for r in blocks if r[1].centroid.y > 40]
    assert min(map(top, back)) > max(map(top, front)) + 5, "the front ones stand lower on the hill"
    assert all(r[0]["stands"] <= 40 - .7 * max(r[1].bounds[3], 0) + .5 for r in blocks), "and each of them reaches the ground at its foot"
    red = [r for r in blocks if r[0]["eastern"]["red"]]
    x0, _, x1, _ = red[0][1].bounds
    assert len(red) == 1 and 60 < x1 - x0 < 90 and top(red[0]) > max(map(top, (r for r in blocks if r is not red[0]))) + 10, "one red palace, broad and over all of them"
    assert 1 <= len(red) < len(blocks) / 3 and all(abs(r[1].centroid.x) < 80 for r in red) and sum(r[0]["id"] == "p" for r in blocks) == 1


def test_the_great_stairs_lie_on_the_hill_and_end_at_a_door():
    """The reviewers saw sealed boxes that hung off the rock and led nowhere."""
    w, raw, _ = raised()
    legs = [r[0]["eastern"]["leg"] for r in raw if "leg" in r[0].get("eastern", {})]
    for low, high in zip(legs[::2], legs[1::2]):
        assert low["door"] is None and high["door"] is not None and abs(low["y1"] - high["y0"]) < .01
        for t in (low, high):
            mid = [t["a"] + (t["b"] - t["a"]) * f + t["n"] * 3.5 for f in np.linspace(.1, .9, 9)]
            over = np.interp(np.linspace(.1, .9, 9), np.linspace(0, 1, len(t["up"])), t["up"]) - w.height(*np.array(mid).T)
            assert (over > .3).all() and (over < 7).all() and (np.diff(t["up"]) >= 0).all()
    red = next(r[1] for r in raw if r[0].get("eastern", {}).get("red"))
    south = {round(float(z), 1) for (_, z), (_, z1) in zip(red.exterior.coords, red.exterior.coords[1:]) if abs(z - z1) < .01 and z > 0}
    assert len(south) == 3, "its face stands in three depths"


def test_only_there_and_only_such_houses():
    assert raised(name="布达拉宫酒店")[2] == 0 and raised(name="拉萨百货大楼")[2] == 0
    w = W()
    w.place, w.frame = {"cc": "CN", "rc": "CN-BJ"}, NS(lat=39.9, lon=116.4)
    assert dzong.mark(w, [({"id": "p", "name": "乾清宫"}, shapely.box(0, 0, 60, 40), True)]) == 0


def test_a_wall_leans_inward_only_where_it_looks_out():
    P = np.array([(0, 0), (0, 10), (10, 10), (10, 0)], float)
    if (np.array([-(P[1] - P[0])[1], (P[1] - P[0])[0]]) @ (P.mean(0) - P[0])) > 0:
        P = P[::-1]
    Q = dzong._drawn_in(P, np.array([1.0, 0, 0, 0]))
    assert abs(shapely.Polygon(Q).area - 90) < 1e-6 and shapely.Polygon(P).buffer(1e-6).contains(shapely.Polygon(Q))


def test_a_japanese_keep_stands_on_a_foot_of_stone():
    """The shader draws rough stone below a house's own ground, and houses are raised in other processes: what one of them writes on its job is lost."""
    from photocopy import facades as fa
    from photocopy import tenshu
    from photocopy.buildings import Job, build_one, record
    p = {"height": 47.0, "eastern": {"walls": ("#f1efe9",), "posts": "#4b392b", "stone": "#a29a8a", "roof": ("#7e8384",), "great": True, "keep": True, "height": 47.0}}
    j = Job(shapely.box(-13, -10, 13, 10), 0., 0., 47., 0, None, None, fa.settle(fa.FAMILIES["shed"], 7), 7, True, p)
    colour = {k: (0.5, 0.5, 0.5) for k in ("wall", "roof", "trim", "sash", "accent", "infill")} | {"skin": 18, "roof_skin": 20, "cover": 0, "boards": 0}
    f = record(j.family, j, colour, 47.0, False, False, False, np.random.default_rng(1))
    assert 13 < f[32] < 16 and f[34] == 0 and abs(f[32] - tenshu.stone(j)) < .01
    build_one(j)
    assert j.ground == 0
