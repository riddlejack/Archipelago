"""A cliff laid flat: shape from points, colour from photos that each lie in their own way."""

import numpy as np
import pytest
from scipy import ndimage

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


def test_a_hole_takes_the_surveys_shape_and_meets_the_rock():
    f = curtain()
    P = f.points(np.zeros(f.shape))
    true = np.sin(P[..., 0] / 6) + 1.5
    f.stand, f.error = true.astype(np.float32).copy(), np.full(f.shape, .05, np.float32)
    f.stand[60:100, 150:200] = np.nan
    f = rockface.bridge(f, true.astype(np.float32) - 1.0)  # a survey a metre off
    assert np.isfinite(f.stand).all() and np.abs(f.stand - true).max() < .15
    assert f.error[80, 175] > .3 and not f.data["direct"][80, 175]


def test_the_brow_of_the_lookout_hides_the_foot_of_the_cliff():
    f = curtain()
    f.stand = np.zeros(f.shape, np.float32)
    x = z = np.arange(-60, 101) + .5
    h = np.broadcast_to(np.where((z > 30) & (z < 40), 8.0, 0.0)[:, None], (161, 161))  # a bank 8 m high halfway
    hid = rockface.behind(f, np.array([0, 14.0, 70]), h, x, z)
    assert hid[:5, 200].all() and not hid[60:, 200].any()


def test_a_branch_and_an_evening_glow_are_not_the_rock():
    f = curtain()
    H, W = f.shape
    r = np.random.default_rng(3)
    rock = np.clip(.3 + .05 * ndimage.gaussian_filter(r.normal(size=(H, W)), 2) / .14, .1, .6)[..., None] * np.float32([1, .9, .8])
    seen = [(rock.astype(np.float32).copy(), np.ones((H, W), np.float32)) for _ in range(5)]
    seen[2][0][40:46, 50:250] = .02  # a branch
    glow = np.exp(-((np.arange(W) - 300) / 40.0) ** 2)[None, :, None] * np.float32([.8, .3, -.3])
    seen[4] = ((seen[4][0] * np.exp(glow)).astype(np.float32), seen[4][1])
    looks = rockface.agree(seen)[3]
    out, gone = rockface.steady(f, seen, looks, broad=20 * f.cell)
    assert (out[2][1][41:45, 60:240] == 0).mean() > .95 and gone[0] < .02
    left = np.abs(np.log(out[4][0] / rock))[:, 285:315][out[4][1][:, 285:315] > 0]
    assert left.mean() < .3 * np.abs(glow[0, 285:315]).mean()


def test_lumps_go_and_ledges_stay():
    f = curtain()
    H, W = f.shape
    r = np.random.default_rng(1)
    up = np.arange(H)[:, None] * f.cell
    true = .3 * ((up % 3) > 1.5) + 2.0 * (np.arange(W)[None] > W // 2)  # ledges, and one corner
    lumps = ndimage.gaussian_filter(r.normal(size=(H, W)), .25 / f.cell)
    f.stand = (true + .12 * lumps / lumps.std()).astype(np.float32)
    f.error = np.full((H, W), .1, np.float32)
    before = f.stand - true
    f = rockface.calm(f)
    after = f.stand - true
    inside = np.s_[10:-10, 10:-10]
    assert after[inside].std() < .66 * before[inside].std()
    assert np.median(f.stand[:, W // 2 + 5] - f.stand[:, W // 2 - 5]) > 1.8


def test_light_tells_a_ledge_from_a_stain():
    cell, H, W = .03, 200, 260
    y = np.arange(H)[:, None] * cell
    ledge = .04 * np.exp(-((y - 3) / .08) ** 2) * np.ones((1, W))  # stands 4 cm out
    lum = np.exp(-.75 * np.gradient(ledge, cell, axis=0))
    c = np.float32([.3, .25, .2]) * lum[..., None]
    h, shade = rockface.from_light(c, np.ones((H, W)), cell)
    at = h[:, 40:-40].mean(1)
    assert at[95:106].max() > .35 * .04 and abs(at.argmax() - 100) < 4
    rust = np.float32([.3, .25, .2]) * np.exp(-np.exp(-((y - 3) / .08) ** 2) * np.ones((1, W)))[..., None] ** np.float32([.2, .6, 1.4])
    assert np.abs(rockface.from_light(rust, np.ones((H, W)), cell)[0]).max() < .5 * at.max()


def test_photos_find_the_bay_that_the_survey_missed():
    """The survey hangs a flat curtain; the wall has a bay and a pillar, and three photos from different spots give them back."""
    f = curtain(.1)
    f.stand = np.zeros(f.shape, np.float32)
    P = f.points()
    x, y = P[..., 0], P[..., 1]
    true = 1.0 * np.exp(-((x + 7) ** 2 + (y - 8) ** 2) / 12) - 1.2 * np.exp(-((x - 6) ** 2 / 8 + (y - 9) ** 2 / 20))
    grain = ndimage.gaussian_filter(np.random.default_rng(3).normal(size=(500, 700)), 2)
    grain = grain / grain.std()
    shots, pics = [], []
    for k, e in enumerate(([-22, 3, 45], [0, 2, 50], [24, 6, 44])):
        s = shot(f"{k}", np.array(e, float), np.array([0, 8, 0], float), f=700, size=(900, 600))
        Q = P + f.out[None, :, [0, 0, 1]] * np.float32([1, 0, 1]) * true[..., None]
        u, v, _ = s.see(Q.reshape(-1, 3))
        from scipy.interpolate import griddata
        tone = .3 * np.exp(.35 * ndimage.map_coordinates(grain, [((y + 2) / .06).ravel() % 499, ((x + 21) / .06).ravel() % 699], order=1))
        U, V = np.meshgrid(np.arange(900), np.arange(600))
        im = griddata((u, v), tone, (U, V), method="linear", fill_value=.3).astype(np.float32)
        shots.append(s), pics.append(np.repeat(im[..., None], 3, 2))
    rockface.hone(f, shots, pics, fine=4, start=14, turns=5)
    at = (np.abs(x) < 15) & (y > 3) & (y < 14)
    miss = f.stand - true
    assert np.abs(miss - np.median(miss[at]))[at].mean() < .35 * np.abs(true - np.median(true[at]))[at].mean()
    assert np.corrcoef(f.stand[at], true[at])[0, 1] > .93


def test_trees_before_a_wall_are_told_from_it():
    f = rockface.hang([(-60, 0), (60, 0)], .5, 0, 100, seaward=(0, 80))
    c = np.full((*f.shape, 3), .3, np.float32) * np.float32([1, .95, .85])
    c[:60, 100:130] = [.04, .08, .03]
    c[150:156, 40:60] = [.02, .02, .02]  # a dark hollow high up is rock
    k = rockface.leafy(f, c, np.ones(f.shape), least=100)
    assert k[:58, 102:128].all() and k.mean() < .1 and not k[150:156].any()


def test_ragged_rims_count_as_unseen():
    sure = np.full((200, 200), .9, np.float32)
    sure[80:120, 80:120] = 0
    sure[72:80, 80:120] = .2  # a rim that one photo shows
    sure[150, 150] = 0  # a pinhole is not a rim
    out = rockface.firm(sure, .1)
    assert not out[72:120, 82:118].any() and out[150, 150] > 0 and out[20:60, 20:60].min() > .8
