"""Cliffs that the map has drawn, on a survey too coarse to show them."""

from __future__ import annotations

from types import SimpleNamespace

import numpy as np
from scipy import ndimage
from shapely.geometry import LineString, Point

from photocopy import crags
from photocopy.raster import Grid
from photocopy.sources import mapterhorn

CELL = 2.0


def _tower(top=60.0, radius=70.0, native=30.0):
    """A round table 60 m high, as a survey with a point every 30 m has it."""
    g = Grid(256, 256)
    x, z = g.centres()
    true = np.where(np.hypot(x, z) < radius, top, 0).astype(np.float32)
    return g, true, ndimage.gaussian_filter(true, .5 * native / g.cell)


def _steepest(h):
    return np.hypot(*np.gradient(h, CELL)).max()


def _drawn(g, *kinds):
    q = lambda geom, kind: SimpleNamespace(geom=geom, props={"class": kind})
    return crags.drawn(SimpleNamespace(data=dict(near=dict(land=[q(*k) for k in kinds]), mid={})), g)


def test_a_rock_drawn_on_the_map_stands_upright():
    g, true, seen = _tower()
    h, new = crags.stand(seen, 30.0, *_drawn(g, (Point(0, 0).buffer(70), "bare_rock")), g.cell)
    assert _steepest(seen) < 2 and _steepest(h) > 6
    assert new.any() and np.abs(h - true).mean() < .5 * np.abs(seen - true).mean()
    far = np.hypot(*g.centres()) > 180
    assert np.array_equal(h[far], seen[far])


def test_a_brink_drawn_as_a_line_parts_top_and_foot():
    g = Grid(256, 256)
    x, z = g.centres()
    seen = ndimage.gaussian_filter(np.where(x < 0, 40.0, 0).astype(np.float32), 8)
    h, _ = crags.stand(seen, 30.0, *_drawn(g, (LineString([(0, -300), (0, 300)]), "cliff")), g.cell)
    row = h[128]
    assert row[128 - 5] > 36 and row[128 + 6] < 4


def test_a_line_where_the_survey_sees_no_drop_changes_nothing():
    g = Grid(256, 256)
    x, z = g.centres()
    seen = (.1 * x).astype(np.float32)
    h, new = crags.stand(seen, 30.0, *_drawn(g, (LineString([(0, -300), (0, 300)]), "cliff"), (Point(100, 0).buffer(40), "bare_rock")), g.cell)
    assert not new.any() and np.array_equal(h, seen)


def test_only_the_side_a_rock_falls_away_from_is_a_wall():
    """A bare patch on a hillside must not be cut free of the hill above it."""
    g = Grid(256, 256)
    x, z = g.centres()
    seen = (-.7 * x).astype(np.float32)
    h, new = crags.stand(seen, 30.0, *_drawn(g, (Point(0, 0).buffer(60), "bare_rock")), g.cell)
    uphill = (x < -56) & (np.abs(z) < 20) & (x > -66)
    assert np.abs(h - seen)[uphill].max() < 6


def test_a_tile_drawn_larger_goes_on_into_its_neighbours(monkeypatch):
    """A slope across two tiles, neither cut finer: no level strip along their seam, and no step."""
    def cut(z, x, y):
        return None if z > 12 else np.broadcast_to((np.arange(512) + (x - 100) * 512).astype(np.float32), (512, 512)).copy()
    monkeypatch.setattr(mapterhorn, "_cut", cut)
    a, za = mapterhorn._tile(14, 403, 400)
    b, zb = mapterhorn._tile(14, 404, 400)
    row = np.concatenate([a[100], b[100]])
    assert za == zb == 12 and np.allclose(np.diff(row), .25, atol=1e-4)


def test_a_smooth_mountain_was_not_measured_by_laser():
    rng = np.random.default_rng(2)
    n, cell = 512, 4.0
    x = np.abs(np.arange(n) - n / 2) * cell

    def bumps(high, wide):
        q = ndimage.gaussian_filter(rng.standard_normal((n, n)), wide / cell)
        return high * q / q.std()
    ridge = (900 - .9 * x)[None].repeat(n, 0) + bumps(9, 30) + bumps(30, 90)
    rough = ridge + bumps(1.5, 4) + bumps(2, 8)
    one = np.ones((n, n), np.float32)
    assert (mapterhorn.honest(rough, one, cell) == 1).all()
    assert (mapterhorn.honest(ridge, one, cell) == 30).mean() > .8
    assert (mapterhorn.honest(np.zeros((n, n)), one, cell) == 1).all()
