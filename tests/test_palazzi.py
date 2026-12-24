"""The palace fronts of Venice (photocopy/palazzi.py)."""
import types

import numpy as np
import shapely

from photocopy import buildings, ornament, palazzi


def one(L, H, seed):
    M, broad = buildings.Mesh(), shapely.box(-60, 0, 60, 60)
    j = types.SimpleNamespace(tags=dict(palazzo=(broad, 0.0)), seed=seed, near=True)
    assert palazzi.looks(j, (0.0, 0.0), (1.0, 0.0), L) and not palazzi.looks(j, (L, 0.0), (-1.0, 0.0), L)
    palazzi.front(M, j, (0.0, 0.0), (1.0, 0.0), L, -1.5, [H, H], [0, 1], .9)
    return M


def test_every_size_and_age_stands():
    for L in (6, 9, 14, 24):
        for H in (9, 12, 17, 22):
            for seed in range(4):
                M = one(L, H, seed)
                P = np.array(M.P, float)
                assert np.isfinite(P).all() and 300 < len(M.T) < 30000
                assert P[:, 1].max() < H + .4 and P[:, 0].min() > -1.2 and P[:, 0].max() < L + 1.2


def test_the_flame_arch_is_closed_and_narrows_to_its_tip():
    q = ornament.arc(1.0, 0.0, 3.0, 4, 8)
    x, y = np.array(q).T
    assert np.isclose(y.max(), 3) and np.isclose(x[y.argmax()], 0) and np.allclose(sorted(x), sorted(-x))


def test_a_chimney_widens_upward():
    M = buildings.Mesh()
    palazzi.chimney(M, (0.0, 0.0), 10.0, (1.0, 0.0), np.random.default_rng(2))
    P = np.array(M.P, float)
    wide = lambda a, b: np.hypot(P[:, 0], P[:, 2])[(P[:, 1] > a) & (P[:, 1] < b)].max()
    top = P[:, 1].max()
    assert 12 < top < 13.6 and wide(top - .5, top) > 1.3 * wide(8.9, 10.5)
