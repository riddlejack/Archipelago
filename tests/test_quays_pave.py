"""What is laid on the made ground of a harbour."""
from types import SimpleNamespace

import numpy as np
import shapely

from photocopy import quays, surface
from photocopy.raster import Grid
from photocopy.sources.overture import Feature


def test_a_rock_the_map_has_in_a_harbours_yard_stays_rock():
    g = Grid(32, 64)
    rock = Feature(shapely.Point(5, 5).buffer(6), dict(id="r", names=None, subtype="rock", **{"class": "bare_rock"}))
    w = SimpleNamespace(grids=[g], ground=[np.zeros((64, 64), np.float32)], data=dict(made_ground={0: np.ones((64, 64), bool)}, near=dict(land=[rock], building=[])))
    k = quays.pave(w, 0, np.full((128, 128), surface.ROCK, np.uint8))
    x, z = Grid(32, 128).centres()
    far = np.hypot(x - 5, z - 5)
    assert (k[far < 5] == surface.ROCK).all() and (k[far > 8] == surface.PAVING).all()


def test_a_lawn_somebody_has_told_of_stays_a_lawn_beside_the_ships():
    g, lawn = Grid(32, 64), shapely.box(-8, -6, 8, 6)
    port = np.zeros((64, 64), bool)
    port[:, :20] = True
    w = SimpleNamespace(grids=[g], ground=[np.zeros((64, 64), np.float32)], data=dict(port=port, wet={0: port}, fine=Grid(32, 128), near=dict(land=[], building=[], segment=[])))
    grass, (x, z) = np.full((128, 128), surface.GRASS, np.uint8), Grid(32, 128).centres()
    on, beside = (np.abs(x) < 7) & (np.abs(z) < 5), (x > -11) & (x < -9)
    assert (quays.pave(w, 0, grass)[(x > -8) & (x < -2)] == surface.PAVING).all()
    w.data["grounds"] = [dict(geom=lawn, laid="grass", colour=None, along=None)]
    k = quays.pave(w, 0, grass)
    assert (k[on] == surface.GRASS).all() and (k[beside] == surface.PAVING).all()
