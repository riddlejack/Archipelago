"""The great cathedrals (gothic.py): read from a map's parts, and raised."""
import numpy as np
import pytest
import shapely

from photocopy import gothic
from photocopy import kit as K


def plan(turn=0.0, at=(0.0, 0.0), spires=False):
    """A cathedral as the map draws one: nave, transept, two towers, aisles, chapels, a slender spire."""
    def part(x0, z0, x1, z1, h, **more):
        g = shapely.affinity.translate(shapely.affinity.rotate(shapely.box(x0, z0, x1, z1), turn, origin=(0, 0)), *at)
        return dict(height=h, **more), g
    P = [part(-45, -7, 55, 7, 45, roof_height=12, roof_shape="gabled"), part(3, -24, 17, 24, 45, roof_height=12, roof_shape="gabled"), part(-45, -13, 50, 13, 21), part(-45, -19, 50, 19, 11),
         part(8, -2, 12, 2, 94, min_height=44)]
    for s in (-1, 1):
        P.append(part(-58, s * 14 - 7, -44, s * 14 + 7, 66))
        if spires:
            P.append(part(-56, s * 14 - 5, -46, s * 14 + 5, 130, min_height=66, roof_height=50, roof_shape="pyramidal"))
    whole = shapely.union_all([g for _, g in P])
    return dict(height=94, **{"class": "cathedral", "subtype": "religious"}), whole, P


@pytest.mark.parametrize("turn", [0, 25, 160, -80])
def test_a_plan_is_read_whichever_way_it_lies(turn):
    p, g, parts = plan(turn, (30, -12))
    S = gothic.read(p, g, parts, 5.0, {})
    assert S.ridge == 45 and S.eave == 33 and abs(S.half - 7) < .3
    assert [t.top for t in S.towers] == [66, 66] and all(t.u < 10 for t in S.towers), "the towers stand to the west, whatever way the map's axis ran"
    assert len(S.steps) == 2 and S.steps[0][0] > S.steps[1][0] and S.steps[0][1] < S.steps[1][1]
    assert abs(S.cross[0] - 68) < 1 and S.fleche[1] == 94
    x, z = S.w(S.cross[0], 0)
    a = np.radians(turn)
    assert np.hypot(x - 30 - 10 * np.cos(a), z + 12 - 10 * np.sin(a)) < 1


def test_a_parish_church_is_not_one():
    p, g, parts = plan()
    assert gothic.read(p, g, [({**q, "height": q["height"] * .5}, h) for q, h in parts], 0, {}) is None
    assert gothic.famous(48.8530, 2.3499)["name"].endswith("Paris") and gothic.famous(48.86, 2.36) is None


@pytest.mark.parametrize("front,spires", [("tier", False), ("gable", False), ("spire", True)])
def test_it_is_raised(front, spires):
    p, g, parts = plan(spires=spires)
    S = gothic.read(p, g, parts, 5.0, dict(front=front, rose=0 if spires else 4.8))
    fine, far = gothic.raise_(S), gothic.raise_(S, False)
    for M in (fine, far):
        P, N = np.array(M.P), np.array(M.N)
        assert np.isfinite(P).all() and np.isfinite(N).all() and np.abs(np.linalg.norm(N, axis=1) - 1).max() < .02
        assert 128 < P[:, 1].max() < 138 if spires else 97 < P[:, 1].max() < 103
        assert P[:, 1].min() > 3.5 and not (set(M.K) - set(M.wear)), "every kind of surface has its stuff"
    assert len(far.T) < .45 * len(fine.T) < .45 * 330_000
    assert gothic.core(S).area > 2500 and gothic.core(S).within(g.buffer(12))  # (the round of the choir reaches past the square plan above)


def test_who_gets_one():
    class W:
        place = {"cc": "FR"}
        frame = type("F", (), dict(latlon=staticmethod(lambda x, z: (49.0, 2.0))))
        height = staticmethod(lambda x, z: np.zeros(1))
    p, g, parts = plan()
    S = gothic.find(W, p, g, parts, None)
    assert S and S.style["front"] == "gable"
    assert gothic.find(W, {**p, "class": "church"}, g, parts, 0) is None, "a church with no name of its own is churches.py's"
    assert gothic.find(W, p, g, parts[:4], 0) is None, "no towers"
    W.place = {"cc": "IT"}
    assert gothic.find(W, p, g, parts, 0) is None


def test_a_flat_east_end_and_a_tower_over_the_crossing():
    p, g, parts = plan()
    parts = [t for t in parts[:4] + parts[5:]] + [(dict(height=70), shapely.box(0, -10, 20, 10)), (dict(height=11), shapely.box(-45, -19, 55, 19))]
    S = gothic.read(p, shapely.union_all([q for _, q in parts]), parts, 0, {})
    assert S.square and S.lantern and S.lantern[2] == 70 and S.fleche is None
    M = gothic.raise_(S, False)
    assert np.isfinite(np.array(M.P)).all() and np.array(M.P)[:, 1].max() > 70
