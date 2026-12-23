"""Rows of wooden houses to one plan (photocopy/victorian.py)."""

import types

import numpy as np
import pytest
import shapely

from photocopy import buildings as B
from photocopy import facades as fa
from photocopy import victorian as V


def row(count=5, wide=7.0, deep=16.0, shape="gabled", height=10.5, slope=0.0):
    """Houses side by side whose fronts look west (to -x), over ground that climbs along the row."""
    jobs = []
    for i in range(count):
        z = i * wide
        poly = shapely.Polygon([(0, z), (deep, z), (deep, z + wide), (0, z + wide)])
        r = B.rings(poly)[0]
        e = np.zeros((4, 5))
        for k in range(4):
            a, b = r[k], r[(k + 1) % 4]
            west = a[0] == b[0] == 0
            along = a[1] == b[1]
            e[k] = [B.FRONT if west else B.SIDE if along else B.BACK, height if along and 0 < a[1] < count * wide else -1e9, a[1] * slope, b[1] * slope, 9.0 if west else 5.0]
        j = B.Job(poly, z * slope, z * slope, height, 0, None, shape, fa.FAMILIES["sf victorian" if i % 2 else "sf edwardian"], 101 + 17 * i, True, {}, edges=e)
        jobs.append(j)
    w = types.SimpleNamespace(height=lambda x, z: np.asarray(z, float) * slope)
    pairs = np.array([(i, k) for i in range(count) for k in range(count) if abs(i - k) <= 1]).T
    return w, jobs, pairs


def test_a_row_shares_its_plan_and_not_its_paint():
    w, jobs, pairs = row()
    assert V.plan(w, jobs, pairs) == 5
    assert len({(j.plan["flip"], j.plan["square"], j.plan["top"], round(j.height, 2), round(j.rise, 2)) for j in jobs}) == 1
    assert all(a.family.walls != b.family.walls for a, b in zip(jobs, jobs[1:]))
    assert all(j.family.name == "sf victorian" for j in jobs)


@pytest.mark.parametrize("shape", ["gabled", "flat"])
@pytest.mark.parametrize("flip", [False, True])
def test_every_face_looks_the_way_it_says(shape, flip):
    w, jobs, pairs = row(3, shape=shape, slope=.05)
    jobs = [B.replace(j, family=fa.FAMILIES["sf victorian"]) for j in jobs]
    V.plan(w, jobs, pairs)
    j = jobs[1]
    j.plan.update(flip=flip, fine=True)
    P, N, U, K, R, T, *_ = B.build_one(j)
    a, b, c = (P[T[:, i]].astype(float) for i in range(3))
    n = np.cross(b - a, c - a)
    area = np.linalg.norm(n, axis=1)
    m = area > 1e-5
    agree = (n[m] * N[T[m, 0]]).sum(1) / area[m]
    assert (agree > .2).mean() > .995, np.unique(K[T[m, 0]][agree <= .2], return_counts=True)
    assert P[:, 0].min() > -9.0 and np.isfinite(P).all()


def test_no_stair_where_the_pavement_is_at_the_door():
    w, jobs, pairs = row(3)
    for j in jobs:
        j.edges[j.edges[:, 0] == B.FRONT, 4] = 3.5
    V.plan(w, jobs, pairs)
    P = B.build_one(jobs[1])[0]
    assert P[:, 0].min() > -2.6


def test_other_places_keep_their_houses():
    w, jobs, pairs = row()
    jobs = [B.replace(j, family=fa.FAMILIES["us house"]) for j in jobs]
    assert V.plan(w, jobs, pairs) == 0 and all(j.plan is None for j in jobs)


def test_a_turret_the_map_has_drawn_is_found():
    a = np.pi / 8 + np.arange(8) * np.pi / 4
    tower = shapely.Polygon(np.column_stack([1 + 2 * np.cos(a), 1 + 2 * np.sin(a)]))
    house = shapely.union(shapely.box(1, 1, 10, 14), tower)
    c, r, _ = V._round(types.SimpleNamespace(poly=house))
    assert np.hypot(*(c - 1)) < .1 and abs(r - 2) < .1
    assert V._round(types.SimpleNamespace(poly=shapely.box(0, 0, 8, 14))) is None


def test_a_steep_roof_the_laser_saw_is_told_from_a_level_one():
    from photocopy.buildings import _steep
    x, z = (a.ravel() + .5 for a in np.meshgrid(np.arange(12.0), np.arange(20.0)))
    ridge = 16 - .75 * np.abs(x - 6)
    assert _steep((x, z, ridge, 1.0))
    level = np.full(len(x), 13.0)
    level[(x > 4) & (x < 8) & (z < 4)] += 3  # a stair head
    assert not _steep((x, z, level, 1.0))
    assert not _steep((x, z, 13 + .1 * x, 1.0))
