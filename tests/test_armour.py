"""A breakwater on the map is laid with blocks, but for the walk along its top."""

from types import SimpleNamespace

import numpy as np

from photocopy import armour, surface
from photocopy.raster import Grid


def test_a_breakwater_is_blocks_and_its_walk_is_not():
    g = Grid(32, 64)
    x, z = g.centres()
    mole = (abs(z) < 6) & (x > 0)
    k = np.full((128, 128), surface.BED, np.uint8)
    k[np.kron((abs(z) < 1) & (x > 0), np.ones((2, 2), bool))] = surface.PAVING
    w = SimpleNamespace(grids=[g], data={"mole": {0: mole, "wide": mole}, "classes": []})
    k = armour.paint(w, 0, k)
    assert (k == surface.PAVING).sum() == 32 * 2 * 4 and (k == surface.GRAVEL).sum() == (mole.sum() - 64) * 4
    w.data["classes"].append(k)
    at = np.array(armour.pack(w)).reshape(-1, 2)
    assert at[:, 0].min() == 0 and at[:, 0].max() == 7 and set(at[:, 1]) == {-2, -1, 0, 1}
    assert (np.diff(np.hypot(*at.T)) >= 0).all()


def test_no_breakwater_no_blocks():
    w = SimpleNamespace(grids=[Grid(32, 64)], data={"classes": [np.zeros((64, 64), np.uint8)]})
    assert armour.pack(w) is None and armour.paint(w, 0, w.data["classes"][0]) is w.data["classes"][0]
