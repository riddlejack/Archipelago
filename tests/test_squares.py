"""Squares are laid whole, level with the pavement beside them, and their courses run with the longest front."""
import math
from types import SimpleNamespace

import numpy as np
import shapely

from photocopy import squares


def _town(turn=.3):
    c, s = math.cos(turn), math.sin(turn)
    spin = lambda q: shapely.transform(q, lambda p: p @ np.array([[c, s], [-s, c]]))
    square = spin(shapely.Point(0, 0).buffer(20))
    house, small = spin(shapely.box(-15, -34, 25, -19)), spin(shapely.box(19, -5, 30, 4))
    return SimpleNamespace(square=square, houses=[house, small])


def _world(t):
    f = SimpleNamespace(geom=t.square, props={"class": "plaza"})
    kerb = np.zeros((1, 11), np.float32)
    kerb[0, :2], kerb[0, 10] = (0, 21), .14
    notes = []
    return SimpleNamespace(data={"near": {"land_use": [f]}, "kerbs": kerb, "laid": []}, note=lambda *a: notes.append(a))


def test_a_square_is_covered_once_and_runs_with_its_longest_front():
    t = _town()
    w, plan = _world(t), SimpleNamespace(asphalt=shapely.box(-50, 17, 50, 30), houses=t.houses, box=shapely.box(-100, -100, 100, 100))
    found = squares.find(w, plan, {}, lambda place: 3)
    squares.lay(w, t.houses, found, lambda *_: (.1, .1, .1), .14)
    p, i = w.data["squares"]
    a, b, c = (p[i[k::3], :2].astype(float) for k in range(3))
    turn = (b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (b[:, 1] - a[:, 1]) * (c[:, 0] - a[:, 0])
    want = t.square.difference(plan.asphalt).difference(shapely.union_all(t.houses).buffer(-.15)).area
    assert (turn < 1e-9).all() and abs(-turn.sum() / 2 - want) < .02 * want
    way, _ = squares.heading(found[0][0], (shapely.STRtree(np.asarray(t.houses, object)), np.asarray(t.houses, object)))
    assert abs(math.remainder(way - .3, math.pi)) < .02
    # it rises to the kerb beside the street and lies low far from it
    assert p[np.argmin(np.hypot(p[:, 0], p[:, 1] - 21)), 2] > .13 and p[np.argmin(p[:, 1]), 2] < .02


def test_a_terrace_the_map_forgot_is_traced_and_its_weeds_are_pulled():
    from photocopy import surface
    from photocopy.raster import Grid
    grid = Grid(64, 256, 0, 0)
    x, z = grid.centres()
    k = np.where((abs(x) < 20) & (abs(z) < 12), surface.PAVING, surface.GRASS).astype(np.uint8)
    k[(x - 5) ** 2 + z ** 2 < 9] = surface.GRASS
    w = SimpleNamespace(data={"near": {}, "paved": [shapely.box(-20, 8, 20, 12)]})
    k, left = squares.rest(w, k, grid)
    assert k[(x - 5) ** 2 + z ** 2 < 4].min() == surface.PAVING and k[abs(x) > 30].max() == surface.GRASS
    assert len(left) == 1 and abs(left[0].area - 40 * 20) < 90
