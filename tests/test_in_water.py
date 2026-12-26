"""Houses that rise out of a canal or a river."""
from types import SimpleNamespace

import numpy as np
import shapely

from photocopy import buildings
from photocopy.raster import Grid
from photocopy.sources.overture import Feature


def _town(sea=False):
    """A canal south of z = 0, a street along x at z = -14, and the ground a metre over the water."""
    g = Grid(64, 128, 0, 0)
    x, z = np.broadcast_arrays(*g.centres())
    wet = z > 0
    ground = np.where(wet, -3.0, 0.0).astype(np.float32)
    street = Feature(shapely.LineString([(-60, -14), (60, -14)]), dict(id="s", subtype="road", **{"class": "residential"}))
    data = dict(near=dict(segment=[street]), wet={0: wet}, water_level=[np.full(x.shape, -1.0, np.float32)], water_sea=[wet if sea else np.zeros_like(wet)])
    return SimpleNamespace(grids=[g], ground=[ground], data=data, height=lambda a, b: g.sample(ground, np.asarray(a, float), np.asarray(b, float)), place={}, facts={})


def _walls(w, house):
    e = buildings._surroundings(w, [(house, 9.0)])[0]
    r = np.asarray(shapely.geometry.polygon.orient(house, 1).exterior.coords)[:-1]
    return e, r


def test_no_door_opens_onto_a_canal_and_no_floor_lies_in_it():
    w = _town()
    e, _ = _walls(w, shapely.box(-5, -9, 5, 1))           # its back wall stands a step out in the canal
    street = e[e[:, 0] == buildings.FRONT]
    assert len(street) == 1 and street[0, 2] == 0         # one front, at the street
    assert e[:, 2:4].min() == -1 + buildings.OVER_WATER   # and nowhere does the house reckon with the bed
    lone, _ = _walls(w, shapely.box(-5, 8, 5, 18))        # one that stands all in the water has no door to it at all
    assert not (lone[:, 0] == buildings.FRONT).any() and (lone[:, 2:4] == -1 + buildings.OVER_WATER).all()


def test_venice_keeps_its_water_gates():
    e, _ = _walls(_town(sea=True), shapely.box(-5, -9, 5, 1))
    drowned = buildings._in_water(_town(sea=True), np.array([[-5., 1]]), np.array([[5., 1]]), np.array([[0., 1]]), np.array([-3.]), np.array([-3.]))
    assert not drowned[0].any() and drowned[1][0] == -1 + buildings.OVER_WATER and (e[:, 2:4] >= -1).all()
