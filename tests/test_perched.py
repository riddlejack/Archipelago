"""Bushes on a wall of rock that no picture from above shows."""
from types import SimpleNamespace

import numpy as np

from photocopy import cliffs, trees
from photocopy.raster import Grid


def test_bushes_hold_on_in_the_face_of_the_rock_and_most_toward_its_brink():
    g = Grid(64, 128)
    X, Y = np.meshgrid(np.arange(-40, 40.1, .5), np.arange(0, 30.1, .5))
    p = np.column_stack([X.ravel(), Y.ravel(), np.full(X.size, 5.0)]).astype(np.float32)
    N = np.tile([0, .05, 1.0], (len(p), 1))
    N[(p[:, 1] > 8) & (p[:, 1] < 10)] = 0, 1, .2
    c, r = X.shape[1], X.shape[0]
    i = (np.arange(r - 1)[:, None] * c + np.arange(c - 1)).ravel()
    Q = np.column_stack([i, i + 1, i + 1 + c, i + c])
    T = np.zeros((40, 12), np.float32)
    T[:, 5], T[:, 3] = trees.SHRUB, 2
    hangs = np.stack([np.full((32, 32), v, np.float32) for v in (30, 0, 1)])
    w = SimpleNamespace(grids=[g], data=dict(trees=T, cliffs=[(p, N, None, None, Q)], hangs=hangs))
    got = cliffs.perched(w)
    assert 60 < len(got) < 1200 and (abs(got[:, 2] - 5) < 1).all() and (got[:, 5] == trees.SHRUB).all()
    assert (got[:, 9] == trees.HELD).all()  # the viewer leaves them at the height they were given
    y = got[:, 1] + .4 * got[:, 3]
    to_a_metre = lambda lo, hi: ((y > lo) & (y < hi)).sum() / (hi - lo)
    assert to_a_metre(21, 29) > 4 * max(to_a_metre(1, 7), .5)
    assert to_a_metre(8, 10.5) > 1.2 * max(to_a_metre(4, 7), .5)
    hangs[2] = 0
    assert cliffs.perched(w) is None


def test_dry_grass_comes_down_over_the_brink_and_leaves_the_foot_bare():
    g = Grid(64, 128)
    X, Y = np.meshgrid(np.arange(-40, 40.1, .5), np.arange(0, 30.1, .5))
    p, N = np.column_stack([X.ravel(), Y.ravel(), np.full(X.size, 5.0)]), np.tile([0, .3, 1.0], (X.size, 1))
    w = SimpleNamespace(grids=[g], data=dict(hangs=np.stack([np.full((32, 32), v, np.float32) for v in (30, 0, 1)])))
    m = cliffs.matted(w, p, N)
    assert .6 < m[p[:, 1] > 26].mean() < .97 and m[p[:, 1] < 13].mean() < .05
    middle = m[abs(p[:, 1] - 21) < 2]
    assert middle.min() == 0 and middle.max() > .8  # it ends along a ragged line
    N[:, 1] = -.4
    assert cliffs.matted(w, p, N).max() < .7 * m.max()  # hardly any under an overhang
