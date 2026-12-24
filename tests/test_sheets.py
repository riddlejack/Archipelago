"""Laser surveys given away as two sheets: which file holds a spot, and what is a roof and what a crown."""

import numpy as np
from scipy import ndimage

from photocopy.geo import Frame
from photocopy.raster import Grid
from photocopy.sources import sheets

NEAR = Grid(512, 1024)


def test_which_sheet_a_spot_lies_on():
    name = lambda urls: [u.rsplit("/", 1)[1] for u in urls]
    assert name(sheets._canada(Frame(43.6426, -79.3871), NEAR, "top")) == ["8_2-mosaic-1m-dsm.tif"]
    assert name(sheets._canada(Frame(49.3017, -123.1417), Grid(4096, 1024), "ground")) == ["2_3-mosaic-2m-dtm.tif"]
    assert name(sheets._zealand(Frame(-36.8485, 174.7633), NEAR, "ground")) == ["BA32.tiff"]
    assert name(sheets._zealand(Frame(-45.0312, 168.6626), NEAR, "top")) == ["CC11.tiff"]


def _town():
    x, z = NEAR.centres()
    ground = (.05 * x).astype(np.float32)
    h = np.zeros_like(ground)
    house = (np.abs(x) < 6) & (np.abs(z) < 9)
    h[house] = (8 - .7 * np.abs(x))[house]  # a gable
    tower = (np.abs(x - 60) < 12) & (np.abs(z) < 12)
    h[tower] = 40
    rng = np.random.default_rng(1)
    crown = np.zeros_like(house)
    for a, b in rng.uniform((-200, 60), (200, 200), (120, 2)):
        r2 = (x - a) ** 2 + (z - b) ** 2
        crown |= r2 < 16
        h = np.where(r2 < 16, np.maximum(h, 9 - r2 / 4 + rng.normal(0, .5, h.shape)), h)
    wire = np.abs(z + 100) < .6
    h[wire] = 9
    return ground, h.astype(np.float32), house, tower, crown, wire


def test_a_roof_lies_in_planes_and_a_crown_does_not():
    ground, h, house, tower, crown, wire = _town()
    s = sheets.rasters(ground, ground + h, NEAR.cell)
    inside = lambda m: ndimage.binary_erosion(m)
    for m in (house, tower):
        assert s.roof[inside(m)].mean() > .85 and (s.veg[inside(m)] > .4).mean() < .1
    assert s.roof[crown].mean() < .1 and s.veg[inside(crown)].min() >= .3
    assert (s.surface - s.ground)[wire].max() < .5  # nobody hangs a tree on a power line
    assert np.allclose((s.surface - s.ground)[inside(tower)], 40, atol=.1)
    assert s.intensity is None and s.measured.all() and not s.water.any()


def test_a_lake_is_level_and_nobody_flew_beyond():
    x, z = NEAR.centres()
    ground = np.where(z > 100, 3.0, 3 + .1 * (100 - z)).astype(np.float32) + 0 * x
    top = ground + np.where(z > 100, .8, 0)  # waves send some of it back
    ground[:, :100] = top[:, :100] = np.nan
    s = sheets.rasters(ground, top.astype(np.float32), NEAR.cell)
    lake = (z > 105) & (x > -400)
    assert s.water[lake].mean() > .95 and ((s.surface - s.ground)[lake] == 0).mean() > .99
    assert not s.measured[:, :90].any() and np.isfinite(s.ground).all()


def test_where_nobody_gives_such_sheets_none_are_asked_for():
    assert sheets.scan(Frame(48.8584, 2.2945), [NEAR], "FR") is None
