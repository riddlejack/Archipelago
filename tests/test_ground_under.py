"""A great building that the laser took for a hill, and a hill that has a building on it."""
import numpy as np
import shapely

from photocopy import build
from photocopy.raster import Grid


def test_the_ground_under_a_great_building_is_that_round_about_it():
    g = Grid(128, 256)
    x, z = g.centres()
    slope = (.05 * x).astype(np.float32)
    church, house = shapely.box(-30, -15, 30, 15), shapely.box(60, 40, 80, 60)
    h = slope + 24 * np.exp(-((x + 8) ** 2 + (z - 12) ** 2) / 120).astype(np.float32)  # its dome, run out past the south wall
    got, n = build._under(g, h, [church, house])
    assert n == 1 and h.max() > 20
    assert np.abs(got - slope).max() < 1.2 and (got[:, x[0] > 60] == h[:, x[0] > 60]).all()


def test_a_castle_stays_on_its_rock():
    g = Grid(128, 256)
    x, z = g.centres()
    rock = (18 * np.exp(-(x ** 2 + z ** 2) / 3000)).astype(np.float32)
    got, n = build._under(g, rock, [shapely.box(-20, -14, 20, 14), shapely.box(-90, -90, -60, -60)])
    assert n == 0 and (got == rock).all()
