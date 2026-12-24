"""What is asked of the archives, without asking them."""

import pytest

from photocopy import geo
from photocopy.sources import imagery


def test_the_edge_of_a_zone_is_looked_for_next_door():
    door = lambda *at: imagery._next_door(geo.Frame(*at))
    assert door(45.42183, .31684) == ["30TYR"]  # the archive holds no 31TBL
    assert door(51.5, -.1) == ["31UBT"] and door(51.48, .1) == ["30UYC"]
    assert door(-33.9, 18.4) == ["33HZC"]
    assert door(45.4, 3.0) == [] and door(85, 0) == []


def test_a_house_that_is_a_plain_rectangle_keeps_its_roof():
    import shapely
    from photocopy import roofs
    p = shapely.Polygon([(169.29374876768, 2.0990157347329963), (168.79011101652176, 13.547943589148424), (177.7414542604625, 13.94171272094402), (178.24509201162073, 2.492784866528665)])
    for kind in ("gabled", "hipped"):  # GEOS says that this one and its own box meet in a point
        assert sum(b.poly.area for b in roofs.inferred(p, 5.0, kind, .4)) > 100


def test_a_world_for_everybody_waits_out_a_bad_day_of_the_aerial_pictures(monkeypatch, capsys):
    from photocopy import build, net
    from photocopy.raster import Grid
    asked = []

    def bad_day(fr, grid, patience):
        asked.append(patience)
        if len(asked) < 3:
            raise net.Unavailable("too slow just now")
        return "picture"
    monkeypatch.setattr(build.imagery, "naip", bad_day)
    monkeypatch.delenv("PHOTOCOPY_THOROUGH", raising=False)
    assert build._picture_of(None, Grid(512, 64), 20) is None and asked == [20] and "no aerial picture 1024 m wide" in capsys.readouterr().err  # at home nobody waits, but it is said
    monkeypatch.setenv("PHOTOCOPY_THOROUGH", "1")
    asked.clear()
    assert build._picture_of(None, Grid(512, 64), 20) == "picture" and asked == [80] * 3


def test_aerial_quarters_that_were_kept_are_used_on_a_day_the_server_is_down(tmp_path, monkeypatch):
    import io
    import math

    import numpy as np
    from PIL import Image
    from pyproj import Transformer

    from photocopy import net
    from photocopy.raster import Grid
    monkeypatch.setattr(net, "CACHE", tmp_path)
    monkeypatch.setattr(net, "session", lambda: pytest.fail("it is kept, and asked for all the same"))
    fr, noise = geo.Frame(37.8021, -122.4187), io.BytesIO()
    Image.fromarray(np.random.default_rng(1).integers(0, 255, (2000, 2000, 3), np.uint8)).save(noise, "JPEG")
    mx, my = Transformer.from_crs("EPSG:4326", "EPSG:3857", always_xy=True).transform(-122.4187, 37.8021)
    r = 512 / math.cos(math.radians(37.8021)) * 1.02
    for j in range(2):
        for i in range(2):  # as it was written when there were four pieces
            side, x0, y1 = r, mx - r + i * r, my + r - j * r
            url = net.requests.Request("GET", imagery.NAIP, params=dict(bbox=f"{x0},{y1 - side},{x0 + side},{y1}", bboxSR=3857, imageSR=3857, size="2000,2000", format="jpgpng", bandIds="0,1,2", f="image")).prepare().url
            net._keep(net.cache_path(url), noise.getvalue())
    assert imagery.naip(fr, Grid(512, 64)).shape == (64, 64, 3)
