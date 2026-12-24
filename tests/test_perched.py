"""Bushes on a wall of rock that no picture from above shows."""
from types import SimpleNamespace

import numpy as np

from photocopy import cliffs, trees
from photocopy.raster import Grid


def test_bushes_stand_on_the_face_of_the_rock_and_most_on_its_ledges():
    g = Grid(64, 128)
    X, Y = np.meshgrid(np.arange(-40, 40.1, .5), np.arange(0, 30.1, .5))
    p = np.column_stack([X.ravel(), Y.ravel(), np.full(X.size, 5.0)]).astype(np.float32)
    N = np.tile([0, .05, 1.0], (len(p), 1))
    N[(p[:, 1] > 20) & (p[:, 1] < 22)] = 0, 1, .2
    c, r = X.shape[1], X.shape[0]
    i = (np.arange(r - 1)[:, None] * c + np.arange(c - 1)).ravel()
    Q = np.column_stack([i, i + 1, i + 1 + c, i + c])
    T = np.zeros((40, 12), np.float32)
    T[:, 5], T[:, 3] = trees.SHRUB, 2
    w = SimpleNamespace(grids=[g], data=dict(trees=T, cliffs=[(p, N, None, None, Q)], hanging=np.full((128, 128), .2, np.float32)))
    got = cliffs.perched(w)
    assert 200 < len(got) < 900 and (abs(got[:, 2] - 5) < 1).all() and (got[:, 5] == trees.SHRUB).all()
    mid = got[:, 1] + .3 * got[:, 3]
    assert ((mid > 20) & (mid < 22.5)).sum() / 2.5 > 1.3 * ((mid > 5) & (mid < 15)).sum() / 10
    w.data["hanging"][:] = 0
    assert cliffs.perched(w) is None
