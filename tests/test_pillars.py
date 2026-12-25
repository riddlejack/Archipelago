"""Forests of stone pillars out of a survey that knows only their mean height."""
import numpy as np
from scipy import ndimage

from photocopy import pillars
from photocopy.raster import Grid


def _hill():
    g = Grid(1024, 256, 0, 0)
    x, z = np.meshgrid(*[np.arange(256) * 8 - 1020] * 2)
    return g, np.clip((x + 200) / 400, 0, 1).astype(np.float32) * 240  # a valley, a hill of 31 degrees, a plateau


def test_a_steep_hill_is_as_many_pillars_as_its_mean_height_says():
    g, h = _hill()
    land = pillars.lie(h, g)
    q = Grid(512, 512, 0, 0)
    x, z = q.centres()
    fine = q_h = g.sample(h, x, z).astype(np.float32)
    out = pillars.stand(q_h, x, z, land, q.cell)
    x = np.broadcast_to(x, out.shape)
    assert np.abs(out - fine)[np.abs(x) > 380].max() < 1  # valley and plateau stay what they were
    # it stands upright: much of the hill is wall, and there was none
    steep = lambda a: (np.hypot(*np.gradient(a, q.cell)) > 2.5)[np.abs(x) < 150].mean()
    assert steep(out) > .15 and steep(fine) == 0
    # the higher the survey says it lies, the more of it stands, and the mean is about kept
    low, high = (np.abs(x + 90) < 30), (np.abs(x - 90) < 30)
    stands = lambda m: (out - fine > 10)[m].mean()
    assert stands(high) > stands(low) or (out[high].mean() > out[low].mean() + 60)
    assert abs(out[np.abs(x) < 150].mean() - fine[np.abs(x) < 150].mean()) < 35


def test_two_grids_agree_and_nothing_built_is_undermined():
    g, h = _hill()
    land = pillars.lie(h, g)
    a, b = Grid(256, 256, 0, 0), Grid(256, 512, 0, 0)
    one, two = (pillars.stand(g.sample(h, *q.centres()).astype(np.float32), *q.centres(), land, q.cell) for q in (a, b))
    assert np.median(np.abs(one - two.reshape(256, 2, 256, 2).mean((1, 3)))) < 1.5
    x, z = a.centres()
    keep = np.hypot(x, z) < 12
    was = g.sample(h, x, z).astype(np.float32)
    assert np.abs(pillars.stand(was, x, z, land, a.cell, keep) - was)[keep].max() < .5


def test_behind_a_coarse_skin_the_ground_goes_further_back():
    """A skin of eight metres' steps cuts a pillar's corners off, and the ground stood out there as smooth green slips."""
    from photocopy import cliffs
    g = Grid(128, 128)
    x, z = g.centres()
    h = np.where((np.abs(x % 128 - 64) < 15) & (np.abs(z) < 15), 100., 0.).astype(np.float32)
    steep = ndimage.maximum_filter(h, 3) != ndimage.minimum_filter(h, 3)
    jobs = [(cliffs.WIDE, -128., -64., 128.), (cliffs.WIDE, 0., -64., 128.)]
    low = cliffs._behind(g, h, steep, jobs, [8., 2.5])
    fine, rim = x > 0, (np.abs(np.abs(x + 64) - 11) < 1.1) & (np.abs(z) < 8)
    assert (low[fine] == h[fine]).all()
    assert rim.any() and (low[rim] < 5).all()
    assert (low[(np.abs(x + 64) < 5) & (np.abs(z) < 5)] == 100).all()


def test_heads_far_off_wear_a_wood():
    from types import SimpleNamespace

    from photocopy.raster import Grid
    g = Grid(1000, 1000, 0, 0)
    x, z = (np.broadcast_to(q, (1000, 1000)) for q in g.centres())
    heads = [(700., 0.), (-650., 300.), (0., -800.), (0., 0.)]
    h = np.zeros((1000, 1000), np.float32)
    for a, b in heads:
        h[np.hypot(x - a, z - b) < 16] = 120
    w = SimpleNamespace(grids=[Grid(200, 200, 0, 0)], data={"pillars": True, "sheet": {"grid": g, "ground": h}})
    rng = np.random.default_rng(1)
    trees = [np.column_stack([rng.uniform(-10, 10, (80, 2)), np.full(80, 9.), np.full(80, 4.), np.full(80, 3.), np.zeros(80)])]
    new = pillars.crowned(w, trees, rng)
    for a, b in heads[:3]:
        assert (np.hypot(new[:, 0] - a, new[:, 1] - b) < 18).sum() > 10
    assert (np.min([np.hypot(new[:, 0] - a, new[:, 1] - b) for a, b in heads[:3]], 0) < 18).all() and (new[:, 4] == 3).all()
    w.data["pillars"] = False
    assert pillars.crowned(w, trees, rng) is None
