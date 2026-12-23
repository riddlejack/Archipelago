"""The carriageway cut to the streets, and the paint on it, on the made-up crossroads of test_paving."""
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
    paving.lay(w)
    return w, *w.data["carriage"]


def triangles(P, T):
    return shapely.polygons(P[T][:, :, :2].astype(float))


def test_it_covers_the_road_once_and_looks_up():
    w, P, T, rows = laid()
    t = triangles(P, T)
    a, b = P[T[:, 1], :2] - P[T[:, 0], :2], P[T[:, 2], :2] - P[T[:, 0], :2]
    assert (a[:, 0] * b[:, 1] - a[:, 1] * b[:, 0] < 0).all()
    road_ = paving.Plan(w)
    paving.kerbs(w, road_)
    whole = road_.asphalt.intersection(road_.box)
    assert shapely.union_all(t).symmetric_difference(whole).area < .01 * whole.area
    assert shapely.area(t).sum() == pytest.approx(whole.area, rel=.01)  # nothing lies twice


def test_every_point_knows_where_it_is_on_its_street():
    w, P, T, rows = laid()
    own = P[P[:, 8] != carriage.CODE["junction"]]
    assert (abs(own[:, 5]) <= own[:, 6] + .55).all()
    line = shapely.union_all([s.geom for s in w.data["near"]["segment"][:4]])
    near = np.hypot(*own[:, :2].T) > 8
    d = shapely.distance(shapely.points(own[near, :2].astype(float)), line)
    assert abs(d - abs(own[near, 4])).max() < .05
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
