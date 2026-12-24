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


def test_a_block_with_one_point_of_the_survey_on_it_is_no_tent():
    from photocopy import cliffs
    h = np.zeros((60, 60), np.float32)
    h[:, 30:] = -30  # a brink
    h[20:26, 23:29] = 4  # a block, with a point of the next one on it
    h[22, 26] = 7
    h[40, 28] = 6
    new = cliffs.blunt(h, 1.0)
    assert new[22, 26] < 4.7 and new[40, 28] < 1 and (new[21:25, 24:28] > 3.5).all()
    assert (new[:, 50:] == h[:, 50:]).all()
    but = np.zeros(h.shape, bool)
    but[40, 28] = True
    assert cliffs.blunt(h, 1.0, but)[40, 28] == 6


def test_a_small_roof_over_a_heap_of_rock_is_left_out():
    import shapely
    from types import SimpleNamespace as NS
    from photocopy.buildings import _on_a_hump
    from photocopy.raster import Grid
    g = Grid(50, 100)
    x, z = g.centres()
    level, heap = np.zeros(x.shape, np.float32), np.clip(4 - np.hypot(x, z), 0, 4).astype(np.float32)
    roof, there = shapely.box(-4, -3, 4, 3), lambda h: NS(grids=[g], ground=[h])
    assert _on_a_hump(there(heap), {"class": "roof"}, roof)
    assert not _on_a_hump(there(level), {"class": "roof"}, roof)
    assert not _on_a_hump(there(heap), {"class": "house"}, roof)


def test_an_outline_that_gives_no_house_does_not_shift_its_neighbours():
    from photocopy.buildings import _renumbered
    pairs = [[0, 0, 1, 2, 2, 3], [0, 1, 2, 3, 0, 3]]
    assert _renumbered(pairs, list("abcd"), list("abcd")).tolist() == pairs
    assert _renumbered(pairs, list("abcd"), list("acd")).tolist() == [[0, 1, 1, 2], [0, 2, 0, 2]]
