"""How tall a wood is, read off the line it draws against the sky."""

import math
from types import SimpleNamespace

import numpy as np
import shapely

from photocopy import parts, treetops
from photocopy.camera import Camera


def wood(tall, seed=2):
    """A wood on level ground, 150 to 260 m to the north: x, y, z, height, crown radius."""
    r = np.random.default_rng(seed)
    x, z = r.uniform(-260, 260, 3000), -r.uniform(150, 260, 3000)
    h = tall * r.uniform(.75, 1.05, 3000)
    return np.column_stack([x, np.zeros(3000), z, h, .16 * h]).astype(np.float32)


def shot(trees, under=parts.TREE):
    """What a photo taken at the middle shows of it, and what is what there."""
    c = Camera(600, 400, 0.0, 1.7, 0.0, 0.0, 4.0, 0.0, 520.0)
    kind = np.full((400, 600), parts.SKY, np.uint8)
    foot = int(c.project(np.array([[0, 0, -150.0]]))[0][0, 1])
    px, _ = c.project(np.column_stack([trees[:, 0], trees[:, 1] + trees[:, 3], trees[:, 2]]))
    wide = np.maximum(c.f * trees[:, 4] / np.hypot(trees[:, 0], trees[:, 2]), 1)
    for (x, y), r in zip(px, wide):
        kind[max(int(y), 0):foot, max(int(x - r), 0):max(int(x + r) + 1, 0)] = under
    kind[foot:] = parts.GRASS
    return dict(camera=c, above=kind == parts.SKY, free=np.full((400, 600), 1e-4, np.float32)), kind


def test_a_wood_grows_until_it_touches_the_line_the_photo_has():
    true = wood(28)
    u, kind = shot(true)
    low = true.copy()
    low[:, 3:5] *= .4
    by = treetops.grown(u, low, kind)
    mid = np.abs(low[:, 0]) < 80
    assert 2.1 < np.median(by[mid]) < 2.8
    assert .9 < np.median(treetops.grown(u, true, kind)[mid]) < 1.1


def test_a_house_on_the_skyline_says_nothing_of_trees():
    u, kind = shot(wood(28), parts.HOUSE)
    assert treetops.grown(u, wood(12), kind) is None


def test_what_two_photos_say_is_not_added_up():
    T = wood(10)
    by = np.full(len(T), 2.0, np.float32)
    w = SimpleNamespace(data=dict(gone=dict(a=dict(tops=by), b=dict(tops=by ** .5), c=dict())))
    out = treetops.lay(w, T)
    assert np.allclose(out[:, 3], 2 * T[:, 3]) and (out[:, 4] > T[:, 4]).all() and (out[:, 4] < 2 * T[:, 4]).all()
    assert treetops.lay(SimpleNamespace(data=dict(gone={})), T) is T


def test_no_trunk_stands_in_a_house():
    from photocopy import trees
    house = shapely.box(0, 0, 10, 10).difference(shapely.box(4, 4, 7, 7))
    #             in its wall, deep inside, leaning on it, in its yard, well clear, stepping into the road, a wood
    T = np.array([[9.5, 5, 9, 3], [2, 2, 9, 3], [10.2, 2, 9, 3], [5.5, 5.5, 9, 3], [14, 5, 9, 3], [5, .2, 9, 3], [9.5, 8, 9, 3]], np.float32)
    alone = np.array([1, 1, 1, 1, 1, 1, 0], bool)
    out = trees.off_walls(T, alone, [house], [(shapely.LineString([(-20, -2), (30, -2)]), 2)])
    assert list(out[:, 3] > 0) == [True, False, True, True, True, False, True]
    d = shapely.distance(house, shapely.points(out[:, 0].astype(float), out[:, 1].astype(float)))
    assert (d[[0, 2, 3, 4]] > .6).all() and (out[[3, 4, 6]] == T[[3, 4, 6]]).all()
