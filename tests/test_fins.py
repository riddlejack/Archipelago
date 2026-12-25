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
    s = SimpleNamespace(ground=ground, surface=top, measured=ndimage.binary_dilation(hit, iterations=2), veg=np.where(fin | pine, .8, 0), roof=np.zeros((N, N)), low=np.where(fin | shed, top - .5, ground))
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


def test_a_blade_between_ground_that_was_seen_is_rock_by_its_lowest_returns():
    """Two cells thick, it lies wholly within the seam round ground that the laser saw; only that nothing came back from its foot tells."""
    r, c = np.mgrid[:N, :N]
    blade = (np.abs(c - 60) < 1) & (r > 20) & (r < 180) | (np.abs(c - 100) < 1.5) & (r > 20) & (r < 180)
    pines = (r % 20 < 3) & (c % 20 < 3) & (c > 120)
    ground = np.zeros((N, N), np.float32)
    top = np.where(blade, 20 + np.random.default_rng(1).normal(0, 2, (N, N)), np.where(pines, 9, 0)).astype(np.float32)
    s = SimpleNamespace(ground=ground, surface=top, measured=np.ones((N, N), bool), veg=ground, roof=ground, low=np.where(blade, top - .5, ground))
    cover = np.full((N, N), 60, np.uint8)
    m = fins.stand(s, cover, 2.0)
    assert m[blade].all() and not m[pines].any()
    s.low = None
    assert fins.stand(s, cover, 2.0) is None


def test_a_survey_that_says_one_metre_and_knows_ten_is_found_out():
    from photocopy.sources import dem
    rng, n, cell = np.random.default_rng(3), 500, 2.0
    rough = sum(ndimage.gaussian_filter(rng.normal(0, 1, (n, n)), s) * s**2.1 for s in (1, 2, 4, 8, 16)).astype(np.float32)
    r, c = np.mgrid[:n, :n]
    h = 1500 + 3 * rough + 120 * (np.hypot(r - 250, c - 250) < 60)
    old = ndimage.zoom(ndimage.gaussian_filter(h, 3)[2::5, 2::5], 5, order=3, grid_mode=True, mode="nearest")
    said = np.ones((n, n), np.float32)
    assert (dem.resampled(h.astype(np.float32), said, cell) == 1).all()
    assert (dem.resampled(old, said, cell)[150:350, 150:350] == 10).mean() > .95
    assert (dem.resampled(old, np.full((n, n), 30, np.float32), cell) == 30).all()
    dunes = 40 * np.sin(c * cell / 90) + 5 * np.sin(r * cell / 60)  # as smooth, and nowhere steep
    assert (dem.resampled(dunes.astype(np.float32), said, cell) == 1).all()
