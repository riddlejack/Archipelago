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
