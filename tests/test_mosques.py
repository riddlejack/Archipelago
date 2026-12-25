import numpy as np
import pytest
import shapely

from photocopy import buildings as B
from photocopy import facades as fa
from photocopy import landmarks, mosques, ornament as o, towers


def job(wide, long, turn=0.0, near=True, qibla=151.6):
    poly = shapely.affinity.rotate(shapely.box(-long / 2, -wide / 2, long / 2, wide / 2), turn)
    look, fam = landmarks.look("mosque", {"class": "mosque"}, "greece", poly.area, 7, "TR", 41.0)
    return B.Job(poly, -0.5, 0.0, 12.0, 0, None, None, fa.settle(fam, 7), 7, near, {"id": "x", "class": "mosque", "look": look, "qibla": qibla, "cc": "TR"})


def raised(j):
    M = B.Mesh()
    top = towers.mosque(j, M, j.tags["look"], np.random.default_rng(3))[0]
    return np.array(M.P, float), np.array(M.K), top, M


@pytest.mark.parametrize("place, bearing", [((41.0, 29.0), 152), ((-6.2, 106.8), 295), ((33.6, -7.6), 94)])
def test_mecca_lies_where_people_turn(place, bearing):
    assert abs(mosques.qibla(*place) - bearing) < 2


def test_the_hall_is_at_the_end_toward_mecca():
    for turn in (0, 60, 180, 250):
        j = job(58, 115, turn)
        c, d, s, court = mosques.lay(j.poly, 151.6)
        to = np.array([np.sin(np.radians(151.6)), -np.cos(np.radians(151.6))])
        assert d @ to > 0 and c @ d > 25 and abs(s - 58) < 0.1 and abs(court - 57) < 0.2


def test_a_great_mosque_has_the_measures_of_the_famous_one():
    """The one on Istanbul's third hill: 58 m wide, its crown at 53, its minarets at 76."""
    j = job(58, 115)
    P, K, top, M = raised(j)
    lead = P[K == o.SHEET]
    c = mosques.lay(j.poly, 151.6)[0]
    crown = lead[np.hypot(lead[:, 0] - c[0], lead[:, 2] - c[1]) < 3][:, 1].max()
    assert 48 < crown < 56 and 70 < top < 80
    assert np.isfinite(P).all()


def test_a_far_one_costs_a_third_and_a_small_one_is_as_it_was():
    near, far = len(raised(job(41, 84))[3].T), len(raised(job(41, 84, near=False))[3].T)
    assert far < 16000 and far < 0.55 * near
    assert not mosques.fits(job(14, 18))


def test_a_wide_church_cut_through_by_a_court_still_has_its_nave():
    ring = shapely.box(-40, -20, 40, 20).difference(shapely.box(-6, -14, 6, 14))
    look, fam = landmarks.look("church", {"class": "church"}, "italy", ring.area, 7, "IT", 41.9)
    j = B.Job(ring, -0.5, 0.0, 14.0, 0, None, None, fa.settle(fam, 7), 7, False, {"id": "x", "class": "church", "look": look, "cc": "IT"})
    M = B.Mesh()
    landmarks.build(j, M, np.random.default_rng(1))
    assert len(M.T) and np.isfinite(np.array(M.P, float)).all()


def moroccan(poly, **p):
    look, fam = landmarks.look("mosque", {"class": "mosque", **p}, "arid", poly.area, 7, "MA", 34.06, -4.97)
    return B.Job(poly, -0.5, 0.0, 12.0, 0, None, None, fa.settle(fam, 7), 7, True, {"id": "x", "class": "mosque", "look": look, "qibla": 94, "cc": "MA"})


@pytest.mark.parametrize("long, wide, turn", [(38, 27, 0), (38, 27, 33), (14, 9, 10), (95, 60, 70)])
def test_a_mosque_in_morocco_has_aisles_under_tiles_and_one_square_minaret(long, wide, turn):
    """Chefchaouen's had an onion dome of turquoise, 20 m high."""
    j = moroccan(shapely.affinity.rotate(shapely.box(-long / 2, -wide / 2, long / 2, wide / 2), turn))
    assert j.tags["look"].dome == "naves"
    P, K, top, M = raised(j)
    assert np.isfinite(P).all() and 11 <= top <= 61
    high = P[P[:, 1] > 9.5]  # nothing but the minaret stands above the ridges
    assert np.ptp(high[:, 0]) < .3 * top + 1.5 and np.ptp(high[:, 2]) < .3 * top + 1.5
    out = shapely.points(P[:, 0], P[:, 2])
    assert shapely.distance(j.poly, out).max() < 2.5
