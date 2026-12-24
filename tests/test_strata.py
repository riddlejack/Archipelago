"""Stone that was photographed: read from files, laid sideways bed by bed, and stood where it was measured."""

import math
from types import SimpleNamespace

import numpy as np
import pytest

from photocopy import strata, upright
from photocopy.geo import Frame
from photocopy.raster import Grid

LAT, LON = 40.0, 10.0
BEDS = np.array([[.5, .4, .25], [.2, .17, .13], [.42, .30, .17], [.3, .28, .24]])


def _picture(high, wide, cell):
    """Four beds, 8 m each, with joints and stains of their own."""
    rng = np.random.default_rng(1)
    y = (np.arange(int(high / cell)) + .5) * cell
    rgb = BEDS[(y // 8).astype(int) % 4][:, None] * np.exp(.12 * rng.standard_normal((len(y), int(wide / cell), 1)))
    rgb[:, ::47] *= .4
    return rgb


def _wall(tmp_path, wide=90.0, off=0.0):
    """A wall along x at z = -60, which looks south."""
    cell = .1
    rgb = _picture(32, wide, cell)
    x = (np.arange(rgb.shape[1]) + .5) * cell - wide / 2
    n = np.ones(len(x))
    f = tmp_path / "wall.npz"
    np.savez(f, reflectance=rgb.astype(np.float16), sure=np.full(rgb.shape[:2], 255, np.uint8), plant=np.zeros(rgb.shape[:2], bool), offset=np.full(rgb.shape[:2], off, np.float16), cell=cell, y0=0.0,
             path_east_m=x, path_south_m=-60 * n, normal_east=0 * n, normal_south=n, origin=np.array([LAT, LON, 0.0]), credit='[{"author": "A. Body", "license": "CC0"}]')
    return f


def _world(ground=None):
    g = Grid(128, 256)
    x, z = g.centres()
    h = np.zeros(x.shape) if ground is None else ground(x, z)
    w = SimpleNamespace(frame=Frame(LAT, LON), origin_elevation=0.0, data={}, grids=[g, Grid(512, 128)], ground=[h.astype(np.float32), np.zeros((128, 128), np.float32)], told=[])
    w.data["sheet"] = dict(grid=Grid(256, 256), ground=np.zeros((256, 256), np.float32))
    w.note = lambda *a: w.told.append(a)
    return w


def test_beds_keep_their_height_and_a_wall_that_was_seen_is_itself(tmp_path):
    w = _world()
    strata.bring(w, [_wall(tmp_path)])
    assert "A. Body" in w.told[0][3]
    s = strata.lay(w)
    H, W, _ = s["rgb"].shape
    assert abs(W * s["px"] - strata.WIDE) < .1 and abs(H * s["px"] - 32) < .5 and s["true"]
    y = s["top"] - (np.arange(H) + .5) * s["px"]
    for b in range(4):  # all the way round, not only where it was seen
        row = s["rgb"][(y > 8 * b + 2) & (y < 8 * b + 6)]
        got = np.median(row.reshape(len(row) * 8, W // 8, 3), 1)
        assert np.abs(got / BEDS[b] - 1).max() < .25
    # the viewer reads the picture at the wall's own place and finds that very wall
    x, high = np.linspace(-30, 30, 1500), np.full(1500, 12.0)
    n = np.ones(1500)
    seen = strata.sample(s, lambda q: q["rgb"][..., 0], x, high, -60 * n, 0 * n, n)
    truth = _picture(32, 90, .1)[120][np.floor((x + 45) / .1).astype(int), 0]
    like = lambda q: np.corrcoef(np.log(seen), np.log(q))[0, 1]
    assert like(truth) > .6 and abs(like(np.roll(truth, 200))) < .3


def test_the_end_of_the_stone_meets_its_beginning():
    rng = np.random.default_rng(0)
    from scipy import ndimage
    a = np.repeat(ndimage.gaussian_filter(rng.standard_normal((320, 900)), 4)[..., None] * 8, 3, 2).astype(np.float32)
    out = strata.relay(a, np.ones(a.shape[:2], bool), 1500, side=120, lap=40)
    step = np.abs(np.diff(out[..., 0], axis=1)).mean()
    assert out.shape == (320, 1500, 3)
    assert np.abs(out[:, 0, 0] - out[:, -1, 0]).mean() < 3 * step


def test_one_photo_cannot_say_how_dark_the_foot_is():
    rgb = _picture(32, 40, strata.PX) * np.linspace(.25, 1, 640)[:, None, None]  # a shadow that grows towards the foot
    s = dict(rgb=rgb, sure=np.ones(rgb.shape[:2]), px=strata.PX)
    lg = strata.even(s, np.ones(rgb.shape[:2], bool)) @ strata.LUMA
    was = np.log(rgb) @ strata.LUMA
    fall = lambda q: np.median(q[-160:]) - np.median(q[:160])
    assert abs(fall(lg)) < .6 * abs(fall(was))


def test_a_smeared_survey_is_moved_to_the_wall(tmp_path):
    # the survey draws a 32 m wall at z = -60 as a slope from z = -57 to z = -67
    w = _world(lambda x, z: np.interp(-z, [57, 67], [0, 32]))
    strata.bring(w, [_wall(tmp_path)])
    upright.measure(w, lambda x, z: w.grids[0].sample(w.ground[0], x, z))
    X, Z = np.zeros((1, 1)), np.full((1, 1), -60.0)
    y = np.array([4.0, 16.0, 28.0])
    dx, dz, sure = upright.shift(w, X, y, Z, np.zeros((1, 1)), np.full((1, 1), 32.0), (np.zeros((1, 1)), np.ones((1, 1))))
    at = -np.interp(y, [0, 32], [57, 67]) + dz[0, :, 0]
    assert np.abs(at + 60).max() < .8 and np.abs(dx).max() < .3 and sure[0, 0] > .9
    # and far from any photo by what is usual here, no more than the survey is ever wrong
    dx, dz, sure = upright.shift(w, X + 110, y, Z, np.zeros((1, 1)), np.full((1, 1), 32.0), (np.zeros((1, 1)), np.ones((1, 1))))
    assert sure.max() == 0 and dz.min() >= 0 and 1 < dz[0, 2, 0] <= 4 + 1e-6


def test_a_stack_stands_as_narrow_as_it_was_seen(tmp_path):
    cell, cols = .1, 720
    y = np.arange(0, 30, cell)
    a = (np.arange(cols) + .5) * 360 / cols
    seen = np.abs((a - 180 + 180) % 360 - 180) < 85  # from the south only
    far = np.where(seen, 6.0, np.nan)[None].repeat(len(y), 0)
    f = tmp_path / "stack.npz"
    np.savez(f, reflectance=np.full((*far.shape, 3), .3, np.float16), sure=np.where(np.isfinite(far), 255, 0).astype(np.uint8), plant=np.zeros(far.shape, bool), radius=far, cell=cell, y0=0.0, bearing=a, east_m=20.0, south_m=-50.0,
             origin=np.array([LAT, LON, 0.0]), error_m=.1, top_m=30.0)
    w = _world(lambda x, z: np.clip(30 - 1.6 * np.maximum(np.hypot(x - 20, z + 50) - 2, 0), 0, 30))  # a cone 20 m across
    strata.bring(w, [f])
    upright.rounds(w)
    g, h = w.grids[0], w.ground[0]
    r = np.linspace(0, 20, 81)
    south = g.sample(h, 20 + 0 * r, -50 + r)
    assert south[r < 5].min() > 25 and south[(r > 8) & (r < 11)].max() < 3
    got = upright.about(w, np.array([[20.0, 20.0, 80.0]]), np.array([10.0]), np.array([[-41.0, -50.0, -50.0]]))
    assert list(got[0][0]) == [True, True, False]
    assert got[1][0, 0, 0] == pytest.approx(3, abs=.6) and got[1][0, 0, 1] < -4


def test_a_world_without_such_photos_has_no_stone():
    w = _world()
    assert strata.lay(w) is None and w.data["stone"] is None
    assert not strata.hold(w, "p", None)
    assert math.isclose(strata.PX, .05)


def test_a_stack_of_beds_is_cut_square_and_one_of_granite_is_not():
    Y, R = np.arange(-2, 50, upright.STEP), np.full((104, 128), 9.0)
    w = lambda kind: SimpleNamespace(origin_elevation=0., fact=lambda _: SimpleNamespace(how="told", value=kind, shares=None))
    assert np.array_equal(upright._cut(w("granite"), Y, R, 0, 0), R)
    got = upright._cut(w("limestone"), Y, R, 0, 0)[:-6]
    step = np.abs(np.diff(got[:, 40]))
    assert .25 < got[:, 40].std() < 1.2 and np.median(step) < .05 and step.max() > .5  # upright, then all at once a ledge
    assert np.abs(got - R[:-6]).max() < 2


def test_joints_are_cut_where_photos_show_them_and_rust_is_not():
    rng, H, W, px = np.random.default_rng(3), 400, 600, .05
    out, rgb = rng.normal(0, .004, (H, W)), np.full((H, W, 3), [.40, .30, .16]) * np.exp(rng.normal(0, .05, (H, W, 1)))
    out[60:300, 200:204] = -.09  # a joint of twelve metres,
    rgb[60:300, 200:204] *= .3
    out[60:300, 400:404] = -.09  # as long a streak of rust,
    rgb[60:300, 400:404] *= [.6, .35, .15]
    out[200:212, 500:504] = -.09  # and a pocket
    rgb[200:212, 500:504] *= .3
    a = strata.clefts(dict(out=out, rgb=rgb, px=px))
    assert a[100:260, 201].max() < -.3
    assert a[:, 390:414].min() > -.1 and a[:, 490:514].min() > -.1 and np.abs(a[:, 20:180]).max() < .1


def test_smooth_beds_and_rough_ones_are_told_apart():
    rng, H, W, px = np.random.default_rng(4), 400, 300, .05
    much = np.where(np.arange(H) < 200, .30, .03)[:, None, None]  # ten metres of crust over ten of mud
    rgb = np.full((H, W, 3), [.40, .30, .16]) * np.exp(rng.normal(0, 1, (H, W, 1)) * much)
    got = strata.rough([dict(rgb=rgb, px=px, top=12.)])
    at = lambda y: got["of"][round((y - got["foot"]) / got["step"])]
    assert at(7) > .9 and at(-3) < .6
    assert strata.rough([dict(rgb=np.full((H, W, 3), .3) * np.exp(rng.normal(0, .1, (H, W, 1))), px=px, top=12.)]) is None  # all alike: nothing to tell


def test_a_hollow_between_beds_has_a_hard_lip_and_a_soft_floor():
    from photocopy import strata
    step = strata.LEDGE
    y = np.arange(64)[:, None] * step
    soft = -.6 * np.exp(-((y - 4) / .5) ** 2) * np.ones((1, 40))  # as photographs measure it: as round above as below
    a = strata.undercut(strata.brinks(soft))
    fall, rise = -np.diff(a, axis=0).min() / step, np.diff(a, axis=0).max() / step
    assert fall > 1.8 * np.abs(np.diff(soft, axis=0)).max() / step  # in under the lip at once
    assert rise <= .75 + 1e-6 and a.min() > -.65  # out again gently, and no deeper than it was
    pieces = strata.broken(a, True)
    assert np.ptp(np.argmin(pieces, axis=0)) >= 1 and abs(pieces.mean() - a.mean()) < .05  # its edge runs on in pieces, in the same place
