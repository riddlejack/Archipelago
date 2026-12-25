"""The free towns' own palaces in Italy: told by name and region, and no Renaissance front on them (photocopy/communes.py)."""
import types

import numpy as np
import pytest
import shapely

from photocopy import buildings, classical, communes, facades as fa, landmarks, masses

FLORENCE, SIENA, BOLOGNA, ROME = (43.77, 11.256), (43.318, 11.332), (44.494, 11.343), (41.9, 12.473)


@pytest.mark.parametrize("name,at,yes", [
    ("Palazzo Vecchio", FLORENCE, True), ("Palazzo del Podestà", BOLOGNA, True), ("Palazzo Pubblico", SIENA, True), ("Bargello", FLORENCE, True),
    ("Palazzo dei Priori", (43.11, 12.388), True), ("Palazzo Comunale", (43.88, 10.77), True), ("Palazzo Comunale", ROME, False), ("Palazzo Strozzi", FLORENCE, False),
    ("Palazzo Pitti", FLORENCE, False), ("Hotel Palazzo Vecchio", FLORENCE, False), ("", FLORENCE, False)])
def test_a_name_tells_them(name, at, yes):
    assert communes.one(dict(name=name), 900, "IT", *at) is yes
    assert not communes.one(dict(name=name), 900, "ES", *at)


def test_each_region_has_its_own_walls():
    skin = lambda at, **p: communes.family(*at, p).skin
    assert skin(FLORENCE) == fa.RUBBLE and skin(SIENA) == skin(BOLOGNA) == fa.BRICK
    assert skin(FLORENCE, facade_material="brick") == fa.BRICK  # the map's word wins
    f = communes.tower_house(dict(name="Torre dei Mannelli"), 60, 18, "IT", *FLORENCE)
    assert f is fa.FAMILIES["tower house"] and communes.tower_house(dict(name="Torre dei Mannelli"), 60, 18, "FR", *FLORENCE) is None
    tall = communes.tower_house(dict(name="Torre degli Scappi"), 73, 39, "IT", *BOLOGNA)
    assert tall.skin == fa.BRICK and tall.ww < f.ww
    assert communes.tower_house(dict(name="Via Torre dei Conti"), 60, 24, "IT", *FLORENCE) is None


def job(poly, at, near=True, parts=(), **tags):
    M = buildings.Mesh()
    j = types.SimpleNamespace(poly=poly, tags=dict(what="commune", at=at, num_floors=4, parts=list(parts), **tags), ground=0.0, base=-1.0, height=16.0, min_height=0, near=near, laser=None, edges=None, seed=3)
    return j, M, communes.raise_one(j, M, landmarks.Look("commune"), np.random.default_rng(1))


def windings(M):
    P, N, T = np.array(M.P, float), np.array(M.N, float), np.array(M.T)
    a, b, c = P[T[:, 0]], P[T[:, 1]], P[T[:, 2]]
    s = (np.cross(b - a, c - a) * N[T[:, 0]]).sum(1)
    assert np.isfinite(P).all()
    return (s < -1e-9).sum(), (s > 1e-9).sum()


@pytest.mark.parametrize("at", [FLORENCE, SIENA, BOLOGNA])
@pytest.mark.parametrize("near", [True, False])
def test_it_stands_with_a_court_and_a_tower(at, near):
    yard = shapely.box(-14, -8, 14, 8)
    poly = shapely.Polygon([(-30, -20), (28, -22), (31, 19), (-27, 23)], [yard.exterior.coords])
    tower = shapely.box(-4, 12, 4, 20)
    j, M, (top, *_) = job(poly, at, near, [(dict(height=80.0), tower)])
    against, good = windings(M)
    assert min(against, good) == 0 and max(against, good) < 60000
    assert top == pytest.approx(80, abs=1)
    P = np.array(M.P, float)
    deep = shapely.contains_xy(yard.buffer(-1.5), P[:, 0], P[:, 2])
    assert not deep.any()  # the court stays open
    body = P[~shapely.contains_xy(tower.buffer(3), P[:, 0], P[:, 2])]
    assert 18 < body[:, 1].max() < 42


def test_a_wall_far_off_costs_little():
    poly = shapely.box(-20, -12, 20, 12)
    assert len(job(poly, FLORENCE, False)[1].T) < .5 * len(job(poly, FLORENCE)[1].T)


def test_no_hole_at_a_palaces_corner_and_level_eaves():
    """What the map's parts leave of an outline kept rounded corners, whose short sides got no wall."""
    poly = shapely.Polygon([(0, 0), (60, 4), (64, 70), (30, 60), (28, 40), (-4, 38)])
    j = types.SimpleNamespace(poly=poly, tags={}, ground=0.0, base=-.5, height=18.0, seed=1)
    out = masses.from_parts(j, [(dict(height=50.0), shapely.box(20, 20, 28, 28))], 18.0)
    rest = max(out, key=lambda m: m.poly.area)
    for c in poly.exterior.coords:
        assert min(np.hypot(c[0] - x, c[1] - z) for x, z in rest.poly.exterior.coords) < .02
    eaves = [float(rest.top(x, z)) for x, z in poly.exterior.coords]
    assert max(eaves) - min(eaves) < .01


def test_the_ground_storey_meets_the_wall_above_it():
    poly = shapely.box(0, 0, 40, 24)
    M = buildings.Mesh()
    j = types.SimpleNamespace(poly=poly, tags={}, ground=0.0, base=-.5, height=16.0, min_height=0, near=True, laser=None, edges=None, seed=1)
    q = classical.Order(16.0)
    s = masses.Side((40.0, 0.0), (-1.0, 0.0), 40.0, 0.0, 16.0, 16.0, False, 1, 0)
    classical.wall(M, j, s, 16.0, q, landmarks.Look("palace"), False, near=False)
    P, T = np.array(M.P, float), np.array(M.T)
    tall = [(P[t][:, 1].min(), P[t][:, 1].max()) for t in T if np.ptp(P[t][:, 0]) > 30]
    assert min(a for a, _ in tall) == 0 and any(abs(b - q.base) < 1e-6 for _, b in tall) and any(abs(a - q.base) < 1e-6 for a, _ in tall)


def test_florences_palaces_are_of_brown_stone_or_straw_plaster():
    from photocopy import vernacular
    home = vernacular.local(dict(cc="IT"), *FLORENCE)
    assert home.name.startswith("Florence")
    pick = lambda area, home=home: fa.choose(dict(name="Palazzo Strozzi"), 24, area, "italy", np.random.default_rng(1), .4, home=home)
    assert pick(2300).skin == fa.ASHLAR and pick(300).skin == fa.STUCCO and pick(2300, vernacular.local(dict(cc="IT"), *ROME)).skin == fa.STUCCO


def test_siena_lays_its_square_in_nine_fields_of_brick():
    f = lambda g, **p: types.SimpleNamespace(geom=g, props=p)
    fan = shapely.Point(0, 0).buffer(60).intersection(shapely.box(-90, -90, 90, 0))  # half a disc, with the palace along its straight side
    hall = f(shapely.box(-30, 8, 30, 40), names=dict(primary="Palazzo Pubblico"))

    def world(cc, at, said):
        w = types.SimpleNamespace(frame=types.SimpleNamespace(lat=at[0], lon=at[1]), place=dict(cc=cc), data=dict(near=dict(building=[hall], land_use=[f(fan, **{"class": "pedestrian", "surface": said})])))
        return w, communes.shell(w)
    w, laid = world("IT", SIENA, "paving_stones")
    assert abs(laid - fan.area) < 2
    brick = [q["geom"] for q in w.data["grounds"] if q["laid"] == "herringbone"]
    ribs = [q["geom"] for q in w.data["grounds"] if q["laid"] == "stone"]
    assert len(ribs) == 8 and abs(sum(q.area for q in brick + ribs) - fan.area) < 2
    ends = shapely.union_all(ribs).intersection(shapely.Point(0, 0).buffer(50).exterior)
    assert len(ends.geoms) == 8  # all the way to the rim
    assert not any(world(*q)[1] for q in (("IT", FLORENCE, "paving_stones"), ("FR", SIENA, "paving_stones"), ("IT", SIENA, "asphalt")))
