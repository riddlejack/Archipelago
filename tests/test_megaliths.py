"""Stones that people set up, from their outlines on the map (photocopy/megaliths.py)."""

import math
from types import SimpleNamespace as NS

import numpy as np
import shapely
import shapely.affinity

from photocopy import megaliths


def stone(x, z, a, b, turn=0.0, **t):
    return NS(props={"class": "stone", "source_tags": {"natural": "stone", "historic": "stone", **t}}, name=None,
              geom=shapely.affinity.rotate(shapely.box(x - a / 2, z - b / 2, x + a / 2, z + b / 2), turn))


def henge():
    ring = [stone(15 * math.sin(t), -15 * math.cos(t), 2.4, 1.9, math.degrees(t)) for t in np.arange(0, 2 * math.pi - .6, .5)]
    return ring + [stone(15 * math.sin(6.03), -15 * math.cos(6.03), 5.4, 2.1), stone(0, 6, 5.8, 2.7), stone(3, 3, .8, .8), stone(-3, 1, 2.2, .7), stone(35, -23, 6.1, 2.3, level="1")]


def test_a_henge_has_uprights_with_stones_across_them_and_fallen_ones():
    got = megaliths.find(NS(data={"near": {"land": henge()}}))
    by = {(round(g.centroid.x), round(g.centroid.y)): p for g, p in got}
    assert len(by[0, 6]["stones"]) == 3 and by[0, 6]["height"] == megaliths.INNER  # two and their lintel, the tall ones within
    lintel = by[0, 6]["stones"][-1]
    assert lintel[6] > 5 and by[-4, -15]["height"] > 5
    assert by[0, -15]["height"] <= megaliths.TALL and by[3, 3]["height"] < 2.3
    assert by[-3, 1]["height"] < 1 and by[35, -23]["height"] < 1  # what has fallen


def test_a_boulder_nobody_set_up_is_none():
    f = NS(props={"class": "stone", "source_tags": {"natural": "stone"}}, geom=shapely.box(0, 0, 2, 2), name=None)
    assert megaliths.find(NS(data={"near": {"land": [f]}})) == []
