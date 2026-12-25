"""On a coast the land says how fine its survey is, not the sea."""
import numpy as np

from photocopy.raster import Grid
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


def test_older_tiles_go_only_where_they_hold_the_same_survey(monkeypatch):
    """Off Victoria they are the 5 m survey itself, cut sharp at the sea; at Noosa a radar's, treetops and roofs and all, and the town stood on a cliff."""
    g = Grid(64, 64)
    m = np.tile(np.linspace(-2, 20, 64, dtype=np.float32), (64, 1))
    fine = np.full_like(m, 5.0)
    monkeypatch.setattr(dem, "copernicus", lambda *a: None)
    monkeypatch.setattr(dem, "terrarium", lambda *a: m + 7)
    assert dem._older(None, g, m, fine) is None
    monkeypatch.setattr(dem, "terrarium", lambda *a: m + .05)
    assert dem._older(None, g, m, fine) is not None
