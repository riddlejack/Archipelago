"""Rock that a laser survey's keepers filed with the trees."""

from types import SimpleNamespace

import numpy as np
from scipy import ndimage

from photocopy import fins

N = 200


def _scan():
    """A bare slope with a wall of rock 6 m thick and 25 high, a pine that lets light through, and a shed with a flat roof. The ground was filled in under all of them."""
    r, c = np.mgrid[:N, :N]
    ground = (.1 * r).astype(np.float32)
    hit, top = np.ones((N, N), bool), ground.copy()
    fin = (np.abs(c - 60 - .2 * r) < 4) & (r > 20) & (r < 160)
    top[fin] += (25 + 4 * np.sin(r / 2.0) + 3 * np.cos(c))[fin]
    pine = np.hypot(r - 40, c - 140) < 5
    top[pine] += (14 - 2 * np.hypot(r - 40, c - 140))[pine]
    shed = (np.abs(r - 120) < 9) & (np.abs(c - 150) < 9)
    top[shed] = ground[120, 150] + 5
    hit[fin | shed] = False
    hit[pine] = np.random.default_rng(1).random(pine.sum()) < .3
    s = SimpleNamespace(ground=ground, surface=top, measured=ndimage.binary_dilation(hit, iterations=2), veg=np.where(fin | pine, .8, 0), roof=np.zeros((N, N)))
    return s, fin, pine, shed


def test_a_wall_of_rock_is_ground_and_a_pine_or_a_shed_is_not():
    s, fin, pine, shed = _scan()
    was = s.ground.copy()
    m = fins.stand(s, np.full((N, N), 60, np.uint8), 1.0)
    assert m[fin].mean() > .95 and not m[pine].any() and not m[shed].any()
    fins.raise_(s, m)
    assert np.median((s.ground - was)[fin]) > 18 and np.allclose(s.ground[~m], was[~m])
    assert (s.surface - s.ground)[m].max() < 5 and s.veg[m].max() == 0 and s.measured[fin].mean() > .95


def test_a_dark_wood_is_no_rock():
    s, *_ = _scan()
    assert fins.stand(s, np.full((N, N), 10, np.uint8), 1.0) is None
    assert fins.stand(s, None, 1.0) is None and fins.stand(s, np.full((N, N), 60, np.uint8), 8.0) is None


def test_a_tower_built_after_the_satellite_passed_is_no_rock():
    s, fin, *_ = _scan()
    cover = np.full((N, N), 50, np.uint8)
    cover[15:165, 45:110] = 60  # a cleared site in the middle of a city
    assert fins.stand(s, cover, 1.0) is None
    cover[:] = 60
    cover[:40, 160:] = 50  # a lodge by the rocks
    assert fins.stand(s, cover, 1.0)[fin].mean() > .95
