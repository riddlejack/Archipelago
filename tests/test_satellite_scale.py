"""The satellite's picture ends at a reflectance of a quarter, and what is brighter is told by its bands."""
import numpy as np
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


def test_land_cover_takes_scree_for_snow(monkeypatch):
    from types import SimpleNamespace

    from photocopy import build
    cov = np.full((8, 8), 30, np.uint8)
    cov[2:6, 2:6] = 70
    cold = np.zeros((8, 8), bool)
    cold[2:4] = True
    w = SimpleNamespace(data={"covers": [cov, None, cov.copy()]})
    monkeypatch.setattr(build, "_frozen", lambda w, r, shape: cold if r == 0 else None)
    build._bare_white(w)
    assert (w.data["covers"][0][2:4, 2:6] == 70).all() and (w.data["covers"][0][4:6, 2:6] == 60).all() and (w.data["covers"][0][:2] == 30).all()
    assert (w.data["covers"][2] == cov).all()  # nobody could be asked
