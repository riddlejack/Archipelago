"""On a coast the land says how fine its survey is, not the sea."""
import numpy as np

from photocopy.sources import dem


def test_the_open_sea_does_not_make_a_fine_survey_a_coarse_one():
    h, native = np.zeros((100, 100), np.float32), np.full((100, 100), 10.0, np.float32)
    h[:, :40], native[:, :40] = 25, 1
    got = dem._by_land(h, native)
    assert np.median(got) == 1 and (got[:, 40:] == 1).all()


def test_a_fine_strip_does_not_make_coarse_land_fine():
    h, native = np.full((100, 100), 30.0, np.float32), np.full((100, 100), 30.0, np.float32)
    h[:, 80:], native[:, :10] = 0, 1
    assert (dem._by_land(h, native) == native).all()
