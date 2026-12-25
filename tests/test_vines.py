"""Rows of vines behind the walls of a terraced hillside."""
from datetime import datetime
from types import SimpleNamespace

import numpy as np
import pytest
import shapely

from photocopy import garden, surface, vines
from photocopy.raster import Grid


@pytest.fixture(autouse=True)
def country(monkeypatch):
    """Four hundred people to the square kilometre, without asking anybody."""
    monkeypatch.setattr(vines.crowd, "per_km2", lambda *a: np.full((4, 4), 400.))


def hill(cc="IT", month=6, at=(44.1, 9.7)):
    g = Grid(64, 128)
    x, z = g.centres()
    step = 7.0
    h = np.floor((x + 60) / step) * 1.8  # terraces that climb eastward, their walls facing west
    walls = []
    for i in range(3, 15):
        n = 60
        line = np.column_stack([np.full(n, -60 + i * step), np.linspace(-45, 45, n), -np.ones(n), np.zeros(n), np.full(n, (i - 1) * 1.8), np.full(n, i * 1.8), np.ones(n)])
        walls.append(line)
    w = SimpleNamespace(place={"cc": cc}, frame=SimpleNamespace(lat=at[0], lon=at[1]), when=datetime(2026, month, 1), origin_elevation=0., grids=[g], ground=[h.astype(np.float32)], notes=[],
                        data={"drywalls": walls, "near": {}, "mid": {}, "classes": [np.full((256, 256), surface.GRASS, np.uint8)], "canopy": [None], "scans": [None]})
    w.note = lambda *a: w.notes.append(a)
    return w


def test_they_stand_in_rows_on_the_level_ground_behind_each_wall():
    w = hill()
    A = vines.rows(w)
    assert len(A) > 500 and w.notes
    behind = (A[:, 1] + 60) % 7.0
    assert behind.min() > .5 and behind.max() < 6.0
    assert len(np.unique(np.round(behind))) >= 2  # more than one row to a terrace


def test_none_in_winter_nor_where_nobody_grows_wine():
    assert vines.kind(hill(month=1))["form"] == "stock" and not len(vines.rows(hill("NO")))


def test_a_cool_coast_has_none_unless_the_map_tells_of_a_vineyard():
    w = hill("FR", at=(49.71, .2))  # Étretat, where they stood in a row on the brink of the chalk
    assert not len(vines.rows(w))
    w.data["mid"] = {"land_use": [SimpleNamespace(props={"class": "vineyard"}, geom=shapely.box(-64, -64, 64, 64))]}
    assert len(vines.rows(w)) > 500


def test_one_wall_alone_holds_up_a_road_and_a_park_has_lawns_behind_its_walls():
    w = hill()
    w.data["drywalls"] = w.data["drywalls"][:1]
    assert not len(vines.rows(w))
    w = hill()
    w.data["near"] = {"land_use": [SimpleNamespace(props={"subtype": "park", "class": "park"}, geom=shapely.box(-64, -64, 64, 0))]}
    A = vines.rows(w)
    assert len(A) > 200 and A[:, 2].min() >= 0


def test_the_steps_of_a_city_are_gardens(monkeypatch):
    monkeypatch.setattr(vines.crowd, "per_km2", lambda *a: np.full((4, 4), 9800.))
    assert not len(vines.rows(hill()))


def test_a_mapped_vineyard_stands_in_rows_without_any_wall():
    w = hill("US", at=(38.4, -122.4))
    w.data["drywalls"], w.ground = [], [np.zeros((128, 128), np.float32)]
    w.data["near"] = {"land_use": [SimpleNamespace(props={"class": "vineyard"}, geom=shapely.box(-50, -20, 50, 20))]}
    A = vines.rows(w)
    assert len(A) > 800 and np.abs(A[:, 2]).max() < 19 and np.abs(A[:, 1]).max() < 49  # rows along its longer side
    row = np.sort(A[:, 2])
    assert (np.diff(row) > 1.).sum() == 17
    w.when = datetime(2026, 1, 1)
    assert len(vines.rows(w)) == len(A) and vines.kind(w)["form"] == "stock"  # they stand there all winter, bare


def test_a_vineyard_and_its_own_fields_are_not_planted_twice():
    from scipy.spatial import cKDTree
    yard = lambda *b: SimpleNamespace(props={"class": "vineyard"}, geom=shapely.box(*b))
    w = hill("FR", at=(44.89, -.16))
    w.data["drywalls"], w.ground = [], [np.zeros_like(w.ground[0])]
    w.data["mid"] = {"land_use": [yard(-60, -60, 60, 60)]}
    once = len(vines.rows(w))
    w.data["mid"] = {"land_use": [yard(-60, -60, 60, 60), yard(-60, -60, 0, 60), yard(0, -60, 60, 60)]}
    A = vines.rows(w)
    assert .85 * once < len(A) < 1.05 * once
    assert np.percentile(cKDTree(A[:, 1:3]).query(A[:, 1:3], k=2)[0][:, 1], 1) > .8


def test_the_garden_hands_them_on():
    got = garden.plant(hill())
    assert got["kinds"][int(got["stand"][0, 0])]["latin"] == "Vitis vinifera" and got["stand"].shape[1] == 8
