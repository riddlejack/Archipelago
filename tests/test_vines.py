"""Rows of vines behind the walls of a terraced hillside."""
from datetime import datetime
from types import SimpleNamespace

import numpy as np

from photocopy import garden, surface, vines
from photocopy.raster import Grid


def hill(cc="IT", month=6):
    g = Grid(64, 128)
    x, z = g.centres()
    step = 7.0
    h = np.floor((x + 60) / step) * 1.8  # terraces that climb eastward, their walls facing west
    walls = []
    for i in range(3, 15):
        n = 60
        line = np.column_stack([np.full(n, -60 + i * step), np.linspace(-45, 45, n), -np.ones(n), np.zeros(n), np.full(n, (i - 1) * 1.8), np.full(n, i * 1.8), np.ones(n)])
        walls.append(line)
    w = SimpleNamespace(place={"cc": cc}, frame=SimpleNamespace(lat=44.1, lon=9.7), when=datetime(2026, month, 1), origin_elevation=0., grids=[g], ground=[h.astype(np.float32)], notes=[],
                        data={"drywalls": walls, "near": {}, "mid": {}, "classes": [np.full((256, 256), surface.GRASS, np.uint8)], "canopy": [None], "scans": [None]})
    w.note = lambda *a: w.notes.append(a)
    return w


def test_they_stand_in_rows_on_the_level_ground_behind_each_wall():
    w = hill()
    A = vines.rows(w)
    assert len(A) > 500 and w.notes
    behind = (A[:, 1] + 60) % 7.0
    assert behind.min() > .5 and behind.max() < 6.0
    assert len(np.unique(np.round(behind))) >= 2  # more than one row to a terrace


def test_none_in_winter_nor_where_nobody_grows_wine():
    assert not len(vines.rows(hill(month=1))) and not len(vines.rows(hill("NO")))


def test_the_garden_hands_them_on():
    got = garden.plant(hill())
    assert got["kinds"][int(got["stand"][0, 0])]["latin"] == "Vitis vinifera" and got["stand"].shape[1] == 7
