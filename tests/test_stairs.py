"""Steps: nothing of the slope under them may show between the treads."""

from types import SimpleNamespace

import numpy as np
import shapely

from photocopy import stairs
from photocopy.raster import Grid


def _hill():
    g = Grid(32, 64)
    x, z = g.centres()
    rng = np.random.default_rng(3)
    h = (.42 * (x + 20).clip(0, 30) + .04 * rng.standard_normal(x.shape)).astype(np.float32)
    steps = SimpleNamespace(geom=shapely.LineString([(-18, 0), (6, 4)]), props={"class": "steps"}, name=None)
    w = SimpleNamespace(grids=[g], ground=[h], data={"near": {"segment": [steps]}})
    w.height = lambda x, z: g.sample(w.ground[0], np.asarray(x, float), np.asarray(z, float))
    return w, h.copy()


def _treads(run, half):
    """Points all over the treads, each with the height it is built at (stairs.flight)."""
    at, n, y = run
    count = max(2, round((y[-1] - y[0]) / stairs.RISER))
    r = (y[-1] - y[0]) / count
    k = np.floor((y - y[0]) / r + .5).clip(0, count)
    o = np.linspace(-half, half, 7)
    p = at[None] + n[None] * o[:, None, None]
    return p[..., 0], p[..., 1], np.broadcast_to(y[0] + r * k + .05, p.shape[:2]), np.broadcast_to(k > 0, p.shape[:2])


def test_no_ground_shows_between_the_treads():
    w, was = _hill()
    (shape, t), = stairs.things(w)
    x, z, top, built = _treads(t["run"], t["wide"] / 2)
    assert (w.height(x, z) > top)[built].any()  # what it was like
    stairs.sink(w)
    assert (w.height(x, z) < top)[built].all()
    X, Z = w.grids[0].centres()
    away = shapely.distance(shape, shapely.points(X, Z)) > 1
    assert np.array_equal(w.ground[0][away], was[away])


def test_the_steps_stay_where_they_are_when_the_town_is_raised_again():
    w, _ = _hill()
    before = stairs.things(w)[0][1]["run"][2]
    stairs.sink(w)
    once = w.ground[0].copy()
    assert np.allclose(stairs.things(w)[0][1]["run"][2], before, atol=1e-3)
    stairs.sink(w)
    assert np.allclose(w.ground[0], once, atol=1e-3)


def test_whoever_walks_up_stands_on_the_treads():
    w, _ = _hill()
    assert (stairs.treads(w, np.zeros(1), np.zeros(1)) < -1e3).all()
    stairs.sink(w)
    y = stairs.treads(w, np.array([-6., 0, 0]), np.array([2., 3., 20.]))
    assert abs(y[0] - .42 * 14) < .25 and abs(y[1] - .42 * 20) < .25 and y[2] < -1e3


def test_a_stair_beside_a_wide_terrace_is_as_broad_as_its_slope():
    """Both stairs lead to a square 60 m wide. One climbs a bank as wide as the square, the other a path beside a drop."""
    def wide(ground):
        w, _ = _hill()
        w.ground[0] = ground(*w.grids[0].centres()).astype(np.float32)
        w.data["near"]["segment"][0].geom = shapely.LineString([(-14, 0), (0, 0)])
        w.data["near"]["land_use"] = [SimpleNamespace(geom=shapely.box(0, -30, 30, 30), props={"class": "plaza"}, name=None)]
        return stairs.things(w)[0][1]["wide"]
    bank = lambda x, z: .4 * (x + 14).clip(0, 14)
    assert wide(bank) > 30
    assert wide(lambda x, z: bank(x, z) - 8 * (np.abs(z) > 4)) < 9


def test_no_stair_ends_in_a_cliff():
    w, _ = _hill()
    x, z = w.grids[0].centres()
    w.ground[0] = w.ground[0] + np.where(np.hypot(x - 11, z - 5) < 4.5, 9, 0).astype(np.float32)
    assert len(stairs.things(w)) == 1  # there is a way round the rock
    w.ground[0] = w.ground[0] + np.where(x > 6.8, 9, 0).astype(np.float32) + np.where((x > 0) & (np.abs(z - 4) > 1.6), 9, 0).astype(np.float32)
    assert not stairs.things(w)


def test_no_steps_up_a_lump_beside_a_cliff():
    g = Grid(32, 64)
    x, z = g.centres()
    face = (z > 2) & (x > 3)
    for beyond, stand in ((0., False), (3., True)):  # falls back behind its top, or goes on level
        h = np.where(x > 3, np.where(x < 5, 3., beyond), np.clip(x * 1., 0, 3)) + 20. * face
        steps = SimpleNamespace(geom=shapely.LineString([(0, 0), (3.6, 0)]), props={"class": "steps"}, name=None)
        w = SimpleNamespace(grids=[g], ground=[h.astype(np.float32)], data={"near": {"segment": [steps]}, "cliff": {0: face}})
        w.height = lambda x, z: g.sample(w.ground[0], np.asarray(x, float), np.asarray(z, float))
        assert bool(stairs.things(w)) == stand
