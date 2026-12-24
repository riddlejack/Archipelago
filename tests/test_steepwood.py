"""Woods that hold on to steep walls in a land of rain."""
from types import SimpleNamespace as S

import numpy as np

from photocopy import cliffs, steepwood, surface
from photocopy.raster import Grid
from photocopy.sources.canopy import Canopy


def _fiord(wet=.55, green=1.6, rise=1.2):
    g = Grid(1024, 256, 0, 0)
    x, _ = g.centres()
    h = np.maximum(x, 0).astype(np.float32) * rise  # flat to the west, a wall to the east
    flat = x < -20
    top = np.where(flat, 14, 0).astype(np.float32)
    sat = np.full((256, 256, 3), .04, np.float32)
    sat[..., 1] *= green
    fact = {"climate.wet": S(value=wet), "climate.warm": S(value=12.)}
    return S(grids=[g], ground=[h], frame=S(lat=-44.6, lon=167.9), said=[], note=lambda *a: None, fact=fact.get,
             data={"canopy": [Canopy(top, np.where(flat, .9, 0).astype(np.float32))], "covers": [np.full((256, 256), 10, np.uint8)], "sats": [sat], "scans": [None]}), x


def test_trees_are_put_back_where_the_map_of_heights_sees_a_wall_edge_on():
    w, x = _fiord()
    steepwood.fill(w)
    wall = w.data["canopy"][0].top[x > 40]
    assert (wall > 4).mean() > .9 and np.median(wall) < 14  # lower than those on the flat
    assert w.data["steepwood"][0][x > 40].mean() > .9


def test_not_on_grey_rock_nor_in_a_dry_land_nor_on_what_is_sheer():
    for q in (dict(green=1.0), dict(wet=.2), dict(rise=2.6)):
        w, x = _fiord(**q)
        steepwood.fill(w)
        assert (w.data["canopy"][0].top[x > 40] > 2).mean() < .05


def test_rubble_in_a_dark_valley_has_the_colour_of_its_walls():
    k = np.full((4, 4), surface.SOIL, np.uint8)
    k[0] = surface.GRASS
    c = np.full((4, 4, 3), (.029, .031, .035), np.float32)
    c[3] = (.12, .1, .07)
    w = S(data={"tint": np.array([.15, .148, .133]), "colours": [c], "classes": [k]})
    cliffs._out_of_shade(w)
    assert (c[0, 0] == np.float32((.029, .031, .035))).all() and np.allclose(c[3], (.12, .1, .07))
    assert .08 < c[1].mean() < .12
