"""Gullies where rain would run, on open slopes of dry layered land."""
import numpy as np

from photocopy import rills
from photocopy.raster import Grid


def dune(n=300, cell=4.0):
    x, z = np.meshgrid(np.arange(n) * cell, np.arange(n) * cell)
    return (.3 * z + 18 * np.cos(x / 190 * 2 * np.pi)).astype(np.float32), x, z


def test_rain_gathers_in_the_hollows_and_runs_down():
    h, x, z = dune()
    q = rills.run(h, 4.0, np.ones(h.shape, bool))
    hollow, crest = np.cos(x / 190 * 2 * np.pi) < -.8, np.cos(x / 190 * 2 * np.pi) > .8
    low = z < 700  # h falls toward small z
    assert q[hollow & low].mean() > 4 * q[crest & low].mean()


def test_a_smooth_slope_is_cut_by_gullies_with_ground_left_between():
    h, x, z = dune()
    deep, gully = rills.carve(h, 4.0, np.ones(h.shape, bool), 3)
    mid = np.s_[60:240, 40:260]
    assert deep.min() >= 0 and 2 < deep.max() <= 6.1
    assert .02 < (gully[mid] > .3).mean() < .35
    row = gully[150, 40:260] > .3
    many = (np.diff(row.astype(int)) == 1).sum()
    assert 220 * 4 / 300 < many < 220 * 4 / 20  # one every twenty to three hundred metres


def test_brush_stands_along_them():
    g = Grid(400, 200)
    q = np.zeros((200, 200), np.float32)
    q[:, 100] = 1
    c = np.full((200, 200, 3), .3, np.float32) * [1.2, 1, .8]
    out = rills.paint({"grid": g, "rills": q}, c.astype(np.float32))
    lum = out @ [.3, .6, .1]
    assert lum[:, 100].mean() < .85 * lum[:, 60].mean() and np.allclose(out[:, 60], c[:, 60])
    assert rills.paint({"grid": g}, c) is c
    fine = rills.paint({"grid": g, "rills": q}, np.kron(c, np.ones((2, 2, 1))).astype(np.float32))
    assert fine.shape == (400, 400, 3) and (fine @ [.3, .6, .1])[:, 200].mean() < .9 * lum[:, 60].mean()
