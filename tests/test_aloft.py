"""Aerial pictures that a country cuts out of one of the whole: each piece lies where its address says."""

import io
import re

import numpy as np
from PIL import Image
from pyproj import Transformer

from photocopy.geo import Frame
from photocopy.raster import Grid
from photocopy.sources import aloft

HERE, GRID = Frame(52.3745, 4.8979), Grid(512, 512)


def _piece(url, east, border=1e9):
    """Red east of `east`, green west of it, and white past the border."""
    w, s, e, n = (float(q) for q in re.search(r"BBOX=([-\d.,]+)", url)[1].split(","))
    x = np.tile(w + (np.arange(aloft.SIDE) + .5) * (e - w) / aloft.SIDE, (aloft.SIDE, 1))
    a = np.where((x > east)[..., None], (200, 40, 40), (40, 160, 40))
    a[x > border] = 255
    out = io.BytesIO()
    Image.fromarray(a.astype(np.uint8)).save(out, "JPEG", quality=92)
    return out.getvalue()


def test_the_pieces_make_one_picture(monkeypatch):
    east, _ = Transformer.from_crs(HERE.crs, "EPSG:28992", always_xy=True).transform(100, 0)
    monkeypatch.setattr(aloft, "SIDE", 500)
    asked = []
    monkeypatch.setattr(aloft.net, "get", lambda url, **k: asked.append(url) or _piece(url, east))
    a = aloft.picture("NL", HERE, GRID)
    x, _ = GRID.centres()
    assert len(asked) > 3 and a.shape == (512, 512, 3)
    assert a[(x > 125)][:, 0].min() > .7 and a[(x < 75)][:, 1].min() > .55 and a[(x < 75)][:, 0].max() < .25


def test_nothing_is_shown_from_beyond_the_border(monkeypatch):
    east, _ = Transformer.from_crs(HERE.crs, "EPSG:28992", always_xy=True).transform(0, 0)
    monkeypatch.setattr(aloft.net, "get", lambda url, **k: _piece(url, east, border=east))
    assert aloft.picture("NL", HERE, GRID) is None
    monkeypatch.setattr(aloft.net, "get", lambda url, **k: _piece(url, east, border=east + 450))
    assert aloft.picture("NL", HERE, GRID)[:, -10:].max() < .85  # a strip of it takes the colour of the rest


def test_czechia_is_asked_in_its_servers_own_words(monkeypatch):
    asked = []
    monkeypatch.setattr(aloft.net, "get", lambda url, **k: asked.append(url))
    aloft.picture("CZ", Frame(48.8108, 14.3152), GRID)
    assert asked and all("BBOX=" not in u and "bboxSR=32633" in u and "{" not in u for u in asked)
