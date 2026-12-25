"""Railway bridges lie level (grades.py), and London's three bridges at Charing Cross (hungerford.py)."""
from types import SimpleNamespace

import numpy as np
import shapely

from photocopy import bridges, grades, hungerford, kit, spans
from photocopy.bridges import FAMOUS, Bridge
from photocopy.facades import FAMILIES


def deck(a, z, y, half=5.0, rail=False, name=None, **more):
    a, z = np.array(a, float), np.array(z, float)
    L = float(np.hypot(*(z - a)))
    s = np.linspace(0, L, max(3, round(L / 2)) + 1)
    d = (z - a) / L
    c = a + s[:, None] * d
    y = np.interp(s, np.linspace(0, L, len(y)), y)
    b = Bridge(s=s, c=c, n=np.tile([-d[1], d[0]], (len(s), 1)), half=np.full(len(s), half), y=y, low=np.full(len(s), -3.0), road=None, name=name, tags={"bridge": "yes"} | ({"railway": "rail"} if rail else {}), rail=rail, more=more)
    b.outline = bridges._band(b)
    return b


HUMP = [0, 5, 8, 5, 0]


def test_no_railway_climbs_over_a_hump():
    river, on, far = deck((0, 0), (300, 0), HUMP, rail=True), deck((302, 0), (420, 0), [0, 3, 0], rail=True), deck((0, 900), (300, 900), [0, 1, 1.5, 1, 0], rail=True)
    was = far.y.copy()
    done = grades.railways([river, on, far])
    assert len(done) == 2 and (far.y == was).all(), "a gentle one by itself stays"
    assert river.y.min() > 6 and np.abs(np.gradient(river.y, river.s)).max() < .0125, "it lies as high as it has to, all the way"
    assert abs(on.y[0] - river.y[-1]) < .1 and on.y[-1] > 4, "and so does the viaduct it runs on into"


def test_a_deck_the_laser_saw_and_a_road_stay_as_they_are():
    seen, road = deck((0, 0), (300, 0), HUMP, rail=True, seen=True), deck((0, 400), (300, 400), HUMP)
    road.road = (-3, 3)
    was = seen.y.copy(), road.y.copy()
    assert not grades.railways([seen, road]) and not grades.alongside([seen, road])
    assert (seen.y == was[0]).all() and (road.y == was[1]).all()


def test_a_footbridge_along_a_railway_bridge_lies_as_high_as_it_does():
    rail, foot, off = deck((0, 0), (300, 0), HUMP, rail=True), deck((290, 9), (20, 9), HUMP, half=2.0), deck((0, 60), (300, 60), HUMP, half=2.0)
    grades.railways([rail, foot, off])
    assert [b is foot for b in grades.alongside([rail, foot, off])] == [True]
    assert np.ptp(foot.y) < 1.8 and 0 < rail.y.max() - foot.y.max() < 1


def thames():
    """The three bridges as the map has them, on a frame of plain metres round the southern brick pier."""
    where = {hungerford.SOUTH: (0.0, 0.0), hungerford.NORTH: (206.0, 0.0)}
    frame = SimpleNamespace(xz=lambda lat, lon: where[lat, lon])
    fact = lambda n: dict(next(f for rx, _, f in FAMOUS if f.get("build") == n))
    B = []
    for name, build, a, z, half in (("Hungerford Bridge", "hungerford", (-105, 0), (241, 0), 15.7), ("Golden Jubilee Bridge", "jubilee", (-77, 27), (240, 24), 2.35), ("Golden Jubilee Bridge", "jubilee", (245, -29), (-77, -25), 2.35),
                                    ("Golden Jubilee Bridges", "jubilee", (247, -29), (247, -50), 1.5)):
        b = deck(a, z, HUMP, half, build == "hungerford", name, water=-8.0)
        f = fact(build)
        b.kind = f.pop("kind")
        b.more |= f
        B.append(b)
    w = SimpleNamespace(frame=frame, origin_elevation=5.5, height=lambda x, z: np.where((np.asarray(x) > -80) & (np.asarray(x) < 200), -9.0, -1.0), note=lambda *a: None)
    hungerford.settle(w, B)
    return B


def drawn(b):
    M = kit.Kit(kit.skins(spans.family(b, "britain", FAMILIES["church"])), -8.0)
    (hungerford.railway if b.more["build"] == "hungerford" else hungerford.footbridge)(M, b, "britain", np.random.default_rng(0))
    return M


def test_the_bridges_at_charing_cross_lie_level_side_by_side():
    rail, down, up, stairs = B = thames()
    assert all(np.ptp(b.y) == 0 for b in B[:3]) and .5 < rail.y[0] - down.y[0] < 1.2 and down.y[0] == up.y[0]
    assert "build" not in stairs.more and stairs.y.max() == down.y[0] and stairs.y.min() < 0, "stairs that bear the name are stairs, and come down"
    assert [bridges._known(n) for n in ("Hungerford Bridge", "Golden Jubilee Bridges")] == [i for i, (_, _, f) in enumerate(FAMOUS) if f.get("build") in ("hungerford", "jubilee")]


def test_the_golden_jubilee_bridges_hang_from_pylons_that_lean_away_from_the_trains():
    rail, down, up, _ = thames()
    for b, e in ((down, 1), (up, -1)):
        M = drawn(b)
        P = np.array(M.P)
        level = b.more["level"]
        high = P[P[:, 1] > level + 20]
        assert high[:, 1].max() < level + 25 and len(high), "some 25 m from foot to tip"
        for a in (-51.5, 51.5, 103, 154.5):
            head, foot = high[np.abs(high[:, 0] - a) < .5], P[(np.abs(P[:, 0] - a) < .7) & (np.abs(P[:, 1] - level + 6) < 1.2)]
            assert len(head) and e * head[:, 2].mean() - 3 > np.min(e * foot[:, 2]) > 15.7, "from between train and deck out over the deck"
        stays = [m for m in M.members if abs(m[3] - .055) < 1e-6]
        assert len(stays) == 7 * 28, "28 to a pylon; with four back from each that is all but the 228 of a bridge"
        assert all(abs(m[5] - level + .88) < .05 for m in stays), "every one ends at the deck"
        assert not [q for q in P if level - 6 < q[1] < level - 2 and abs(abs(q[2]) - 25) < .5 and 60 < q[0] < 95], "no pier of concrete between two pylons"


def test_the_railway_bridge_is_green_without_and_cream_within():
    rail = thames()[0]
    M = drawn(rail)
    level = rail.more["level"]
    outer = [m for m in M.members if abs(abs(m[2]) - hungerford.SIDE - .3) < .01 and abs(m[2] - m[6]) < .01 and m[8] == kit.BOX]
    assert len(outer) > 300 and sum(m[9] == hungerford.GREEN for m in outer) > .9 * len(outer)
    inner = [m for m in M.members if abs(abs(m[2]) - hungerford.SIDE + .3) < .01 and abs(m[2] - m[6]) < .01 and m[8] == kit.BOX]
    assert not any(m[9] == hungerford.GREEN for m in inner)
    top = max(max(m[1], m[5]) for m in M.members) - level
    assert 3 < top < 3.6, "straight girders, no arch over the train"
    P = np.array(M.P)
    turret = P[P[:, 1] > level + 6]
    assert len(turret) and np.abs(turret[:, 0]).max() < 6, "turrets on the southern brick pier only"


def test_a_hungerford_bridge_elsewhere_is_only_a_bridge():
    b = deck((5000, 5000), (5300, 5000), HUMP, rail=True, name="Hungerford Bridge", build="hungerford")
    w = SimpleNamespace(frame=SimpleNamespace(xz=lambda lat, lon: (0.0, 0.0) if lat == hungerford.SOUTH[0] else (206.0, 0.0)), origin_elevation=0.0, height=lambda x, z: np.zeros(np.shape(x)), note=lambda *a: None)
    hungerford.settle(w, [b])
    assert "build" not in b.more and b.kind == "truss" and np.ptp(b.y) > 5
