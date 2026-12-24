"""An old center is told by its shapes, and nothing modern is put there without a word for it (photocopy/quarters.py)."""
from types import SimpleNamespace

import numpy as np
import pytest
import shapely
from shapely import affinity

from photocopy import facades as fa, quarters, roofs
from photocopy.geo import Frame


def lanes(seed=3):
    """Crooked rows of small houses wall to wall, along lanes four metres wide."""
    rng, out = np.random.default_rng(seed), []
    for row in range(-12, 13):
        cut = np.arange(-260, 261, 13.0) + rng.uniform(-3, 3, 41)
        lean = rng.uniform(-3, 3, 41)
        for a, b, s, t in zip(cut, cut[1:], lean, lean[1:]):
            y = row * 20
            out.append(shapely.Polygon([(a, y), (b, y + .12 * (b - a)), (b + t, y + 15), (a + s, y + 14)]))
    return np.array(out, object)


def slabs():
    return np.array([shapely.box(x, y, x + 60, y + 12) for x in range(-280, 280, 90) for y in range(-280, 280, 45)], object)


def world(G, lat=41.9, lon=12.47, **k):
    near = [SimpleNamespace(geom=g, props={"id": str(i), **k}) for i, g in enumerate(G)]
    return SimpleNamespace(frame=Frame(lat, lon), data={"near": {"building": near, "segment": []}, "mid": {"building": []}})


MIDDLE = np.array([[0.0, 0.0], [60.0, -40.0]])


def test_lanes_are_old_and_slabs_are_not():
    assert quarters.old(world(lanes()), "italy", MIDDLE).all()
    assert not quarters.old(world(slabs()), "italy", MIDDLE).any()
    assert not quarters.old(world(lanes()), "us_west", MIDDLE).any()
    assert not quarters.old(world(lanes(), height=60.0), "italy", MIDDLE).any()  # among towers
    assert not quarters.old(world(lanes(), 50.938, 6.955), "germany", MIDDLE).any()  # Cologne was built anew
    assert not quarters.old(world([]), "italy", MIDDLE).any()


def test_corners_off_square():
    square, kite = shapely.box(0, 0, 10, 8), shapely.Polygon([(0, 0), (10, 2), (12, 11), (-2, 9)])
    a, b, c = quarters.skewed(np.array([square, affinity.rotate(square, 31), kite], object))
    assert a == b == 0 and c > .5


@pytest.mark.parametrize("where", sorted(quarters.LANDS))
def test_nothing_modern_in_an_old_center(where):
    rng = np.random.default_rng(1)
    for p in ({}, {"class": "office"}, {"subtype": "commercial"}, {"class": "apartments"}):
        for high, area in ((8, 90), (17, 300), (17, 900), (30, 700), (40, 2500)):
            for _ in range(25):
                f = fa.choose(p, high, area, where, rng, float(rng.random()), old=True)
                assert fa.SINCE.get(f.name, 0) <= 1914, (p, high, f.name)
    assert fa.choose({"facade_material": "glass"}, 17, 900, where, rng, .5, old=True).name == "curtain wall"  # the map says so
    assert fa.choose({}, 57, 50, where, rng, .5, old=True).name == "castle tower"


def test_as_high_as_those_round_it():
    rng = np.random.default_rng(2)
    at, area = rng.uniform(-60, 60, (60, 2)), np.full(60, 200.0)
    told = np.where(np.arange(60) < 20, rng.integers(4, 7, 60), np.nan)
    nobody = np.full(60, np.nan)
    got = quarters.neighbours(at, area, told, nobody, np.isnan(told), range(60))
    assert np.isnan(got[:20]).all() and set(got[20:]) <= {4, 5, 6} and len(set(got[20:])) == 3
    assert np.isnan(quarters.neighbours(at, area, nobody, nobody, np.isnan(told), range(60))).all()


def test_one_floor_on_a_street_of_five_is_doubted():
    G = lanes()
    w = world(G)
    at = shapely.get_coordinates(shapely.centroid(G))
    w.data["near"]["segment"] = [SimpleNamespace(geom=shapely.LineString([(-260, -2), (260, -2)]), props={"subtype": "road", "class": "residential"})]
    told = np.full(len(G), 5.0)
    front, yard = (int(np.argmin(np.hypot(at[:, 0], at[:, 1] - y))) for y in (7, 107))
    told[[front, yard]] = 1
    assert np.flatnonzero(quarters.doubted(w, G, at, shapely.area(G), told, np.ones(len(G), bool))).tolist() == [front]


def test_ranges_round_a_courtyard():
    """A palace's roof rises from the street and falls to the court, covers every wall at the same height, and shows no gable at a corner."""
    house = shapely.Polygon([(0, 0), (46, 0), (46, 38), (0, 38)], [[(14, 13), (32, 13), (32, 25), (14, 25)]])
    for q in (house, affinity.rotate(house, 27), shapely.box(0, 0, 60, 50), shapely.Polygon([(0, 0), (60, 0), (60, 40), (44, 40), (44, 16), (0, 16)])):
        blocks = roofs.ranges(q, 20.0, .32)
        assert q.difference(shapely.union_all([b.poly for b in blocks]).buffer(.02)).area < .1
        top = lambda x, z: max(float(b.top(x, z)) for b in blocks if b.poly.dwithin(shapely.Point(x, z), .05))
        ring = [q.exterior.interpolate(t).coords[0] for t in np.arange(.5, q.exterior.length, 1.7)]
        assert max(abs(top(*p) - 20) for p in ring) < .1
        assert 21 < max(top(*p) for p in shapely.get_coordinates(shapely.segmentize(q.buffer(-6), 2))) < 23


def test_a_palace_on_a_street_is_a_house():
    rng = np.random.default_rng(4)
    name = lambda n: fa.choose({"names": {"primary": n}, "subtype": "entertainment"}, 24, 2400, "italy", rng, .3, old=True).name
    assert name("Palazzo Pamphilj") == "palazzo" and name("Palazzo Vecchio") != "palazzo" and name("Teatro Valle") != "palazzo"


def test_the_square_before_a_great_cathedral_is_old():
    B = lambda i, g, **p: SimpleNamespace(geom=g, props={"id": str(i), **p})
    blocks = [B(1, shapely.box(0, 0, 150, 70), **{"class": "cathedral"}), B(2, shapely.box(-100, -120, 0, -70), num_floors=5, height=30.0), B(3, shapely.box(600, 0, 700, 60), num_floors=5)]
    w = SimpleNamespace(data={"near": {"building": blocks}}, frame=SimpleNamespace(latlon=lambda x, z: (np.full(len(x), 45.46), np.full(len(x), 9.19))))
    assert quarters.old(w, "italy", np.array([[-50., -95.], [650., 30.]])).tolist() == [True, False]
