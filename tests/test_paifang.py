"""Paifang: which names are one, where one goes that the map has as a point, and that traffic passes under it."""
from types import SimpleNamespace as NS

import numpy as np
import pytest
import shapely

from photocopy import buildings as B
from photocopy import paifang
from photocopy.raster import Grid


@pytest.mark.parametrize("name, yes", [("Chinatown Gate", True), ("Friendship Archway", True), ("China Trade Gate", True), ("Zenrin-mon Gate (善隣門)", True), ("Chinatown Friendship Gate", True), ("Dragon Gate Restaurant", False),
                                       ("Golden Gate Cake Shop", False), ("Chinatown Gate Hotel", False), ("Friendship House", False)])
def test_what_is_a_paifang(name, yes):
    assert paifang.known({"name": name}, 50, 0) is yes


@pytest.mark.parametrize("W, D, H", [(12.5, 4.2, None), (22, 3.2, 14), (5, 2, None)])
@pytest.mark.parametrize("near", [True, False])
def test_it_stands_on_its_posts_and_leaves_the_way_free(W, D, H, near):
    M = B.Mesh()
    j = NS(poly=shapely.box(-W / 2, -D / 2, W / 2, D / 2), ground=5.0, base=5.0, height=H, near=near, seed=4, tags=dict(height=H, name="x"))
    top, *_ = paifang.raise_gate(j, M, None, np.random.default_rng(2))
    P, N, T = np.array(M.P), np.array(M.N), np.array(M.T).reshape(-1, 3)
    assert np.isfinite(P).all() and np.allclose(np.linalg.norm(N, axis=1), 1, atol=2e-2) and len(T) < 25000
    n = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    assert ((n * N[T].mean(1)).sum(1) > -1e-6).mean() > .99  # every face looks the way its light says
    assert abs(P[:, 1].max() - top) < .25 * (top - 5) and abs(P[:, 0]).max() < W / 2 * 1.25
    middle = P[abs(P[:, 0]) < W * .12]
    assert middle[:, 1].min() > 5 + min(3.0, .4 * (top - 5))


def test_a_named_point_becomes_a_gate_across_its_street():
    road = NS(geom=shapely.LineString([(0, -60), (0, 60)]), name="Gerrard Street", props={"id": "r", "subtype": "road", "class": "residential"})
    spot = lambda name, x, y: NS(geom=shapely.Point(x, y), name=name, props={"id": name})
    w = NS(grids=[Grid(512, 1024)], data=dict(near=dict(segment=[road], infrastructure=[], place=[spot("Chinatown Gate", 4, 10), spot("Dragon Gate", 2, -40), spot("Chinatown Arch", 4, 14)])))
    house = ({"name": "", "subtype": None}, shapely.box(7, -50, 20, 50))
    (shape, props), = paifang.find(w, [house])
    x0, y0, x1, y1 = shape.bounds
    assert x1 < 7 and x1 - x0 > 7 and y1 - y0 < 3 and abs((y0 + y1) / 2 - 10) < .1
