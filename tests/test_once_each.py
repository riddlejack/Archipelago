"""What the map draws twice stands once, and a roof on posts hides no street."""
from types import SimpleNamespace

import numpy as np
import shapely

from photocopy import buildings
from photocopy.sources.overture import Feature


def test_a_cathedrals_tower_drawn_again_beside_it_goes_and_its_own_parts_stay():
    nave = shapely.box(0, 0, 100, 50).difference(shapely.box(0, 0, 15, 15))
    dom = ({"class": "cathedral", "height": 1.5, "part": True}, nave)
    spire = ({"class": "cathedral", "height": 60.0, "min_height": 40.0, "part": True}, shapely.box(40, 20, 50, 30))
    tower = ({"name": "Nordturm", "height": 157.0, "what": "bell tower"}, shapely.box(0, 0, 15, 15))
    shop = ({"class": "retail", "height": 9.0}, shapely.box(0, 60, 15, 75))
    assert buildings._once_each([dom, spire, tower, shop]) == [dom, spire, shop]


def test_a_covered_walk_before_a_house_hides_no_front():
    road = Feature(shapely.LineString([(-50, 12), (60, 12)]), {"subtype": "road", "class": "residential"})
    w = SimpleNamespace(data={"near": {"segment": [road]}}, height=lambda x, z, what="ground": np.zeros(len(np.atleast_1d(x))))
    house, walk = shapely.box(0, -10, 10, 0), shapely.box(-5, 0, 15, 3)
    face = lambda airy: int(buildings._surroundings(w, [(house, 12.0), (walk, 4.0)], np.array([False, airy]))[0][2][0])  # its wall towards the road
    assert face(False) != buildings.FRONT
    assert face(True) == buildings.FRONT
