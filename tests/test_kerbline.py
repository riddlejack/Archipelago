"""Kerbs run true to a string whatever the ground beside them does."""
from types import SimpleNamespace

import numpy as np

from photocopy import kerbline
from photocopy.raster import Grid


def world(ground, bridges=()):
    """A street eight metres broad from west to east, a kerb on either side."""
    g = Grid(60, 120)
    x, z = g.centres()
    rows, runs, n = [], [], 0
    for side in (-1, 1):
        a = np.arange(-50, 50.1, .8)
        k = np.zeros((len(a), 12))
        k[:, 0], k[:, 1], k[:, 3], k[:, 4], k[:, 5], k[:, 10] = a, 4 * side, side, 2.5, .12, .12
        rows.append(k), runs.append([n, len(a), 1])
        n += len(a)
    w = SimpleNamespace(grids=[g], ground=[ground(x, z).astype(np.float32)], data=dict(kerbs=np.concatenate(rows).astype(np.float32), kerb_runs=runs, bridges=list(bridges)))
    w.height = lambda x, z: g.sample(w.ground[0], np.atleast_1d(x), np.atleast_1d(z))
    return w


def waves(w, side):
    a = np.arange(-44, 44, .5)
    y = w.height(a, np.full(len(a), 3.8 * side))
    return np.abs(y - kerbline.string(y, .5)).max()


def hill(x, z):
    return .12 * x + .0008 * x * x


def test_lumps_are_taken_out_and_the_hill_stays():
    w = world(lambda x, z: hill(x, z) + .3 * np.exp(-((x - 10) ** 2 + (z - 5) ** 2) / 5) - .25 * np.exp(-((x + 15) ** 2 + (z + 4) ** 2) / 4))
    was = w.ground[0].copy()
    assert waves(w, 1) > .1 and waves(w, -1) > .1
    kerbline.true(w)
    assert waves(w, 1) < .04 and waves(w, -1) < .04
    a = np.arange(-40, 41, 5.)
    assert np.abs(w.height(a, np.full(len(a), 3.8)) - hill(a, 0)).max() < .1
    x, z = w.grids[0].centres()
    assert (w.ground[0] == was)[np.abs(np.abs(z) - 4) > 4].all()  # nothing but the kerbs' own ground


def test_a_wall_beside_it_stands():
    w = world(lambda x, z: hill(x, z) + np.where((z > 5.6) & (x > 0), 2.5, 0))
    kerbline.true(w)
    x, z = w.grids[0].centres()
    up = (z > 6) & (z < 9) & (x > 3) & (x < 40)
    assert np.abs(w.ground[0] - hill(x, z) - 2.5)[up].max() < .05


def test_the_ground_that_meets_a_deck_is_left():
    lump = lambda x, z: hill(x, z) + .3 * np.exp(-((x - 46) ** 2 + (z - 4) ** 2) / 5)
    deck = SimpleNamespace(c=np.array([[47., 0], [80, 0]]), half=np.array([4., 4.]))
    w = world(lump, [deck])
    was = w.ground[0].copy()
    kerbline.true(w)
    x, z = w.grids[0].centres()
    assert (w.ground[0] == was)[(x > 45.5) & (x < 49)].all()


def test_a_kerb_ends_at_a_wall_across_the_street():
    w = world(lambda x, z: hill(x, z) - np.where((x > 10.5) & (z > 0), 5, 0))
    kerbline.true(w)
    kerbline.parted(w)
    k, runs = w.data["kerbs"], w.data["kerb_runs"]
    assert len(runs) == 3 and sum(r[1] for r in runs) == len(k) > 245
    assert [r[0] for r in runs] == list(np.cumsum([0] + [r[1] for r in runs])[:-1])
    for r in runs:
        assert np.abs(np.diff(w.height(*k[r[0]:r[0] + r[1], :2].T.astype(float)))).max() < 1.5


def test_a_wall_that_leans_over_three_points_ends_a_kerb_too():
    w = world(lambda x, z: hill(x, z) - np.where(z > 0, np.clip((x - 10) / .6, 0, 1) * 1.8, 0))
    k = w.data["kerbs"]
    first, count, *_ = w.data["kerb_runs"][0]
    p = k[first:first + count]
    x = np.r_[np.arange(p[0, 0], 9, 1), np.arange(9, 12, .25), np.arange(12, p[-1, 0], 1)]
    q = np.repeat(p[:1], len(x), 0)
    q[:, 0], q[:, 1] = x, 4
    w.data["kerbs"], w.data["kerb_runs"] = q, [[0, len(q), 0]]
    kerbline.parted(w)
    assert len(w.data["kerb_runs"]) == 2
    for a, n, _ in w.data["kerb_runs"]:
        assert np.abs(np.diff(w.height(*w.data["kerbs"][a:a + n, :2].T.astype(float)))).max() < .45


def test_no_kerb_lies_down_the_face_of_the_wall_its_street_runs_along():
    w = world(hill)
    k = w.data["kerbs"]
    first, count, *_ = w.data["kerb_runs"][0]
    q = np.repeat(k[first:first + 1], 60, 0)
    q[:, 0], q[:, 1], q[:, 2], q[:, 3] = np.arange(60) * .25, 4, 0, 1  # the street lies north of it
    w.height = lambda x, z: np.where(np.asarray(x) < 8, 0., -4 * np.clip(np.asarray(z) - 3, 0, 1))
    w.data["kerbs"], w.data["kerb_runs"] = q, [[0, len(q), 0]]
    kerbline.parted(w)
    assert len(w.data["kerb_runs"]) == 1 and w.data["kerb_runs"][0][1] == len(w.data["kerbs"]) and 7 < w.data["kerbs"][:, 0].max() < 8.3
