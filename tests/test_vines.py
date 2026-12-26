"""Rows of vines behind the walls of a terraced hillside."""
from datetime import datetime
from types import SimpleNamespace

import numpy as np
import pytest
import shapely
import shapely.affinity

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
    w._vines = None  # (asked for anew)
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


@pytest.mark.parametrize("mapped", [False, True])
def test_each_row_is_one_line_of_plants_turned_along_it(mapped):
    """The canes are tied to a wire, so a plant is turned the way its row runs, and the wires go up from plant to plant (they once stood across it in every field that ran aslant)."""
    w = hill("FR" if mapped else "IT", at=(44.1, 9.7))
    if mapped:
        w.data["drywalls"] = []
        w.ground[0][:] = 0
        slant = shapely.affinity.rotate(shapely.box(-50, -18, 50, 18), 30)  # x to the east, z to the south
        w.data["near"] = {"land_use": [SimpleNamespace(props={"class": "vineyard"}, geom=slant)]}
    A = vines.rows(w)
    L = vines.lines(A)
    assert sum(map(len, L)) > .9 * len(A)
    ends = np.array([v[-1] - v[0] for v in L if len(v) > 6])
    ways = np.degrees(np.arctan2(ends[:, 1], ends[:, 0])) % 180
    assert np.abs(ways - (30 if mapped else 90)).max() < 4
    assert max(np.hypot(*np.diff(v, axis=0).T).max() for v in L) < 3
    a = np.degrees(A[:, 4]) % 180
    assert np.abs(a - (30 if mapped else 90)).max() < 8


def test_a_row_has_its_posts_and_wires():
    from photocopy import fences, kit as K
    w = hill()
    w.height = lambda x, z: np.zeros(len(x))
    F = K.Kit({"wire": (K.METAL, "#8e9290", 0)})
    fences._trellis(w, F)
    M = np.array([m[:6] for m in F.members], float) if not hasattr(F.members, "shape") else F.members
    assert len(M) > 100


def test_a_fields_rows_in_leaf_are_drawn_by_the_piece_and_terraces_plant_by_plant():
    w = hill("US", at=(38.4, -122.4))
    w.data["drywalls"], w.ground = [], [np.zeros((128, 128), np.float32)]
    w.data["near"] = {"land_use": [SimpleNamespace(props={"class": "vineyard"}, geom=shapely.affinity.rotate(shapely.box(-50, -20, 50, 20), 30))]}
    loose, pieces = vines.trained(w)
    assert not len(loose) and .8 < len(pieces) * vines.PIECE / (len(vines.rows(w)) * vines.APART / .97) < 1.05
    a = pieces[:, 4]
    assert np.abs(np.degrees(a) % 180 - 30).max() < 3
    off = np.round((pieces[:, 2] * np.cos(a) - pieces[:, 1] * np.sin(a)) / vines.BETWEEN * 4)  # the pieces of one row meet, and no two lie over each other
    for row in np.unique(off):
        s = np.sort((pieces[:, 1] * np.cos(np.radians(30)) + pieces[:, 2] * np.sin(np.radians(30)))[off == row])
        assert np.diff(s).min(initial=9) > .96 * vines.PIECE
    assert "trellis" in {k["form"] for k in garden.plant(w)["kinds"]}
    w.when = datetime(2026, 1, 1)
    assert not len(vines.trained(w)[1])  # pruned, each is a plant again
    assert not len(vines.trained(hill())[1]) and len(vines.trained(hill())[0]) > 500


def test_far_vineyards_are_told_by_their_parcels_down_the_hill_in_alsace_and_along_it_elsewhere():
    def slope(cc, at, month=7):
        w, g = hill(cc, month=month, at=at), Grid(2048, 512)
        x, _ = g.centres()
        w.grids, w.ground = [w.grids[0], g], [w.ground[0], (x * .25).astype(np.float32)]  # it climbs to the east
        w.data["drywalls"] = []
        w.data["mid"] = {"land_use": [SimpleNamespace(props={"class": "vineyard"}, geom=shapely.box(-700, 100, 700, 700))]}
        return vines.far(w)
    alsace, bordeaux = slope("FR", (48.17, 7.3)), slope("FR", (44.9, -.16), month=1)
    for got, down in ((alsace, True), (bordeaux, False)):
        fields = [shapely.Polygon(np.reshape(q["p"][0], (-1, 2))) for q in got["parcels"]]
        assert len(fields) > 40 and max(f.area for f in fields) < 1.6 * 72 * 124
        assert all(f.distance(shapely.Point(0, 0)) > vines.SEEN for f in fields)  # nearer than that every vine is a plant
        assert shapely.union_all(fields).area > .85 * (1400 * 600 - np.pi * vines.SEEN ** 2 / 2)
        assert all((abs(q["way"][0]) > .98) == down for q in got["parcels"])
    assert not alsace["far"]["bare"] and bordeaux["far"]["bare"]
    assert vines.far(hill()) is None
