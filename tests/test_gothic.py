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
    assert len(far.T) < .45 * len(fine.T) < .45 * 390_000  # (20,000 of them where walls are cut along their ledges, for soot.py)
    assert gothic.core(S).area > 2500 and gothic.core(S).within(g.buffer(12))  # (the round of the choir reaches past the square plan above)


def test_who_gets_one():
    class W:
        place, data = {"cc": "FR"}, {}
        frame = type("F", (), dict(latlon=staticmethod(lambda x, z: (49.0, 2.0))))
        height = staticmethod(lambda x, z: np.zeros(np.shape(x)))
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


def outline(turn=0.0):
    """A great church as a map draws one that nobody has taken apart: nave, transept, broad choir with a round end, buttresses all along."""
    def box(a, b, c, d):
        return shapely.box(a, b, c, d)
    choir = shapely.union_all([box(35, -14, 52, 14), shapely.Point(52, 0).buffer(14)])
    g = shapely.union_all([box(0, -9, 24, 9), box(23, -21, 36, 21), choir])
    teeth = [box(u - .6, -10.6, u + .6, 10.6) for u in range(3, 22, 5)] + [box(u - .6, -15.6, u + .6, 15.6) for u in range(40, 52, 5)]
    teeth += [shapely.affinity.rotate(box(64, -.6, 68, .6), t, origin=(52, 0)) for t in range(-75, 80, 15)]
    return shapely.affinity.rotate(shapely.union_all([g, *teeth]), turn, origin=(0, 0))


@pytest.mark.parametrize("turn", [0, -20, 35])
def test_a_church_is_read_off_its_outline(turn):
    g = outline(turn)
    spin = lambda q: shapely.affinity.rotate(q, turn, origin=(0, 0))
    parts = [(dict(height=79, roof_height=20, roof_shape="pyramidal"), spin(shapely.box(19, -1.5, 22, 1.5))), (dict(height=53, roof_height=13, roof_shape="pyramidal"), spin(shapely.box(14, -6, 26, 6))),
             (dict(height=38, roof_height=6, roof_shape="gabled"), spin(shapely.box(27, -4.7, 37, 4.7))), (dict(height=79), g)]
    S = gothic.guess(dict(height=79), g, parts, 5.0, dict(front="gable", rose=0))
    assert abs(S.cross[0] - 29.5) < 1.5 and S.lantern[0] == S.cross[0], "the tower stands over the crossing, though it was drawn from the air and leans"
    assert S.choir[2] == 38 and S.ridge < 40 - 10, "a choir higher than its nave, and a tower clear of the nave by its own breadth"
    assert S.choir[0][0][0] > S.steps[0][0] + 3 and 45 < S.long < 58 and not S.square
    assert S.helm == 53 and S.fleche[1] == 79
    P = np.array(gothic.raise_(S, False).P)
    assert np.isfinite(P).all() and 80 < P[:, 1].max() < 90
    bare = gothic.guess({}, g, [], 5.0, dict(front="gable", rose=0))
    assert 22 <= bare.ridge < 32 and bare.fleche is None and bare.choir, "a needle that nobody tells of is Notre-Dame's"


def test_a_towns_church_by_the_north_sea_is_no_small_notre_dame():
    g = shapely.union_all([outline(), shapely.box(-14, -8, 2, 8)])
    parts = [(dict(height=24), shapely.box(-14, -8, 2, 8)), (dict(height=19, roof_height=7, roof_shape="gabled"), shapely.box(2, -5, 60, 5))]
    S = gothic.guess({}, g, parts, 0.0, dict(front="gable", rose=0, sober=True, wheel=False, kings=-1))
    tower = S.style["bell"]
    assert not S.towers and 1.2 < tower.top / S.ridge < 1.32, "its tower as much higher than the nave as the map says"
    assert S.ridge - S.eave > 1.8 * S.half and S.fleche[1] - S.ridge < 2 * S.half, "steep roofs, and a short turret"
    P = np.array(gothic.raise_(S, False).P)
    assert np.isfinite(P).all() and P[:, 1].max() < tower.top + 4


def test_a_plain_hall_is_no_great_church():
    assert gothic.guess(dict(height=20), shapely.box(0, 0, 60, 20), [], 0.0, {}) is None
    assert gothic.guess(dict(height=20), shapely.union_all([shapely.box(0, 0, 60, 20), *[shapely.box(u, -1, u + 1, 21) for u in range(2, 58, 5)]]), [], 0.0, {}) is None, "no arms"


def test_a_french_cathedral_from_its_outline_has_two_towers_and_shallow_arms():
    box, style = shapely.box, dict(front="gable", rose=0, pair=True)
    teeth = [box(u - .6, -18.6, u + .6, 18.6) for u in range(3, 70, 5)]
    g = shapely.union_all([box(0, -17, 70, 17), box(40, -20.5, 54, 20.5), shapely.Point(70, 0).buffer(17), *teeth])
    known = {"class": "cathedral", "height": 14.6}
    S = gothic.guess(known, g, [], 0.0, style)
    assert abs(S.cross[0] - 47) < 2 and S.ridge > 30, "arms that hardly show, and nobody believes a cathedral 15 m high"
    assert len(S.towers) == 2 and S.towers[0].v == -S.towers[1].v and all(t.top > S.ridge for t in S.towers)
    assert S.wide >= abs(S.towers[0].v) + S.towers[0].b / 2 - .01
    assert np.isfinite(np.array(gothic.raise_(S, False).P)).all()
    assert not gothic.guess(known, g, [], 0.0, {**style, "pair": False}).towers, "only where they are usual, or told"
    told = [(dict(height=60, roof_height=20), box(1, 5, 11, 15)), ({}, box(1, -15, 11, -5))]
    T = gothic.guess(known, g, told, 0.0, {**style, "pair": False}).towers
    assert [t.tip for t in T] == [60, 60], "one of the two has often lost its height"
    middle = [(dict(height=97), box(0, -8, 16, 8))]
    assert gothic.guess(known, g, middle, 0.0, style) is None, "one great tower before the nave is another kind of church"
    assert gothic.guess(known, g, told * 25, 0.0, style) is None, "somebody drew it whole"


def test_a_cathedral_keeps_its_front_where_a_laser_has_measured_the_town(monkeypatch):
    """Troyes: the map has its outline and the laser a point a metre. Raised from the points it was a bare wall; they tell only how high its nave is."""
    from types import SimpleNamespace as N
    from photocopy import buildings, geo
    box = shapely.box
    g = shapely.union_all([box(0, -17, 70, 17), box(40, -20.5, 54, 20.5), shapely.Point(70, 0).buffer(17), *[box(u - .6, -18.6, u + .6, 18.6) for u in range(3, 70, 5)]])
    g = shapely.affinity.translate(g, -35, 0)
    y = np.r_[np.full(500, 18.0), np.full(460, 37.0), np.full(40, 62.0)]
    monkeypatch.setattr(buildings, "_laser", lambda *a: ((y, y, y, 1.0), 30.0))
    w = N(frame=geo.Frame(48.3, 4.0817), place={"cc": "FR"}, data={"lidar": object()}, height=lambda x, z: np.zeros(np.shape(x)))
    S = gothic.find(w, {"class": "cathedral", "height": 12.0}, g, [], 0.0)
    assert S and S.ridge == 37 and S.towers
    assert gothic.find(w, {"class": "church", "height": 12.0}, shapely.affinity.translate(g, 900, 0), [], 0.0) is None, "a parish church is as the laser saw it"


def test_an_abbey_of_unknown_age_is_plain():
    g = outline()
    S = gothic.guess({}, g, [], 0.0, dict(front="gable", rose=0, old=True))
    assert S.old and S.lantern and S.helm > S.lantern[2] + 1.9 * S.lantern[1], "a tower over the crossing under a steep roof"
    P = np.array(gothic.raise_(S, False).P)
    assert np.isfinite(P).all() and P[:, 1].max() < S.helm + 6, "and no spire that nobody saw"


def test_milan_stands_whole_and_its_front_is_on_the_square():
    from photocopy import duomo
    style = gothic.famous(45.4641, 9.1916)
    g = shapely.union_all([shapely.box(0, -30.5, 153, 30.5), shapely.box(78, -40.6, 120, 40.6)])
    S = duomo.scheme([({}, shapely.affinity.translate(g, -99, -10)), ({}, shapely.box(-99, -19.6, -12, -.4))], 0.0, style)
    assert S.e[0] > .99 and abs(S.c[0] + 99) < 1 and abs(S.c[1] + 10) < 1
    M = gothic.raise_(S, False)
    P = np.array(M.P)
    assert 106 < P[:, 1].max() < 110 and P[:, 0].min() > -104 and P[:, 0].max() < 62  # the Madonna's height; nothing far out over the square
    rough = len(M.T)
    assert rough < 170000
    assert gothic.core(S).bounds[2] < 54


def test_where_only_one_tower_was_finished_the_other_ends_at_the_gallery():
    def made(**known):
        S = gothic.Scheme(np.array([0.0, 0.0]), np.array([1.0, 0.0]), 0.0, 80, 7, 26, 38, [(14, 12)], None, [gothic.Tower(6, v, 12, 12, 62, 62) for v in (-13, 13)], 20, 12,
                          style=dict(front="gable", rose=5.0, stone="#c9c2b3", trim="#d3ccbd", lead="#7d8386", kings=-1, known=known))
        gothic.raise_(S, False)
        return S
    S = made(lone=-1)
    assert [t.v for t in S.raised] == [-13] and len(made().raised) == 2
