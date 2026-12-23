"""Triumphal arches: which buildings are one, and that you can walk through."""
from types import SimpleNamespace as NS

import numpy as np
import pytest
import shapely

from photocopy import arches
from photocopy import buildings as B


@pytest.mark.parametrize("name, area, yes", [("Washington Square Arch", 134, True), ("Arc de Triomphe de l'Étoile", 990, True), ("Arco di Costantino", 190, True), ("凯旋门", 300, True), ("Siegestor", 280, True), ("Wellington Arch", 260, True),
                                             ("Arch Street Shop", 200, False), ("Marble Arch Hotel", 900, False), ("Manhattan Bridge", 500, False), ("Archway House", 300, False), ("Victory Arch", 5000, False)])
def test_what_is_a_triumphal_arch(name, area, yes):
    assert arches.known({"name": name}, area, 20) is yes


@pytest.mark.parametrize("W, D, H, ways", [(17.5, 7.6, 20.5, 1), (45, 22, 50, 1), (25.7, 7.4, 21, 3)])
def test_the_way_through_is_open_and_the_stone_is_whole(W, D, H, ways):
    M = B.Mesh()
    j = NS(poly=shapely.box(-W / 2, -D / 2, W / 2, D / 2), ground=5.0, base=5.0, height=H, near=True, seed=4, tags=dict(height=H, name="Arch of Titus"))
    top, *_ = arches.raise_arch(j, M, None, np.random.default_rng(2))
    P, N, T = np.array(M.P), np.array(M.N), np.array(M.T).reshape(-1, 3)
    assert top == 5 + H and np.isfinite(P).all() and np.allclose(np.linalg.norm(N, axis=1), 1, atol=2e-2)
    a, b, c = P[T[:, 0]], P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]

    def struck(x, y):  # does anything cross the line through it from front to back?
        det = b[:, 0] * c[:, 1] - b[:, 1] * c[:, 0]
        ok = abs(det) > 1e-9
        px, py = x - a[ok, 0], y - a[ok, 1]
        u, v = (px * c[ok, 1] - py * c[ok, 0]) / det[ok], (b[ok, 0] * py - b[ok, 1] * px) / det[ok]
        return bool(((u >= 0) & (v >= 0) & (u + v <= 1)).any())
    assert not struck(0.03, 7) and struck(0.03, 5 + H * .8) and struck(W * .25, 7 if ways == 1 else 5 + H * .45)
    assert struck(W * .335, 7) is (ways == 1)
