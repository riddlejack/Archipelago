"""Where a survey has a hillside and everybody else a lake."""
import numpy as np

from photocopy import lakeside


def _hill(up):
    z, x = np.mgrid[:200, :200] * 8.0
    lake = np.hypot(x - 900, z - 800) < 400
    h = np.where(x < 700, (700 - x) * up, 0.0).astype(np.float32)  # it reaches 200 m into the lake
    return h, lake, np.full(h.shape, 30.0)


def test_the_land_comes_down_to_the_water():
    h, lake, native = _hill(1.0)
    new = h - lakeside.out_by(h, native, 8.0, [lake])
    assert new[lake].max() < 1
    z, x = np.nonzero(~lake)
    row = new[100, :62]  # west of it, up the hill
    assert abs(row[-3]) < 40 and np.abs(np.diff(row)).max() < 25  # no wall at the shore
    assert np.abs(new[:, :5] - h[:, :5]).max() < 25  # and far off it is the survey's


def test_a_good_survey_or_a_steep_bank_is_left_alone():
    h, lake, native = _hill(1.0)
    assert lakeside.out_by(h, native / 30, 8.0, [lake]) is None
    z, x = np.mgrid[:200, :200] * 8.0
    bank = np.maximum(520 - x, 0) * 2.0  # a wall whose foot the points straddle
    assert lakeside.out_by(bank.astype(np.float32), native, 8.0, [lake]) is None
