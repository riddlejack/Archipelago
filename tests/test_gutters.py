"""The lines of flat stones that lead the rain away down an old town's lanes, and the grates in them."""
from types import SimpleNamespace

import numpy as np
import pytest
import shapely

from photocopy import paving


def town(broad, laid=paving.SETTS, cc="IT", aged=True, cross=False):
    lane = lambda c, a, b, W: (SimpleNamespace(geom=shapely.LineString(c)), laid, (.2, .19, .18), .3, .024, a, b, np.full(len(a), W / 2), np.full(len(a), W / 2), 1.5)
    s = np.arange(0, 90.1, 1.5)
    lanes = [lane([(0, 0), (0, 90)], np.column_stack([0 * s, s]), np.tile([1.0, 0], (len(s), 1)), broad)]
    if cross:
        lanes.append(lane([(-45, 45), (45, 45)], np.column_stack([s - 45, 0 * s + 45]), np.tile([0, -1.0], (len(s), 1)), broad))
    w = SimpleNamespace(place={"cc": cc}, data={"aged": aged, "lanes_laid": lanes, "kerbs": np.zeros((5, 12), np.float32), "kerb_runs": [[0, 5, laid]]})
    return w, paving.gutters(w)


def rows(w):
    return [(r[2], w.data["kerbs"][r[0]:r[0] + r[1]]) for r in w.data["kerb_runs"][1:]]


def test_a_narrow_lane_has_one_down_its_middle_and_grates_in_it():
    w, much = town(4)
    (kind, k), = rows(w)
    assert much == 1 and kind == paving.STONE and np.allclose(k[:, 0] + k[:, 4] / 2, 0) and k[0, 4] == pytest.approx(.3)
    assert (k[:, 8] == 8).all() and (k[:, 5] == k[:, 10]).all() and .036 < k[0, 5] < .087
    d = np.reshape(w.data["drains"], (-1, 4))
    assert 5 <= len(d) <= 9 and (np.diff(d[:, 1]) >= 10).all() and np.allclose(d[:, 0], 0)
    assert sum(r[1] for r in w.data["kerb_runs"]) == len(w.data["kerbs"])


def test_a_broad_one_has_two_and_walks_of_flags_behind_them():
    w, much = town(10)
    got = rows(w)
    assert much == 4 and sorted(round(float(k[0, 4]), 1) for _, k in got) == [.4, .4, 1.6, 1.6]
    for _, k in got:
        assert k[:, 0].min() > -4.5 and (k[:, 0] + k[:, 4]).max() < 4.5


def test_they_stop_where_another_lane_comes_in():
    w, much = town(4, cross=True)
    for _, k in rows(w):
        mid = k[:, :2] + k[:, 2:4] * k[:, 4:5] / 2
        assert not ((np.abs(mid[:, 0]) < 3) & (np.abs(mid[:, 1] - 45) < 3)).any()
    assert much == 4


@pytest.mark.parametrize("how", [dict(aged=False), dict(laid=paving.TAR), dict(laid=paving.SLABS), dict(laid=paving.COBBLES)])
def test_nowhere_else(how):
    w, much = town(4, **how)
    assert not much and len(w.data["kerbs"]) == 5 and "drains" not in w.data
