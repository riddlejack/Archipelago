"""Forests of stone pillars out of a survey that knows only their mean height."""
import numpy as np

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
