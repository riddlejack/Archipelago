"""Barges tied up for good, which the map draws as buildings."""
from types import SimpleNamespace

import numpy as np
import pytest
import shapely

from photocopy import barges, quays
from photocopy.sources.overture import Feature

HULL = shapely.LineString([(-16.7, 0), (16.7, 0)]).buffer(2.52)


def test_only_what_is_long_and_narrow_is_one():
    assert barges.is_one(HULL)
    assert barges.is_one(shapely.affinity.rotate(HULL, 33))
    assert not barges.is_one(shapely.box(0, 0, 30, 12)) and not barges.is_one(shapely.box(0, 0, 9, 2.4))


@pytest.mark.parametrize("venue", (False, True))
@pytest.mark.parametrize("seed", range(6))
def test_one_floats_in_its_outline(venue, seed):
    M = barges.raise_(dict(g=HULL, at=20.0, seed=seed, venue=venue, bank=None))
    P = np.asarray(M.P)
    assert abs(P[:, 0]).max() < 19.6 and abs(P[:, 2]).max() < 2.9
    assert 19 < P[:, 1].min() < 19.6 and 22.5 < P[:, 1].max() < 25
    assert len(M.T) < 2500 and len(M.members) < 600
    far = barges.raise_(dict(g=HULL, at=20.0, seed=seed, venue=venue, bank=None, fine=False))
    assert len(far.T) < 700 and len(far.members) < 90


def test_its_hull_faces_out():
    M = barges.raise_(dict(g=HULL, at=0.0, seed=2, venue=False, bank=None))
    P, T = np.asarray(M.P), np.asarray(M.T)
    a, b, c = (P[T[:, k]] for k in range(3))
    n, mid = np.cross(b - a, c - a), (a + b + c) / 3
    side = (abs(mid[:, 2]) > 2.4) & (mid[:, 1] < .9) & (abs(mid[:, 0]) < 12)
    assert side.sum() > 40 and np.all(n[side, 2] * mid[side, 2] > 0)


def test_a_long_narrow_building_in_the_river_is_marked():
    river = Feature(shapely.box(-200, -30, 200, 60), {"id": "r", "subtype": "river"})
    bar = Feature(HULL, {"id": "b", "subtype": "commercial"})
    house = Feature(shapely.box(-10, -60, 10, -45), {"id": "h", "class": "house"})
    w = SimpleNamespace(data={r: {"building": [bar, house] if r == "near" else [], "water": [river] if r == "near" else []} for r in ("near", "mid")}, origin_elevation=0.0, height=lambda x, z: np.zeros(len(x)) + 9)
    quays.stand(w)
    assert bar.props["class"] == "houseboat" and bar.props["afloat"] and bar.props["venue"] and house.props["class"] == "house"


def test_a_towns_river_gets_some_along_its_walls_and_none_by_its_bridge():
    from datetime import datetime
    from photocopy.raster import Grid
    g = Grid(512, 512, 0, 0)
    _, z = g.centres()
    wet = abs(z) < 60
    walls = [(np.array([[-250.0, s * 60.0], [250.0, s * 60.0]]), np.zeros(2) + 2, np.zeros(2) - 3, True, False) for s in (-1, 1)]
    bridge = Feature(shapely.LineString([(0, -90), (0, 90)]), {"id": "b", "subtype": "road", "class": "primary"})
    street = Feature(shapely.LineString([(-250, 66), (250, 66)]), {"id": "s", "subtype": "road", "class": "residential"})
    ground = np.where(wet, -3.0, 2.0).astype(np.float32)
    w = SimpleNamespace(grids=[g], ground=[ground], when=datetime(2025, 5, 1), place={"cc": "FR"}, frame=SimpleNamespace(lat=48.8, lon=2.3), height=lambda x, z: np.where(abs(np.asarray(z)) < 60, -3.0, 2.0),
                        data=dict(near={"segment": [bridge, street]}, embanked=walls, wet={0: wet}, water_wet=[wet, None], water_level=[np.zeros((512, 512), np.float32), None], water_sea=[None]))
    got = barges.tied(w, [])
    assert 4 <= len(got) <= barges.MOST
    for b in got:
        assert abs(b["g"].centroid.x) > 14 and 52 < abs(b["g"].centroid.y) < 58 and b["bank"] is not None and b["at"] == 0
    assert all(p["g"].distance(q["g"]) > 2 for i, p in enumerate(got) for q in got[:i])
    w.place["cc"] = "US"
    assert not barges.tied(w, [])
