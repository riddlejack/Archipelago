"""A cliff laid flat: shape from points, colour from photos that each lie in their own way."""

import numpy as np
import pytest

from photocopy import rockface
from tests.test_cracks import shot


def curtain(cell=.1):
    return rockface.hang([(-20, 0), (20, 0)], cell, 0, 16, seaward=(0, 80))


def bump(x, y):
    return 1.5 * np.exp(-(x ** 2 + (y - 8) ** 2) / 20)


def test_points_become_a_shape():
    f = curtain()
    assert f.out[:, 1] == pytest.approx(np.ones(len(f.path)))
    rng = np.random.default_rng(0)
    x, y = rng.uniform(-20, 20, 400000), rng.uniform(0, 16, 400000)
    z = bump(x, y) + rng.normal(0, .05, x.size)
    z[::15] += rng.uniform(-4, 4, z[::15].size)
    f = rockface.mend(rockface.lay(f, np.stack([x, y, z], 1), np.full(x.size, .05)))
    X, Y = f.points()[..., 0], f.points()[..., 1]
    miss = (f.stand - bump(X, Y))[2:-2, 2:-2]
    assert np.isfinite(miss).mean() > .99 and np.nanpercentile(np.abs(miss), 90) < .12


def test_a_stack_is_a_ring_that_looks_outward():
    a = np.linspace(0, 2 * np.pi, 80, endpoint=False)
    f = rockface.hang(np.stack([10 + 6 * np.cos(a), 5 + 6 * np.sin(a)], 1), .2, 0, 10, ring=True, smooth=.5)
    assert ((f.path - [10, 5]) * f.out).sum(1).min() > 5.5


def rock(P):
    x, y = P[..., 0], P[..., 1]
    beds = .5 + .5 * np.sin(y * 2.1) * np.cos(y * .7)
    spot = .5 + .5 * np.sin(x * 3.1 + 2 * np.sin(y))
    return np.stack([.2 + .25 * beds + .06 * spot, .15 + .16 * beds + .06 * spot, .1 + .05 * beds + .05 * spot], -1).astype(np.float32)


def photo(f, eye, gain, power):
    """What an edited photo of the face looks like, in linear light."""
    s = shot("p", eye, (0, 8, 0), 900.0, (900, 600))
    v, u = np.indices((600, 900), float)
    d = np.stack([(u - s.cx) / s.f, (v - s.cy) / s.f, np.ones_like(u)], -1) @ s.R
    P = s.eye + d * (-s.eye[2] / d[..., 2])[..., None]
    return s, np.clip(np.array(gain) * rock(P) ** power, 0, 1).astype(np.float32)


def test_edited_photos_agree_on_the_rock():
    f = curtain()
    f.stand, f.error = np.zeros(f.shape, np.float32), np.full(f.shape, .02, np.float32)
    looks = [((-14, 9, 40), (1.5, 1.2, .8), 1.25), ((-5, 6, 45), (.7, .8, 1.1), .8), ((4, 12, 38), (1, 1, 1), 1.0), ((12, 7, 42), (1.3, .9, .7), 1.1), ((0, 15, 50), (.8, 1.1, 1.5), 1 / 1.1)]
    seen = [rockface.look(f, *photo(f, *q)) for q in looks]
    got, n, apart, _ = rockface.agree(seen)
    ok = n >= 4
    assert ok.mean() > .5 and np.median(apart[ok]) < .06
    r = np.log(got[ok] / rock(f.points())[ok])
    assert np.std(r - r.mean(0)) < .06  # the same rock but for one overall gain
    assert np.abs(r.mean(0)).max() < .25


def test_rock_behind_rock_is_not_seen():
    f = curtain()
    f.stand, f.error = np.zeros(f.shape, np.float32), np.full(f.shape, .02, np.float32)
    f.stand[:, 180:200] = 6  # a buttress
    s, im = photo(f, (-18, 8, 30), (1, 1, 1), 1)
    _, w = rockface.look(f, s, im)
    assert w[80, 100] > .2 and w[80, 206] == 0


def test_the_sea_is_not_rock():
    c = np.zeros((60, 80, 3), np.float32) + (.35, .25, .12)
    c[:20] = .25, .23, .19  # a bed of grey clay
    c[:, 70:] = .3, .45, .5
    wet = rockface.bluer(c, np.ones((60, 80), np.float32))
    assert wet[:, 72:].all() and not wet[:, :60].any()


def test_a_survey_gives_the_shape_where_photos_cannot():
    x = z = np.arange(-60, 60) + .5
    Z = np.broadcast_to(z[:, None], (120, 120))
    h = np.clip((10 - Z) * 4, 0, 60)  # a slope of four in one that looks toward +z
    f = rockface.hang([(-20, 5), (20, 5)], 1.0, 0, 70, seaward=(0, 80))
    f = rockface.drape(f, h, x, z, reach=30)
    assert np.isnan(f.stand[62:]).all()
    P = f.points()[10:50]
    assert np.abs((10 - P[..., 2]) * 4 - P[..., 1]).max() < .5
