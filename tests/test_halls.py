"""Roofs of stations and great sheds (photocopy/halls.py)."""

import types

import numpy as np
import pytest
import shapely

from photocopy import buildings as B
from photocopy import facades as fa
from photocopy import halls, roofs


def job(form, ang=.3, wide=60, long=170):
    poly = shapely.transform(shapely.box(-long / 2, -wide / 2, long / 2, wide / 2), lambda p: np.column_stack([p[:, 0] * np.cos(ang) - p[:, 1] * np.sin(ang), p[:, 0] * np.sin(ang) + p[:, 1] * np.cos(ang)]))
    return types.SimpleNamespace(poly=poly, tags={"hall": (form, ang)}), roofs.Block(poly, [(0, 0, 9.0)])


@pytest.mark.parametrize("form", ["canopies", "arch", "sawtooth", "lights"])
def test_a_hall_has_glass_and_no_face_inside_out(form):
    j, b = job(form)
    M = B.Mesh()
    taken = halls.roof(j, M, b, np.random.default_rng(3))
    P, N, _, K, _, T, _ = M.arrays()
    a, c, d = P[T[:, 0]], P[T[:, 1]], P[T[:, 2]]
    n = np.cross(c - a, d - a)
    size = np.linalg.norm(n, axis=1)
    big = size > 1e-3
    assert ((n[big] / size[big, None]) * N[T[big, 0]]).sum(1).min() > .9
    assert P[:, 1].min() >= 8.99 and P[:, 1].max() < 19
    roofed = K[T[:, 0]] == B.GLASS
    assert size[roofed].sum() / 2 > .02 * b.poly.area
    assert taken and all(b.poly.contains(t) for t in taken)
    assert len(T) < 12000


def test_canopies_follow_the_tracks():
    poly = shapely.box(0, 0, 100, 90)
    lines = [shapely.LineString([(-50, y - 20), (200, y + 105)]) for y in (10, 20, 30, 40)]
    n, way = halls.over(poly, lines)
    assert n == 4 and way == pytest.approx(np.arctan2(.5, 1), abs=.01)
    assert halls.station({"class": "train_station"}, poly) and halls.station({"subtype": "transportation"}, poly, lines)
    assert not halls.station({"class": "office"}, poly, lines)


def test_a_station_has_walls_of_brick_in_london_and_no_floors_of_offices():
    assert halls.walls(fa.FAMILIES["civic"], "japan", high=11).name == "office ribbon"  # Shibuya: shops over the tracks, no barn of white planks
    assert halls.walls(fa.FAMILIES["civic"], "japan", part=True, high=11).name == halls.walls(fa.FAMILIES["civic"], "japan", high=5).name == "station"
    f = halls.walls(fa.FAMILIES["civic"], "britain")
    assert f.wall == fa.SHEDS and f.skin == fa.BRICK


def test_a_canopy_bends_with_its_platform():
    t = np.linspace(0, .9, 9)
    poly = shapely.Polygon([(200 * np.cos(a), 200 * np.sin(a)) for a in t] + [(184 * np.cos(a), 184 * np.sin(a)) for a in t[::-1]])
    M = B.Mesh()
    b = roofs.Block(poly, [(0, 0, 12.0)])
    assert halls.roof(types.SimpleNamespace(poly=poly, tags={"hall": ("canopy", roofs.principal(poly)[0])}), M, b, np.random.default_rng(1)) == [poly]
    P, N, _, K, _, T, _ = M.arrays()
    n = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    size = np.linalg.norm(n, axis=1)
    m = size > 1e-3
    assert ((n[m] / size[m, None]) * N[T[m, 0]]).sum(1).min() > .9
    assert size[K[T[:, 0]] == B.GLASS].sum() / 2 == pytest.approx(.4 * poly.area, rel=.15)
    assert (K[T[:, 0]] == B.TRIM).sum() > 300
