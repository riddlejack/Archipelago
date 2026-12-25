"""A loggia is a stone hall on arches, whatever the map calls it (photocopy/loggia.py)."""
import types

import numpy as np
import pytest
import shapely

from photocopy import buildings, landmarks, loggia, masses

LANZI = shapely.Polygon([(-16.2, -13.1), (-21, -.2), (3.8, 10.4), (4.5, 8.9), (15.3, 13.3), (19.8, 2)])


@pytest.mark.parametrize("name,area,cc,yes", [
    ("Loggia dei Lanzi", 520, "IT", True), ("Loggia della Mercanzia", 212, "IT", True), ("Logge del Papa", 180, "IT", True), ("Gradska loža", 120, "HR", True),
    ("Loggia", 90, "IT", True), ("Mercato Coperto", 686, "IT", False), ("Hotel La Loggia", 300, "IT", False), ("Loggia Restaurant", 300, "IT", False),
    ("Loggia dei Lanzi", 520, "US", False), ("Loggia", 20, "IT", False), ("", 200, "IT", False)])
def test_a_name_tells_one(name, area, cc, yes):
    assert loggia.one(dict(name=name, **{"class": "roof"}), area, cc) is yes


def test_a_house_keeps_its_own_class():
    assert not loggia.one({"name": "Loggia dei Lanzi", "class": "apartments"}, 520, "IT")
    assert not loggia.one({"name": "Loggia dei Lanzi", "parts": [1]}, 520, "IT")


@pytest.mark.parametrize("front,deep,n", [(39, 13.8, 3), (23, 9.2, 3), (18.9, 9.6, 3), (18.4, 14, 3), (6, 6, 1), (60, 9, 7)])
def test_an_odd_number_of_arches(front, deep, n):
    assert loggia.arches(front, deep) == n


def job(poly, tops=None, ground=None, near=True, g=0.0, **tags):
    M = buildings.Mesh()
    poly = shapely.geometry.polygon.orient(poly, 1)
    ring = masses.rings(poly)[0]
    mids = (ring + np.roll(ring, -1, 0)) / 2
    E = np.array([[0, tops(m) if tops else -1e9, *[ground(m) if ground else g] * 2, 10] for m in mids], float)
    j = types.SimpleNamespace(poly=poly, tags=dict(what="loggia", at=(43.77, 11.256), **tags), ground=g, base=E[:, 2].min() - .4, height=9.0, floors=None, min_height=0, near=near, laser=None,
                              edges=E, seed=3, where="italy", family=loggia.family("IT", 43.77, 11.256, {}))
    return M, loggia.raise_one(j, M, landmarks.Look("loggia"), np.random.default_rng(1))


def open_at(M, p, d, far=40.0):
    """Can one look from p along d without meeting anything?"""
    P, T = np.array(M.P, float), np.array(M.T)
    a, e1, e2 = P[T[:, 0]], P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]
    h = np.cross(d, e2)
    det = (e1 * h).sum(1)
    ok = np.abs(det) > 1e-9
    det = np.where(ok, det, 1)
    s = np.asarray(p) - a
    u, q = (s * h).sum(1) / det, np.cross(s, e1)
    v, t = (q @ np.asarray(d, float)) / det, (e2 * q).sum(1) / det
    return not (ok & (u >= 0) & (v >= 0) & (u + v <= 1) & (t > 0) & (t < far)).any()


def test_one_looks_in_from_the_square_and_no_further_than_the_wall_behind():
    M, (top, _, flat) = job(LANZI, tops=lambda m: 25.0 if m[1] > 4 and m[0] > -15 else -1e9)
    assert flat and 17 < top < 23 and np.isfinite(np.array(M.P)).all()
    a, b = np.array((-16.2, -13.1)), np.array((19.8, 2.0))
    d = (b - a) / np.hypot(*(b - a))
    n = np.array((d[1], -d[0]))  # toward the square
    for k in range(3):
        p = a + (b - a) * (k + .5) / 3 + n * 6
        assert open_at(M, (p[0], 3, p[1]), (-n[0], 0, -n[1]), 12) and not open_at(M, (p[0], 3, p[1]), (-n[0], 0, -n[1]), 30)
    p = a + (b - a) / 3 + n * 6
    assert not open_at(M, (p[0], 3, p[1]), (-n[0], 0, -n[1]), 8)  # a pier


def test_floors_over_the_arches_and_doors_where_the_street_lies_lower():
    poly = shapely.box(-11.5, -4.6, 11.5, 4.6)
    M, (top, _, flat) = job(poly, ground=lambda m: 4.5 if m[1] < 0 or abs(m[1]) < 1 else 0.0, g=2.4, height=29.0)
    assert not flat and 27 < top < 32
    assert open_at(M, (0, 7, -9), (0, 0, 1), 8) and not open_at(M, (0, 7, 9), (0, 0, -1), 8)  # open to the upper street, closed to the lower one


@pytest.mark.parametrize("poly", [LANZI, shapely.box(-14, -10, 14, 10), shapely.box(-3, -3, 3, 3)])
def test_far_off_it_costs_little(poly):
    near, far = (len(job(poly, near=k)[0].T) for k in (True, False))
    assert far < .4 * near and near < 60000
