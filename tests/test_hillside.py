from types import SimpleNamespace

import numpy as np
import shapely

from photocopy import hillside
from photocopy.raster import Grid


def slope(cc="ES", scans=(None,)):
    """A hill that falls to the south, a street along its foot at z = 20 and one along its top at z = -20."""
    g = Grid(64, 128)
    X, Z = g.centres()
    h = [np.clip(20 - Z, 0, 40).astype(np.float32)]
    road = lambda z, **p: SimpleNamespace(geom=shapely.LineString([(-50, z), (50, z)]), props={"subtype": "road", "class": "residential", **p})
    house = lambda x, z, d=9: SimpleNamespace(geom=shapely.box(x, z, x + 8, z + d), props={"num_floors": 2})
    w = SimpleNamespace(place={"cc": cc}, frame=SimpleNamespace(lat=36.86, lon=-5.18), origin_elevation=600, grids=[g], ground=h, data={"scans": scans, "near": {
        "segment": [road(20), road(-20)], "building": [house(-20, 9), house(10, -18), house(0, 60)]}})
    w.height = lambda x, z: g.sample(w.ground[0], np.asarray(x, float), np.asarray(z, float))
    w.note = lambda *a: None
    return w


def test_a_house_on_a_slope_stands_on_the_street_it_opens_to():
    w = slope()
    was = w.ground[0].copy()
    hillside.seat(w)
    foot, top = (hillside.floor_of(w, f.geom) for f in w.data["near"]["building"][:2])
    assert foot[1] and foot[0] < 3 and not top[1] and top[0] > 35  # dug in from the street below; hung from the one above
    assert hillside.floor_of(w, w.data["near"]["building"][2].geom) is None  # and one on the flat as ever
    at = lambda x, z: float(w.height([x], [z])[0])
    assert at(-16, 12) < 3 and at(-16, 5) > 14  # the slope stands behind it as it did
    assert abs(at(14, -10) - (top[0] - hillside.FOOT)) < 1 and at(14, -10) > 32  # the rock comes out to the walls of the one on the rim
    X, Z = w.grids[0].centres()
    assert (w.ground[0] == was)[(Z > -8) & (Z < 6)].all()


def test_a_motorway_has_no_doors():
    w = slope()
    for f in w.data["near"]["segment"]:
        f.props["class"] = "motorway"
    hillside.seat(w)
    assert not w.data["seated"]


def test_houses_in_rows_are_dug_in_from_the_lane_before_them():
    w = slope()
    w.data["near"]["building"] = [SimpleNamespace(geom=shapely.box(0, z, 7, z + 5.5), props={"num_floors": 1, "clinging": True}) for z in (0, 8)]
    hillside.seat(w)
    a, b = (hillside.floor_of(w, f.geom) for f in w.data["near"]["building"])
    assert a[1] and b[1] and abs(a[0] - 14.75) < .8 and abs(a[0] - b[0] - 8) < .8
