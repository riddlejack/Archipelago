"""Torii: where a shrine's gate stands, and that it is whole."""
from types import SimpleNamespace as NS

import numpy as np
import shapely

from photocopy import buildings as B
from photocopy import gates
from photocopy.raster import Grid


def world(cc="JP"):
    street = NS(geom=shapely.LineString([(-90, 30), (90, 30)]), props={"class": "residential", "subtype": "road"})
    return NS(place={"cc": cc}, grids=[Grid(256, 512)], data={"near": {"segment": [street]}})


def hall(name, **k):
    return {"id": name, "name": name, **k}, shapely.box(-6, -5, 6, 5), True, None


def test_a_shrine_has_a_gate_by_the_street_across_the_way_in():
    (shape, t), = gates.find(world(), [hall("稲荷神社", subtype="religious")])
    x, z = shape.centroid.coords[0]
    assert abs(x) < 1 and 20 < z < 28 and t["red"] and t["way"][1] < -.9
    assert shape.bounds[2] - shape.bounds[0] > 2 * (shape.bounds[3] - shape.bounds[1])


def test_flats_named_after_a_shrine_and_other_countries_have_none():
    assert not gates.find(world(), [hall("神宮", subtype="residential")])
    assert not gates.find(world(), [hall("ヒューリック神宮前")])
    assert not gates.find(world("US"), [hall("稲荷神社")])


def test_a_gate_stands_on_two_feet_and_is_open_between():
    (shape, t), = gates.find(world(), [hall("明治神宮")])
    M = B.Mesh()
    j = NS(poly=shape, ground=10.0, base=9.8, near=True, seed=3, tags=t)
    top, *_ = gates.raise_torii(j, M, None, np.random.default_rng(1))
    P, N, T = np.array(M.P), np.array(M.N), np.array(M.T).reshape(-1, 3)
    assert top - 10 == t["height"] > 6 and np.isfinite(P).all() and np.allclose(np.linalg.norm(N, axis=1), 1, atol=1e-3)
    low = P[P[:, 1] < 10 + t["height"] * .5]
    x = low[:, 0] - shape.centroid.x
    assert (abs(x) > t["height"] * .3).all() and (x > 0).any() and (x < 0).any()
    turned = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    assert (np.einsum("ij,ij->i", turned, N[T[:, 0]]) > -1e-9).mean() > .97
