"""The world's best-known squares and domes, built from known measures (photocopy/marvels): every row stands up, on its own ground, and is found by the spot."""

from types import SimpleNamespace as NS

import numpy as np
import pytest
import shapely

from photocopy import kit as K
from photocopy import marvels
from photocopy.sources.overture import Frame


def world(m):
    f = Frame(*m["at"])
    return NS(frame=f, data={}, place={}, height=lambda x, z, kind="ground": np.zeros(np.shape(x)))


def test_no_two_share_a_name():
    names = [m["name"] for m in marvels.AT]
    assert len(names) == len(set(names)) and set(marvels.SEEN) <= set(names)


@pytest.mark.parametrize("m", marvels.AT, ids=[m["name"] for m in marvels.AT])
def test_it_stands_on_its_ground(m):
    w = world(m)
    S = marvels.scheme(w, m, 0.0)
    ground = shapely.Polygon([S.w(*q) for q in S.style["outline"]])
    assert ground.is_valid and ground.distance(shapely.Point(*map(float, w.frame.xz(*m["at"])))) < 12
    assert marvels.told(w, shapely.convex_hull(ground).buffer(3)) is not None
    M = marvels.raise_(S, False)
    P = np.concatenate([np.asarray(p, float).reshape(-1, 3) for p in M.P])
    assert np.isfinite(P).all() and 30 < len(P) / 3 < 160_000
    assert P[:, 1].max() > 5 and np.abs(P[:, [0, 2]]).max() < 700  # it has a height, and no corner flew off
    assert marvels.by(*m["at"]) and marvels.by(*m["front"])


def test_the_trevis_water_falls_from_shell_to_shell_into_the_basin():
    m = next(m for m in marvels.AT if m["name"] == "Trevi Fountain")
    w = world(m)
    w.data["sheer"] = [dict(is_="cathedral", scheme=marvels.scheme(w, m, 0.0), near=True), dict(is_="ship")]
    F = marvels.water(w)
    veils = [v for f in F for v in f["veils"]]
    assert len(veils) == 3 and all(top > land for _, top, land in veils)
    pools = sorted(p["y"] for f in F for p in f["pools"])
    assert abs(min(v[2] for v in veils) - pools[0]) < .05, "the last lands on the basin's water"


def test_steps_lead_down_to_the_trevi_where_the_square_is_higher_and_nobody_stands_in_it():
    from photocopy.raster import Grid
    m = next(m for m in marvels.AT if m["name"] == "Trevi Fountain")
    w = world(m)
    g = Grid(128.0, 256)
    X, Z = g.centres()
    q = marvels.basin(w.frame, m)
    w.grids, w.ground = [g], [(.08 * (X - q.centroid.x)).astype(np.float32)]
    marvels.dig(w)
    h, = w.ground
    inside = shapely.contains_xy(q.buffer(1), X, Z)
    assert np.ptp(h[inside]) < .01, "the water lies level"
    assert np.allclose(h[np.hypot(X - q.centroid.x, Z - q.centroid.y) > 60], .08 * (X - q.centroid.x)[np.hypot(X - q.centroid.x, Z - q.centroid.y) > 60], atol=1e-4)
    w.height = lambda x, z: g.sample(h, x, z)
    found = marvels.scheme(w, m, float(h[inside][0])).style["steps"]
    assert len(found) > 3
    assert all(p[:, 0].mean() > q.centroid.x for p, _ in found[2:]), "only on the side where the land is higher"
    assert [q.equals(b) for b in marvels.basins(w)] == [True]


def test_a_spot_in_the_houses_round_st_marks_means_the_square():
    from types import SimpleNamespace

    from photocopy import marvels
    from photocopy.geo import Frame
    for (lat, lon), first in (((45.4345, 12.3380), "St Mark's Basilica"), ((45.4340, 12.3390), "St Mark's Campanile")):
        w = SimpleNamespace(frame=Frame(lat, lon), height=lambda x, z, *a: np.zeros(np.shape(x)))
        assert marvels.views(w)[0]["name"] == first
