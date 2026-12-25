"""The satellite's picture ends at a reflectance of a quarter, and what is brighter is told by its bands."""
from photocopy import surface
from photocopy.sources import imagery


def test_one_scale():
    assert surface.FULL == imagery.FULL == .25


def test_line_and_scale_agree():
    a, b = imagery.LINE  # the picture's number is a * DN + b, and DN is ten thousandths of reflectance
    assert abs((255 - b) / a / 1e4 - imagery.FULL) < .001


def test_white_scree_is_no_snow(monkeypatch):
    """Dolomite and snow are both white and gray; only snow swallows the short infrared."""
    import numpy as np
    from photocopy.geo import Frame
    from photocopy.raster import Grid
    bands = {"B03": np.array([[4000., 4000.]]), "B11": np.array([[4400., 500.]])}  # (scree left, snow right)
    monkeypatch.setattr(imagery, "read_cog", lambda urls, *a, **k: bands[urls[0].rsplit("/", 1)[1][:3]][None])
    got = imagery.frozen(Frame(46.6, 11.73), Grid(8, 2), ["S2B_32TQS_20240731_0_L2A"])
    assert got.tolist() == [[False, True]]
    assert imagery.frozen(Frame(46.6, 11.73), Grid(8, 2), []) is None
