"""The carriageway cut to the streets, and the paint on it, on the made-up crossroads of test_paving."""
from types import SimpleNamespace

import numpy as np
import pytest
import shapely

from photocopy import carriage, markings, paving
from test_paving import town as crossroads


def town(cc="US"):
    """That crossroads, whose two streets have names."""
    w = crossroads(cc)
    for i, s in enumerate(w.data["near"]["segment"][:4]):
        s.props["names"] = {"primary": "First Street" if i < 2 else "Second Street"}
    return w


def laid(cc="US"):
    w = town(cc)
    if cc == "NL":  # its quiet streets are bricks unless somebody says tar
        for s in w.data["near"]["segment"]:
            s.props["road_surface"] = [dict(value="asphalt", between=None)]
    paving.lay(w)
    return w, *w.data["carriage"]


def triangles(P, T):
    return shapely.polygons(P[T][:, :, :2].astype(float))


def test_it_covers_the_road_once_and_looks_up():
    w, P, T, rows = laid("GB")
    t = triangles(P, T)
    a, b = P[T[:, 1], :2] - P[T[:, 0], :2], P[T[:, 2], :2] - P[T[:, 0], :2]
    assert (a[:, 0] * b[:, 1] - a[:, 1] * b[:, 0] < 0).all()
    road_ = paving.Plan(w)
    paving.kerbs(w, road_)
    whole = road_.asphalt.intersection(road_.box)
    assert shapely.union_all(t).symmetric_difference(whole).area < .01 * whole.area
    assert shapely.area(t).sum() == pytest.approx(whole.area, rel=.01)  # nothing lies twice
    w, P, T, rows = laid("US")  # a suburb: there the tar ends a hand's breadth inside, under a broad gutter
    t = triangles(P, T)
    a, b = P[T[:, 1], :2] - P[T[:, 0], :2], P[T[:, 2], :2] - P[T[:, 0], :2]
    assert (a[:, 0] * b[:, 1] - a[:, 1] * b[:, 0] < 0).all()
    road_ = paving.Plan(w)
    paving.kerbs(w, road_)
    whole = road_.asphalt.intersection(road_.box)
    assert .93 * whole.area < shapely.area(t).sum() < .97 * whole.area


@pytest.mark.parametrize("cc, off", [("GB", .05), ("US", .21)])  # (drawn in under the gutter of a suburb)
def test_every_point_knows_where_it_is_on_its_street(cc, off):
    w, P, T, rows = laid(cc)
    own = P[P[:, 8] != carriage.CODE["junction"]]
    assert (abs(own[:, 5]) <= own[:, 6] + .55).all()
    line = shapely.union_all([s.geom for s in w.data["near"]["segment"][:4]])
    near = np.hypot(*own[:, :2].T) > 8
    d = shapely.distance(shapely.points(own[near, :2].astype(float)), line)
    assert abs(d - abs(own[near, 4])).max() < off
    assert own[:, 7].min() >= 0 and P[:, 9].max() < len(rows)


def test_streets_that_go_on_are_one_way():
    w = town()
    plan = paving.Plan(w)
    paving.sections(w, plan)
    ways = carriage.ways(w, plan)
    assert len(ways) == 2 and max(q.length for q in ways) == pytest.approx(180)


def test_paint_keeps_to_the_road_and_out_of_the_crossing():
    for cc in ("US", "GB", "NL", "JP", "IN"):
        w, P, T, rows = laid(cc)
        S = w.data["paint"]
        assert S.shape[1] == markings.STRIP and np.isfinite(S).all()
        plan = paving.Plan(w)
        paving.kerbs(w, plan)
        ends = np.concatenate([S[:, :2], S[:, 2:4]]).astype(float)
        assert shapely.contains_xy(plan.asphalt.buffer(.3), *ends.T).all(), cc
        assert not (np.hypot(*ends.T) < 2).any(), cc


def test_cars_wait_before_the_crossing_not_on_it():
    w = town("US")
    plan = paving.Plan(w)
    paving.sections(w, plan)
    ways = carriage.ways(w, plan)
    paving.kerbs(w, plan)
    markings.lay(w, plan, ways, [])
    for q in ways:
        assert q.stops
        for s, d in q.stops:
            assert abs(s - 90) > 4 and (90 - s) * d > 0


def test_letters_are_whole():
    for word in ("STOP", "SLOW", "BUS LANE", "ESCUELA", "止まれ"):
        assert all(c in markings.GLYPHS for c in word.replace(" ", ""))


def test_a_street_redder_than_the_rest_from_the_air_is_brick():
    w = town("US")
    near = w.data["near"]["segment"]
    for k in range(10):  # a town has more streets than two
        near.append(type(near[0])(shapely.LineString([(-80 + 16 * k, -90), (-80 + 16 * k, -50)]), dict(near[0].props, names={"primary": f"Side {k}"})))
    g = w.grids[0]
    w.data["aerial"] = np.full((400, 400, 3), .55, np.float32)
    assert not paving.stones(w, paving.Plan(w))
    a = near[0].geom.centroid
    r, c = (int((v - o + g.half) / (2 * g.half) * 400) for v, o in ((a.y, g.cz), (a.x, g.cx)))
    x = [q.geom for q in near[:4] if q.props["names"]["primary"] == "First Street"]
    from rasterio.features import rasterize
    from rasterio.transform import Affine
    on = rasterize([(q.buffer(4), 1) for q in x], (400, 400), transform=Affine(2 * g.half / 400, 0, g.cx - g.half, 0, 2 * g.half / 400, g.cz - g.half)) > 0
    w.data["aerial"][on] *= (1.15, 1, .9)
    plan = paving.Plan(w)
    told = paving.stones(w, plan)
    assert {s.props["names"]["primary"] for s in plan.kerbed if id(s) in told} == {"First Street"}
    assert all(colour == paving.BRICK for _, colour in told.values())


def test_between_the_bends_of_a_winding_street_are_beds_behind_a_wall():
    w = town("US")
    near = w.data["near"]["segment"]
    x = np.linspace(-70, -15, 80)
    near[0].geom = shapely.LineString(np.column_stack([x, 7 * np.sin(x / 4.5)]))
    near[0].props["width_rules"] = [{"value": 5.5, "between": None}]
    plan = paving.Plan(w)
    P, _ = paving.kerbs(w, plan)
    assert w.data["beds"] and all(q.intersection(plan.asphalt).area < .1 for q in w.data["beds"])
    assert (P[:, 5] > paving.LOW - .01).any() and P[P[:, 5] > paving.LOW - .01, 4].max() < .31


def test_paint_goes_round_a_corner_of_the_map_in_a_curve():
    q = carriage.Way([(0, 0), (40, 0), (77, 15)], [[-3, 3, "cars", 0]], "residential", 0, True, .5, 3.0)
    P = markings.Paint()
    P.along(q, [(0, q.length)], 0, .1, "white")
    d = np.array([(r[2] - r[0], r[3] - r[1]) for r in P.rows])
    turn = np.degrees(np.abs(np.diff(np.unwrap(np.arctan2(d[:, 1], d[:, 0])))))
    assert turn.max() < 9 and abs(turn.sum() - 22) < 1.5
    assert all(np.hypot(a[2] - b[0], a[3] - b[1]) < 1e-6 for a, b in zip(P.rows, P.rows[1:]))


def test_no_line_is_painted_over_a_street_that_crosses():
    from photocopy import markings
    way = lambda *c: carriage.Way(np.array(c, float), [[-5, 5, "cars", 0]], "primary", 0, True, .5, 5.0)
    a, b, beside, ends = way((-50, 0), (50, 0)), way((10, -40), (10, 40)), way((-50, 8), (50, 8)), way((-20, 0), (-20, 40))
    got = [(q is a, round(s), round(e)) for q, s, e in markings._over([a, b, beside, ends])]
    assert (True, 55, 65) in got  # and by the one that runs beside it, or the one that ends at it, nothing is shut
    assert sum(first for first, *_ in got) == 1


def test_a_crossing_by_a_corner_runs_up_to_the_kerb():
    w = town()
    plan = paving.Plan(w)
    paving.sections(w, plan)
    q = carriage.ways(w, plan)[0]
    s, half = q.length / 4, q.half
    a, b = markings._spot(q, s, half), markings._spot(q, s, half + 2)
    street = shapely.LineString(q.c).buffer(half, cap_style="flat")
    corner = shapely.union_all([street, shapely.LineString([a, b]).buffer(1, cap_style="flat")])  # the kerb stands two metres back here
    ends = {}
    for name, ground in (("along", street), ("corner", corner)):
        P = markings.Paint()
        markings._crossing(P, q, s, "lines", .3, 1, 0, .5, ground)
        far = [max((np.subtract(p, markings._spot(q, s, 0)) @ np.subtract(a, markings._spot(q, s, 0))) / half for p in ((r[0], r[1]), (r[2], r[3]))) for r in P.rows]
        ends[name] = max(far)
    assert half - .5 < ends["along"] <= half and half + 1.5 < ends["corner"] < half + 2


def test_no_tar_hangs_down_a_bank():
    """Two streets three metres one over the other, by the map's breadths side by side: the tar of the upper one hung over the brink."""
    from photocopy.raster import Grid
    g = Grid(60, 120)
    x, z = g.centres()
    y = np.where(x < 0, .08 * z, .08 * z - np.clip(x, 0, 2) * 1.6) + .1 * np.sin(x * 2)  # (a street that climbs, with a wave in it)
    off = carriage.hung(SimpleNamespace(grids=[g], ground=[y.astype(np.float32)]))
    a, b, c, d = off.bounds
    assert -1.1 < a < .6 and 1.4 < c < 3.1 and off.area == pytest.approx(120 * (c - a), rel=.1)
    leans = np.hypot(*np.gradient(y)) > .6  # and all of the bank goes, to its foot and its brow: scraps as big as a doormat were left leaning along its edge
    assert shapely.contains_xy(off, x.repeat(120, 0) if x.shape[0] == 1 else x, z.repeat(120, 1) if z.shape[1] == 1 else z)[2:-2][leans[2:-2]].all()
    assert carriage.hung(SimpleNamespace(grids=[g], ground=[(.3 * x + .2 * z).astype(np.float32)])) is None  # the steepest street there is
    assert carriage.hung(SimpleNamespace(grids=[g], ground=[np.where(x < 0, 0, -.9).astype(np.float32)])) is None  # a step as high as a table is a ledge


def test_a_road_that_gets_broader_is_still_the_same_tar():
    way = lambda c, seed, name=None, cls="secondary", half=3.0: carriage.Way(np.array(c, float), [[-half, half, "cars", 0]], cls, 0, True, seed, half, name, age=seed)
    first, broad, last, side = way([(0, 0), (200, 0)], .2), way([(200, 0), (260, 2)], .7, half=4.0), way([(320, 4), (260, 2)], .9), way([(200, 0), (200, 80)], .4, cls="residential")
    other = way([(320, 4), (400, 6)], .6, "Elm Street")
    other_ = way([(400, 6), (460, 8)], .1, "Oak Street")
    carriage._one_road([first, broad, last, side, other, other_])
    assert first.seed == broad.seed == last.seed == .2 and broad.age == .2
    assert broad.from_ == 200 and last.from_ == 0  # drawn the other way, it counts from its own end
    assert side.seed == .4 and other_.seed == .1  # round a corner, and where the name changes, it is another
