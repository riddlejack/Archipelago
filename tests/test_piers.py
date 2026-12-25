from types import SimpleNamespace

import numpy as np
import pytest
import shapely

from photocopy import buildings, embank, harbour, quays, water
from photocopy.raster import Grid
from photocopy.sources.overture import Feature


def harbor(*piers, ways=()):
    """A street 3 m over the sea west of x = 0, and the survey's sea bed under -8 east of it."""
    g = Grid(128, 256)
    x, _ = g.centres()
    h = np.where(x < 0, 3.0, -8.0).astype(np.float32)
    sea = Feature(shapely.box(0, -128, 128, 128), {"id": "sea", "subtype": "ocean"})
    near = {"water": [sea], "infrastructure": [Feature(p, {"id": str(i), "class": "pier", "source_tags": tags}) for i, (p, tags) in enumerate(piers)], "segment": list(ways)}
    w = SimpleNamespace(data={"near": near, "mid": {"water": []}}, grids=[g, g], ground=[h, h.copy()], origin_elevation=0.0, height=lambda x, z: g.sample(h, x, z), note=lambda *a: None)
    quays.stand(w)
    return w, lambda x, z: float(g.sample(w.ground[0], np.array([x]), np.array([z]))[0])


def test_a_pier_drawn_as_an_area_stands_over_the_sea():
    w, at = harbor((shapely.box(-2, -5, 60, 5), {}), (shapely.box(70, 30, 100, 60), {"floating": "yes"}))
    assert at(40, 0) == pytest.approx(3, abs=.3)  # as high as the street it begins at
    assert at(85, 45) == pytest.approx(quays.RAFT, abs=.1)  # and a landing stage lies on the water
    assert at(40, 20) == -8
    sea = w.data["near"]["water"][0].geom
    assert not sea.contains(shapely.Point(40, 0)) and sea.contains(shapely.Point(40, 20))


def test_a_narrow_one_is_planks_along_its_middle():
    comb = shapely.union_all([shapely.box(-2, -1.5, 80, 1.5)] + [shapely.box(x, 1, x + 2, 25) for x in (20, 40, 60)])
    w, at = harbor((shapely.box(-2, -40, 50, -36), {}), (comb, {"floating": "yes"}))
    got = w.data["near"]["infrastructure"]
    assert at(30, -38) == at(30, 0) == -8 and all(f.geom.geom_type == "LineString" and f.props["class"] == "pier" for f in got)
    plain = [f for f in got if f.geom.centroid.y < -30]
    assert len(plain) == 1 and plain[0].geom.length == pytest.approx(52) and plain[0].props["half"] == pytest.approx(2)
    assert shapely.union_all([f.geom.buffer(f.props["half"] + .1, cap_style="flat") for f in got if f.geom.centroid.y > -30]).intersection(comb).area > .93 * comb.area


def test_the_gangway_to_a_landing_stage_goes_down_to_it():
    way = Feature(shapely.LineString([(50, 0), (-4, 0)]), {"id": "w", "subtype": "road", "class": "footway", "road_flags": [{"values": ["is_bridge"]}]})
    w, _ = harbor((shapely.box(48, -20, 58, 20), {"floating": "yes"}), ways=[way])
    assert not w.data["near"]["segment"]
    g = w.grids[0]
    w.when, w.data["wet"], w.data["water_level"] = SimpleNamespace(year=2026), {0: g.centres()[0] > 0}, [np.zeros((g.n, g.n))]
    harbour.planks(w)
    (stage, down) = w.data["piers"]
    assert stage["floats"] and down["gangway"] and down["shore"] == pytest.approx(3) and down["high"] == pytest.approx(stage["high"], abs=.1)
    P = np.asarray(harbour.pier(down).P)
    assert P[abs(P[:, 0] - 48) < 3][:, 1].max() < 2.2 < P[P[:, 0] < 0][:, 1].max()


def test_a_way_out_to_sea_has_something_under_it_and_a_bridge_has_not():
    way = lambda z, sort, *flags: Feature(shapely.LineString([(-30, z), (50, z)]), {"id": str(z), "subtype": "road", "class": sort, "road_flags": [{"values": list(flags)}]})
    w, at = harbor(ways=[way(-40, "residential"), way(0, "footway"), way(40, "footway", "is_bridge")])
    assert at(30, -40) > 1 and at(30, 0) == at(30, 40) == -8
    (planks,) = w.data["near"]["infrastructure"]
    assert planks.props["class"] == "pier" and planks.geom.length == pytest.approx(50)
    assert sorted(round(f.geom.length) for f in w.data["near"]["segment"]) == [30, 80, 80]


def test_the_path_along_a_pier_of_planks_is_not_drawn_on_the_bottom():
    way = Feature(shapely.LineString([(-30, 0), (50, 0)]), {"id": "a", "subtype": "road", "class": "footway"})
    w, at = harbor((shapely.LineString([(-2, 0), (50, 0)]), {}), ways=[way])
    assert [q.geom.bounds[2] for q in w.data["near"]["segment"]] == pytest.approx([0], abs=.1) and at(30, 0) == -8


def test_two_outlines_become_one_without_their_slit_and_no_broader():
    a, b = shapely.box(0, 0, 100, 100), shapely.box(100.8, 0, 200, 100) - shapely.box(150, 0, 155, 60)
    one = water._seamed([a, b])
    assert one.geom_type == "Polygon" and one.contains(shapely.box(100.1, 5, 100.7, 95))
    assert not one.intersects(shapely.box(150.2, 0, 154.8, 59)) and one.area < a.area + b.area + 100
    assert water._seamed([shapely.box(-500, -500, 500, 500), a]).area == pytest.approx(1e6)


def test_no_river_runs_along_the_road_over_it():
    """Under a bridge the laser met no ground, and that was taken for water: a strip of river lay up on the bank."""
    n = 200
    r, c = np.mgrid[:n, :n]
    river, road = abs(r - 100) < 12, abs(c - 100) < 6
    lab, ground = np.where(river, 1, 0), np.where(road & ~river, 5.0, np.where(river, 0.0, 1.0)).astype(np.float32)
    scan = SimpleNamespace(measured=~(river | road & (abs(r - 100) < 70)))
    got, G = water._dark(scan, lab, ground, 1.0, road)
    assert (got > 0)[river].mean() > .95 and not (got > 0)[road & (abs(r - 100) > 14)].any()
    assert G[river].max() < 2  # nor does the river stand as high as the ramp


def test_a_tree_at_the_edge_of_a_quay_stands_on_the_quay():
    k = dict(p=np.column_stack([np.zeros(41), np.arange(-20, 21.)]), up=np.tile([-1., 0.], (41, 1)), top=np.full(41, 2.), good=np.ones(41, bool))
    w = SimpleNamespace(data={"ledges": k}, height=lambda x, z: np.where(x > -2, -3., 2.))
    assert embank.sunk(w, np.array([-1., 1., -4.]), np.zeros(3)) == pytest.approx([5, 0, 0])


def test_no_tree_stands_at_the_foot_of_a_quay_in_the_water():
    from photocopy.raster import Grid
    g = Grid(32, 64)
    x, _ = g.centres()
    line, wet = np.column_stack([np.zeros(61), np.arange(30., -31., -1)]), x > 2  # (between the wall and the water's first cell lies a strip as deep as the bed)
    w = SimpleNamespace(grids=[g], height=lambda x, z: np.where(x > -2, -3., 2.), data={"wet": {0: wet}, "water_level": [np.zeros(x.shape, np.float32)], "ledges": {"lines": [line]}})
    assert embank.afoot(w, np.array([-1.5, 1.5, -6., 20.]), np.zeros(4)).tolist() == [False, True, False, False]


def test_a_bridge_carries_the_towers_the_map_has_on_it():
    g = Grid(64, 128)
    b = SimpleNamespace(outline=shapely.box(-50, -10, 50, 10), more={}, c=np.array([(-50., 0), (50, 0)]), deck=lambda s: np.full(np.shape(s), 9.0))
    w = SimpleNamespace(grids=[g], data={"wet": {0: np.ones((g.n, g.n), bool)}})
    assert buildings._stands_on(w, shapely.box(0, 4, 6, 10), [b]) == 9
    assert buildings._stands_on(w, shapely.box(0, 14, 6, 20), [b]) is None


def test_a_brook_on_a_wall_that_no_flight_covered_makes_no_pool():
    """The corner of a scan lay beyond the last flight, and the holes there were taken for water: a brook two metres wide became a pool on the wall of the Grand Canyon, and the ground was raised to it."""
    n = 300
    r, c = np.mgrid[:n, :n]
    wall = -(np.maximum(c - 100, 0) * 1.2).astype(np.float32)
    lab = np.where((abs(r - 60) < 2) & (c > 140), 1, 0)
    beyond = (r < 160) & (c > 120)
    got, G = water._dark(SimpleNamespace(measured=~beyond), lab, wall, 1.0)
    assert (got == lab).all() and (G == wall).all()
    # on level land a hole like that is the lake which the brook runs into
    got, _ = water._dark(SimpleNamespace(measured=~beyond), lab, wall * .01, 1.0)
    assert (got > 0).sum() > 10 * (lab > 0).sum()
