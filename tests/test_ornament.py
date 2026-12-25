"""Mouldings, openings, letters and what is carved: closed, turned outward, and within what the page can be told."""

import numpy as np
import shapely

from photocopy import buildings, landmarks, ornament as o


def shape(M):
    P, T = np.array(M.P, float), np.array(M.T)
    return P, np.array(M.N, float), np.array(M.U, float), T


def test_a_figure_stands_where_it_is_put_and_looks_the_way_it_is_told():
    M = buildings.Mesh()
    o.statue(M, (10, -4), 20, 5.0, yaw=np.pi / 2, seed=1)  # to +x
    P, N, U, T = shape(M)
    assert abs(P[:, 1].min() - 20) < .05 and 24.5 < P[:, 1].max() < 25.4
    assert np.hypot(P[:, 0] - 10, P[:, 2] + 4).max() < 2
    carved = U[:, 0] >= o.CUT
    front = P[carved & (P[:, 1] < 20.5 + .2)]  # its feet
    assert front[:, 0].max() - 10 > 10 - front[:, 0].min()
    assert np.allclose(np.linalg.norm(N, axis=1), 1, atol=1e-3)


def test_rows_of_figures_get_plainer_past_what_one_building_may_cost():
    M = buildings.Mesh()
    n = []
    for i in range(40):
        a = len(M.T)
        o.statue(M, (i * 5, 0), 0, 4, seed=i)
        n.append(len(M.T) - a)
    assert n[0] > 2000 and n[-1] < 800 and sum(n) < 70000


def test_what_the_page_is_told_fits_its_sixteen_bits():
    M = buildings.Mesh()
    o.column(M, (300.3, -120.7), 0, 27, 1.45)
    o.column(M, (0, 0), 0, 9, .3, "ionic")
    o.opening(M, (0, 0), (1, 0), 5, 12, 0, 30)
    o.opening(M, (0, 0), (1, 0), 5, .3, 0, .4, arch=0)
    U = shape(M)[2]
    assert U.min() >= 0 and U.max() < 655


def test_an_opening_says_how_wide_and_high_it_is():
    M = buildings.Mesh()
    o.opening(M, (0, 0), (1, 0), 5, 3.0, 1, 7, arch=0, frame=0)
    P, _, U, _ = shape(M)
    assert set(U[:, 0] // 20) == {12} and set(U[:, 1] // 32) == {6}
    assert np.allclose(U[:, 0] % 20, P[:, 0] - 3.5) and np.allclose(U[:, 1] % 32, P[:, 1] - 1)


def test_letters_read_left_to_right_and_fit_the_room():
    M = buildings.Mesh()
    o.inscribe(M, (0, 0), (1, 0), 10, 5, 1.0, "PAVLVS V BVRGHESIVS", room=8)
    P, N, _, T = shape(M)
    assert P[:, 0].max() - P[:, 0].min() < 8.2 and abs(P[:, 0].mean() - 10) < 1
    g = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    assert (g[:, 2] > 0).all()


def test_every_inscription_has_its_letters():
    assert all(ch in o.STROKES or ch in " /" for t in landmarks.INSCRIBED.values() for ch in t)
    assert landmarks.inscribed({"name": "Basilica di San Pietro", "names": {"common": {"en": "Saint Peter's Basilica"}}}).startswith("IN/HONOREM")
    assert landmarks.inscribed({"name": "Pizzeria da Marco"}) == ""


def test_a_great_dome_s_ribs_eyes_and_lantern_face_outward():
    M = buildings.Mesh()
    pr = o.dome_profile(21, 0, 25, 12, 5)
    o.great_ribs(M, (0, 0), pr, 16, 1.1, .6)
    o.eye(M, (0, 0), .4, 19, 8, 2.5, 1.1)
    tip = o.great_lantern(M, (0, 0), 5, 25, 15)
    P, N, U, T = shape(M)
    g = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    assert ((g * N[T].mean(1)).sum(1) > -1e-6).all()
    assert tip == 40 and P[:, 1].max() < 41 and U.max() < 655 and len(T) < 9000


def test_the_end_of_a_moulding_keeps_to_its_outline():
    M = buildings.Mesh()
    o.moulding(M, [(0, 0), (10, 0)], [(-.1, 0), (.2, 0), (.2, 1), (1, 1.4), (1, 1.6), (-.1, 1.62)])  # a frieze under a cornice that stands far out
    P, N, _, T = shape(M)
    end = T[np.abs(N[T[:, 0], 0]) > .9]
    q = P[end]
    area = np.linalg.norm(np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0]), axis=1).sum() / 2
    assert abs(area - 2 * (.3 + .4 * .7 + .2 * 1.1 + .02 * .55)) < 1e-6 and M.plain is False
    assert not ((q[:, :, 1] < .9) & (np.abs(q[:, :, 2]) > .21)).any()


def test_the_dragons_on_a_ridge_are_closed_figures():
    for shape in (o.DRAGON, o.BEAST):
        assert shapely.Polygon(shape).is_valid
        M = buildings.Mesh()
        o.cut_out(M, np.array([3.0, 4.0]), np.array([0.0, 1.0]), 10, 2.0, shape, .3)
        P, T, N = np.array(M.P), np.array(M.T), np.array(M.N)
        assert P[:, 1].min() == 10 and abs(P[:, 1].max() - 12) < 1e-6 and np.ptp(P[:, 0]) < .31
        g = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
        assert (np.einsum("ij,ij->i", g, N[T[:, 0]]) > 0).all(), "every face looks out"
        volume = np.einsum("ij,ij->i", P[T[:, 0]] - P.mean(0), g).sum() / 6
        assert abs(volume - shapely.Polygon(shape).area * 4 * .3) < .01


def test_a_mosque_bears_no_cross():
    from photocopy import kit, towers
    moon, same, latin = kit.Kit(), kit.Kit(), kit.Kit()
    o.cross(moon, (0, 0), 10.0, 2.0, form="crescent")
    towers.crescent(same, (0, 0), 10.0, 1.6)
    o.cross(latin, (0, 0), 10.0, 2.0)
    assert len(moon.T) == len(same.T) != len(latin.T)
