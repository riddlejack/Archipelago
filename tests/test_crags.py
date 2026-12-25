"""Cliffs that the map has drawn, on a survey too coarse to show them."""

from __future__ import annotations

import types
from types import SimpleNamespace

import numpy as np
from scipy import ndimage
from shapely.geometry import LineString, Point

from photocopy import cliffs, crags, weathered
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


def test_the_floor_of_a_gorge_that_somebody_told_is_not_filled_by_the_rock_on_the_map():
    """Petra's way through the cliff: the map has one bare rock over all of it, and the floor of the cleft stands in the place file."""
    g, _, seen = _tower()
    way = LineString([(-110, 0), (110, 0)]).buffer(6)
    still = crags.told(SimpleNamespace(data=dict(told_land=[way])), g)
    seen = np.where(still, 1.9, seen).astype(np.float32)
    drawn = _drawn(g, (Point(0, 0).buffer(70), "bare_rock"))
    filled, _ = crags.stand(seen, 30.0, *drawn, g.cell)
    h, new = crags.stand(seen, 30.0, *drawn, g.cell, still)
    assert np.abs(filled - seen)[still].max() > 5  # what happened without
    assert np.array_equal(h[still], seen[still]) and new.any() and not (new & still).any()
    assert crags.told(SimpleNamespace(data={}), g) is None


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


def test_rubble_that_set_hard_has_smooth_walls_with_dark_curtains():
    rock = cliffs.Rock(5, .1)
    at = np.random.default_rng(1).uniform(-60, 60, (4000, 3))
    plain = cliffs.Rock(5, .5).strip().astype(float)
    rock.washed = rock.whole = True
    # its beds hardly show, and nothing is eaten out below them
    assert rock.strip()[:, :3].std() < .5 * plain[:, :3].std()
    assert rock.eaten(*at.T, np.full(4000, 20.), np.ones(4000), np.full(4000, 80.)).max() < .15
    # a curtain is dark from high up to far down, and a few metres wide: along the wall it comes and goes, down the wall it stays
    x, y = np.meshgrid(np.arange(0, 200, .5), np.arange(0, 80, .5))
    n = np.tile([0., 0., 1.], (x.size, 1))
    w = types.SimpleNamespace(_runs={}, fact=lambda name: types.SimpleNamespace(value=.4, shares={"conglomerate": 1.}))
    ran = lambda n: .15 * weathered.ran(w, 0, x.ravel(), y.ravel(), np.zeros(x.size), n, 80 - y.ravel(), rock.n, .5, np.full(3, .15))
    c = ran(n)[:, 1].reshape(x.shape)
    dark = c < .12
    assert .05 < dark.mean() < .5
    assert np.abs(np.diff(c, axis=1)).mean() > 4 * np.abs(np.diff(c, axis=0)).mean()
    # ground that one can walk on has none
    n[:] = 0, 1, 0
    assert np.ptp(ran(n)) < 1e-6


def test_a_slender_tower_drowned_by_the_survey_gets_back_as_much_as_it_shows():
    n, cell = 200, 2.0
    y, x = np.mgrid[:n, :n]
    d = np.hypot(x - 100, y - 100)
    inside, brink = d < 22, np.abs(d - 22) < .8
    h = (45 * np.exp(-(d / 22) ** 2)).astype(np.float32)
    lift = crags.towers(h, 30., brink, inside, cell)
    assert 8 < lift[100, 100] <= 45 and lift[100, 140] == 0
    assert crags.towers(h * .4, 30., brink, inside, cell).max() == 0  # where it sees next to nothing the map alone is not believed
    assert crags.towers(h, 30., brink & (x < 90), inside, cell).max() == 0
    hill = (.6 * cell * x).astype(np.float32)  # an outcrop drawn on a hillside, over Meteora, was raised into a tower of its own
    assert crags.towers(hill + 4 * inside, 30., brink, inside, cell).max() == 0
    assert crags.towers(hill * .3 + h, 30., brink, inside, cell)[100, 100] > 8  # and one on a slope that does stand out still gets its due


def test_a_wall_of_cemented_rubble_opens_into_fingers_but_not_under_a_house():
    n, cell = 200, 2.0
    z, x = (np.mgrid[:n, :n] - n / 2 + .5) * cell
    h = np.clip((x + 15) / 30, 0, 1) * 100  # a wall 100 m high, 30 m wide on the map
    out = crags.fingers(h.astype(np.float32), cell, x, z)
    cut = h - out
    row = cut[:, np.argmin(np.abs(x[0] - 12))]
    assert row.max() > 25 and np.median(row) < .5 * row.max()  # deep clefts, and rounded fingers between them
    deep = row > .6 * row.max()
    assert 4 <= (np.diff(deep.astype(int)) == 1).sum() <= 27  # one every 15 to 40 m
    assert np.abs(cut[np.abs(x) > 70]).max() < 1  # the plateau and the valley stay
    house = (np.abs(x - 20) < 8) & (np.abs(z) < 20)
    assert (h - crags.fingers(h.astype(np.float32), cell, x, z, house))[house].max() < 1
    gentle = (np.clip((x + 60) / 120, 0, 1) * 100).astype(np.float32)
    assert np.array_equal(crags.fingers(gentle, cell, x, z), gentle)  # a wooded slope


def test_a_great_wall_of_level_beds_has_slots_from_brink_to_foot_and_flat_faces_between():
    n, cell = 256, 2.0
    z, x = (np.mgrid[:n, :n] - n / 2 + .5) * cell
    h = (np.clip((x + 9) / 18, 0, 1) * 110).astype(np.float32)
    cut = h - crags.fingers(h, cell, x, z, level=True)
    top, low = (cut[:, np.argmin(np.abs(x[0] - at))] for at in (8, -3))  # just under the brink, and near the foot
    open_ = top > 6.1 * 3.6  # (the wall leans 6 to 1: so much lower is 3.6 m farther back)
    slots = (np.diff(open_.astype(int)) == 1).sum()
    assert 6 <= slots <= 30 and .05 < open_.mean() < .45  # one every 20 to 60 m, and most of the wall as it was
    assert np.corrcoef(top, low)[0, 1] > .4  # the same ones, all the way down
    assert np.abs(cut[np.abs(x) > 60]).max() < 1
    step = (np.clip((x + 9) / 18, 0, 1) * 35).astype(np.float32)
    assert np.array_equal(crags.fingers(step, cell, x, z, level=True), step)  # a ledge of the canyon is no great wall


def test_a_horn_of_cemented_rubble_is_a_loaf():
    n, cell = 200, 2.0
    z, x = (np.mgrid[:n, :n] - n / 2 + .5) * cell
    far = np.hypot(x, z)
    h = np.maximum(80 * (1 - far / 50), 0).astype(np.float32)
    out = crags.domed(h, cell, x, z, [(0, 0, 100.)])
    assert abs(out.max() - h.max()) < 1 and np.abs((out - h)[far > 52]).max() < 1e-3
    wide = lambda a: (a > 60).sum() * cell**2
    assert wide(out) > 3 * wide(h)


def test_a_green_walls_edges_wear_the_colour_of_the_turf_beside_it(monkeypatch):
    from types import SimpleNamespace

    from photocopy import cliffs, stones, surface
    from photocopy.raster import Grid

    g = Grid(128, 256)
    x, z = (np.broadcast_to(v, (256, 256)) for v in g.centres())
    ground = np.where(x < 0, 70, 0).astype(np.float32)
    turf = np.array([.05, .12, .03], np.float32)
    w = SimpleNamespace(grids=[g, g], ground=[ground, ground], data={
        "colours": [np.tile(turf, (256, 256, 1))] * 2, "classes": [np.full((256, 256), surface.GRASS)] * 2, "sheet": {"grid": g},
        "cliff_steep": {0: (np.abs(x) < 3).astype(np.float32), cliffs.WIDE: np.zeros((256, 256), np.float32)}, "rock": cliffs.Rock(3, .5)})
    monkeypatch.setattr(cliffs, "under_sheet", lambda w, a: a)
    monkeypatch.setattr(stones, "grown", lambda w: .05)
    assert cliffs._from_the_hill(w) is None  # a wall that nothing grows on stays as it is
    monkeypatch.setattr(stones, "grown", lambda w: .7)
    up, along = (v.ravel() for v in np.meshgrid(np.arange(0, 70.1, 1), np.arange(-100, 100, 1.)))
    much, own = cliffs._from_the_hill(w)(np.column_stack([up * 0, up, along]))
    assert np.allclose(own[much > 0], turf, atol=.01)
    brink, middle = much[up > 68], much[np.abs(up - 35) < 2]
    assert brink.mean() > .9 and middle.mean() < .1
    ends = np.array([up[(along == a) & (up > 35) & (much > .5)].min() for a in np.unique(along)])
    assert ends.std() > 3  # in tongues, not in one even band
