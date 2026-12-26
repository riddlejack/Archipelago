"""The Gothic town halls of Brabant and Flanders (photocopy/clothhall.py)."""
import numpy as np
import pytest
import shapely

from photocopy import buildings as B, clothhall, facades as fa

GOTHIC = {"castle": True, "cloth": True, "range": True, "roof_shape": "hipped", "names": {"primary": "Town hall"}}


def hall(high=21.6, tags=GOTHIC, near=True):
    poly = shapely.geometry.polygon.orient(shapely.box(-24, -7, 24, 7), 1)
    street = np.array([[B.SIDE, -1e9, 0, 0, 40]] * 4, float)
    r = B.rings(poly)[0]
    for i in range(4):
        street[i][0] = B.FRONT if abs(r[(i + 1) % 4][0] - r[i][0]) > 20 else B.SIDE
    f = fa.FAMILIES["cloth hall"]
    j = B.Job(poly, 0, 0, high, 0, None, None, f, 7, near, dict(tags))
    j.edges = street
    return B.assemble([j], ["k"])


def test_it_has_an_arcade_tracery_saints_and_dormers():
    m = hall(tags=GOTHIC | {"belfried": True})
    P, T, K = np.asarray(m["position"], float), m["index"].reshape(-1, 3), np.asarray(m["kind"])
    used = np.unique(T)
    assert 20_000 < len(T) < 130_000 and np.isfinite(P[used]).all()
    glass = P[np.unique(T[K[T[:, 0]] == B.GLASS])]
    assert glass[:, 1].min() < 5 and glass[:, 1].max() > 14  # on the ground under the arches, and on both floors over them
    dark = P[np.unique(T[K[T[:, 0]] == 19])]
    assert dark[:, 1].min() < 1 and np.ptp(dark[dark[:, 1] > 19][:, 1]) > 4  # doors, and dormers over one another


def test_a_lower_one_has_two_floors_and_no_arcade():
    tall, low = hall(), hall(14.0)
    assert 5_000 < len(low["index"]) < len(tall["index"])


def test_far_off_it_is_a_plain_house():
    assert len(hall(near=False)["index"]) / 3 < 3_000


@pytest.mark.parametrize("ys,yes", [([20, 20], True), ([20, 26, 20], True), ([20, 24], False), ([8, 8], False)])
def test_which_walls_it_builds(ys, yes):
    from types import SimpleNamespace as NS
    assert clothhall.fits(NS(near=True, tags=GOTHIC), 12, np.linspace(0, 1, len(ys)), ys, 0) == yes
    assert not clothhall.fits(NS(near=True, tags={"castle": True}), 12, [0, 1], [20, 20], 0)


def job(poly, high=22.0):
    poly = shapely.geometry.polygon.orient(poly, 1)
    r = B.rings(poly)[0]
    j = B.Job(poly, 0, 0, high, 0, None, None, fa.FAMILIES["cloth hall"], 7, True, dict(GOTHIC))
    e = np.roll(r, -1, 0) - r
    j.edges = np.array([[B.FRONT if a[0] < -4 and abs(a[1]) < 1 and p[1] < 0 else B.BACK, -1e9, 0, 0, 40] for a, p in zip(e, r)], float)
    return j


def test_one_straight_roof_over_a_front_with_steps_in_it():
    """Brussels: the front steps forth under the tower, and a wing stands behind one half of it. The roof ran round every corner and sagged in the middle."""
    poly = shapely.union_all([shapely.box(-30, -8, 30, 8), shapely.box(-3, 7, 3, 8.8), shapely.box(-30, -30, -12, -7)])
    j = job(shapely.transform(poly, lambda p: p * [1, -1]))
    got = clothhall.roof(j, 22.0, 22.0)
    y = lambda x, z: min(float(b.top(x, z)) for b in got if shapely.dwithin(b.poly, shapely.Point(x, z), .01))
    ridge = [max(y(x, z) for z in np.arange(-7.5, 7.5, .5)) for x in np.arange(-22, 23, 4.0)]
    assert np.ptp(ridge) < .6 and .38 * 22 < min(ridge) - 22 < .62 * 22
    assert abs(shapely.union_all([b.poly for b in got]).area - j.poly.area) < 1  # no hole in it
    where, short = clothhall.door(j)
    assert short and abs(where[0]) < .1 and where[1] < -8


def test_its_corners_carry_turrets_with_gold_at_the_tip():
    m = hall(22.7)
    P, T, K = np.asarray(m["position"], float), m["index"].reshape(-1, 3), np.asarray(m["kind"])
    gold = P[np.unique(T[K[T[:, 0]] == 9])]
    assert len(gold) and gold[:, 0].min() < -21 and gold[:, 0].max() > 21 and 22.7 * 1.6 < gold[:, 1].max() < 22.7 * 1.95
