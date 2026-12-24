"""Woods stand where something tall was seen; the rest of what the land cover calls forest is brush."""
from types import SimpleNamespace as Bag

import numpy as np

from photocopy import build, surface
from photocopy.sources.canopy import Canopy


def _world(scan=None):
    top = np.zeros((128, 128), np.float32)
    top[20:40, 20:40] = 9
    return Bag(grids=[None, Bag(cell=8.0)], data={"canopy": [None, Canopy(top, (top > 2) * 1.0), None], "scans": [None, scan]})


def test_brush_is_not_a_forest():
    k = np.full((128, 128), surface.FOREST, np.uint8)
    k[:, 100:] = surface.GRASS
    out = build._wooded(_world(), 1, k)
    assert (out[20:40, 20:40] == surface.FOREST).all() and (out[60:, :100] == surface.SCRUB).all() and (out[:, 100:] == surface.GRASS).all()


def test_past_the_edge_of_the_laser_the_canopy_map_is_asked():
    seen = np.zeros((128, 128), bool)
    seen[:, 64:] = True
    zero = np.zeros((128, 128), np.float32)
    tall = zero.copy()
    tall[60:80, 80:100] = 12
    scan = Bag(measured=seen, ground=zero, surface=tall, veg=(tall > 0) * 1.0)
    out = build._wooded(_world(scan), 1, np.full((128, 128), surface.FOREST, np.uint8))
    assert (out[22:38, 22:38] == surface.FOREST).all() and (out[62:78, 82:98] == surface.FOREST).all() and (out[100:] == surface.SCRUB).all()


def test_between_the_towers_of_a_town_there_is_no_wood():
    from shapely.geometry import LineString, box

    from photocopy.raster import Grid
    g = Grid(512, 128)
    seg = Bag(geom=LineString([(-400, 0), (400, 0)]), props={"class": "primary", "subtype": "road", "width_rules": [{"value": 20.0}]})
    w = Bag(data={"mid": {"segment": [seg], "building": [Bag(geom=box(100, 100, 160, 160), props={})]}})
    h, town = np.full((128, 128), 12.0, np.float32), np.ones((128, 128))
    at = lambda m, x, z: bool(m[int((z + 512) // 8), int((x + 512) // 8)])
    m = build._downtown(w, g, h, town)
    assert at(m, 4, 4) and at(m, 130, 130), "a raised street and a house are not trees"
    assert not at(m, -200, 200), "but a square's trees are"
    assert at(build._downtown(w, g, np.full_like(h, 40), town), -200, 200), "no street tree is forty metres tall"
    assert not build._downtown(w, g, h, town * 0).any(), "and out of town nothing changes"
