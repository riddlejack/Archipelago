"""An old roof that gives by a hand from end to end is still one roof."""
import numpy as np
import shapely

from photocopy import roofs


def seen(f):
    x, z = (q.ravel() for q in np.meshgrid(np.arange(-9, 9, .5), np.arange(-7, 7, .5)))
    return roofs.measured(shapely.box(-9, -7, 9, 7), x, z, f(x, z) + np.random.default_rng(0).normal(0, .1, len(x)), .5, 0.)


def test_a_sagging_ridge_is_laid_straight():
    b, = seen(lambda x, z: 14 - .4 * np.abs(z) + .25 * np.sin(x / 5) + .2 * np.sin(z / 2))
    assert b.kind == roofs.GABLE and len(b.planes) == 2


def test_two_roofs_a_metre_apart_stay_two():
    assert len(seen(lambda x, z: 14 - .4 * np.abs(z) + 1.2 * (x > 0))) == 2


def test_wings_at_one_height_share_a_roof():
    from photocopy.buildings import _one_roof
    a, b, tower = shapely.box(0, 0, 30, 12), shapely.box(30, 0, 42, 25), shapely.box(-6, 0, 0, 6)
    out = _one_roof([({"id": "b", "height": 15.5}, b), ({"id": "a", "height": 15.0}, a), ({"id": "t", "height": 26.0}, tower)])
    assert [q["id"] for q, _ in out] == ["a", "t"] and abs(out[0][1].area - a.area - b.area) < 1
    assert len(_one_roof([({"height": 15.0, "roof_shape": "gabled"}, a), ({"height": 15.0, "roof_shape": "dome"}, b)])) == 2
