"""Great classical fronts: passages one can see into, ledges that step out over what carries them, slopes and feet with the same mouldings as the rest."""

import math

import numpy as np
import shapely

from photocopy import buildings, classical, ornament as o, passages


def shape(M):
    P, T = np.array(M.P, float), np.array(M.T)
    return P, np.array(M.N, float), np.array(M.U, float), T


def outward(M, least=-1e-6):
    P, N, _, T = shape(M)
    g = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    return ((g * N[T].mean(1)).sum(1) > least).all()


class Plot:
    """As much of a buildings.Job as a passage asks for."""

    def __init__(self, poly, room, beside=-1e9):
        self.ground, self.poly = 3.0, poly
        n = len(poly.exterior.coords) - 1
        self.edges = np.array([[0, beside, 0.0, 0.0, room]] * n, float)


def house(deep, room=9.0, beside=-1e9):
    """A block 30 m long and `deep` through; its front runs along x at z = 0 and looks to +z."""
    ring = [(0, 0), (30, 0), (30, -deep), (0, -deep)]
    j = Plot(shapely.Polygon(ring), room, beside)
    r = np.array(ring, float)
    d = np.roll(r, -1, 0) - r
    L = np.hypot(*d.T)
    M = buildings.Mesh()
    for i in range(4):
        M.upright(tuple(r[i]), tuple(r[(i + 1) % 4]), 0, 20, 20, o.BLANK)
    M.inside = (j.poly, j, (r, d / L[:, None], L))
    return M


def crossed(M, p, q):
    """How many triangles a straight line from p to q goes through."""
    P, _, _, T = shape(M)
    p, d = np.array(p, float), np.array(q, float) - np.array(p, float)
    a, e, f = P[T[:, 0]], P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]
    h = np.cross(d, f)
    k = (h * e).sum(1)
    k[np.abs(k) < 1e-12] = 1e-12
    s = p - a
    u, c = (h * s).sum(1) / k, np.cross(s, e)
    v, t = c @ d / k, (c * f).sum(1) / k
    return int(((u >= 0) & (v >= 0) & (u + v <= 1) & (t >= 0) & (t <= 1)).sum())


def opened(M, top=12.0, w=6.0):
    way = passages.behind(M, (0, 0), (1, 0), 14.7, w, 3.0)
    first = len(M.T)
    passages.passage(M, (0, 0), (1, 0), 14.7, w, top, **way)
    k = len(M.T) - first
    passages.open_all(M)
    return way, k


def test_a_passage_goes_down_to_the_ground_and_out_at_the_far_side():
    M = house(18)
    assert crossed(M, (14.3, 5, 3), (14.3, 5, -25)) == 2
    way, k = opened(M)
    assert way["through"] and abs(way["foot"] - .06) < 1e-9 and abs(way["deep"] - 18) < .1
    assert crossed(M, (14.3, 5, 3), (14.3, 5, -25)) == 0  # the day is seen through it
    assert crossed(M, (5, 5, 3), (5, 5, -25)) == 2  # and the walls stand where they stood
    assert k < 6000


def test_a_passage_with_somebody_s_wall_behind_it_ends_in_the_shade():
    M = house(18, room=0.0, beside=25.0)
    way, _ = opened(M)
    assert not way["through"] and way["deep"] <= passages.CLOSED
    assert crossed(M, (14.3, 5, 3), (14.3, 5, -25)) >= 2
    P, _, U, _ = shape(M)
    lit = (U[:, 0] >= o.CUT) & (P[:, 2] < 0.1)
    day = (U[:, 0] - o.CUT) / 40
    assert day[lit & (P[:, 2] > -1)].mean() > 2.5 * day[lit & (P[:, 2] < -11)].mean()  # the further in, the darker


def test_what_a_passage_is_built_of_looks_into_it():
    M = buildings.Mesh()
    passages.passage(M, (0, 0), (1, 0), 0, 6.0, 12.0, 0.0, 0.0, 14.0, True)
    assert outward(M)
    assert shape(M)[2].max() < 655


def test_a_hole_leaves_the_rest_of_a_wall_as_it_was():
    M = buildings.Mesh()
    M.upright((0, 0), (20, 0), 0, 15, 15, o.BLANK)
    passages.bore(M, (0, 0), (1, 0), np.array(o.arc(5, 0, 9, 2, 16)) + (10, 0), -1, 1, [])
    P, _, U, T = shape(M)
    q = P[T]
    area = np.linalg.norm(np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0]), axis=1).sum() / 2
    hole = shapely.Polygon(o.arc(5, 0, 9, 2, 16)).area
    assert abs(area - (300 - hole)) < 1e-3
    assert np.allclose(U[:, 0] - U[0, 0], P[:, 0] - P[0, 0])  # its stones lie where they lay


def test_a_ledge_steps_out_over_a_flat_column_and_round_the_corner():
    path = [(0, 0), (12, 0), (30, .1), (30, -14)]  # a front of two pieces that are all but one, and the wall round its right corner
    p = classical.stepped(path, False, [(11.5, 0, 2.0, .8)], [(30, .1, (0, 1), 3.5, .8)])
    x = np.array(p)
    assert (np.abs(x[:, 1] - .8) < .1).sum() >= 4  # out over the one that stands where the pieces meet
    assert abs(x[:, 1].max() - .9) < .03 and np.allclose(x[np.argmax(x[:, 0] * 10 + x[:, 1])], (30, .9), atol=.03)
    assert not any(math.dist(q, (30, .1)) < .05 for q in p)  # what comes round the corner starts further out


def test_a_pediment_s_slopes_carry_the_ledge_under_it():
    M = buildings.Mesh()
    o.pediment(M, (0, 0), (20, 0), 10, 3.5, .5, 0, ledge=5.0)
    P, N, _, T = shape(M)
    K = 5 * o.LEDGE[-1][0]
    assert outward(M)
    assert abs(P[:, 0].min() + K) < 1e-6 and abs(P[:, 0].max() - 20 - K) < 1e-6  # it starts from the outer edge of that ledge
    assert len({round(float(z), 2) for z in P[:, 2]}) >= len(o.LEDGE) - 3  # and goes out in as many steps


def test_rolls_are_round_and_turn_their_corners():
    M = buildings.Mesh()
    o.pilaster(M, (0, 0), (1, 0), 5, 2.4, 0, 20, .45, rich=False)
    assert outward(M, -1e-5)
    P, N, _, _ = shape(M)
    foot = (P[:, 1] > .5) & (P[:, 1] < 1.25)
    assert len({tuple(np.round(n, 2)) for n in N[foot & (np.abs(N[:, 0]) < .01)]}) > 12  # its light goes round
    side = foot & (np.abs(N[:, 0]) > .7)
    assert side.any() and P[side, 2].max() > .5  # and it comes back to the wall at either side


def test_a_flat_column_s_capital_flares_and_is_undercut():
    z = o._pack()
    p, a = z["nqp"] / 2000, z["nqa"] / 255
    low, high = np.ptp(p[(p[:, 1] < .15), 0]), np.ptp(p[(p[:, 1] > 1.5) & (p[:, 1] < 2.1), 0])
    assert high > 1.3 * low
    for k in ("nqa", "nca"):  # soot in the hollows, daylight on the leaves
        d = z[k] / 255
        assert (d < .15).mean() > .12 and (d > .8).mean() > .2


def test_a_panel_of_scrolls_is_one_piece_that_fills_its_frame():
    z = o._pack()
    p, t = z["nvp"] / 20000, z["nvt"].astype(int)
    assert np.allclose(p[:, 0].min(), -1, atol=.01) and np.allclose(p[:, 1].max(), 1, atol=.01)
    seen, todo = set(), [int(t[0, 0])]
    beside = {}
    for a, b, c in t.tolist():
        for u, v in ((a, b), (b, c), (c, a)):
            beside.setdefault(u, []).append(v)
            beside.setdefault(v, []).append(u)
    while todo:
        k = todo.pop()
        if k not in seen:
            seen.add(k)
            todo += beside[k]
    assert len(seen) == len(set(t.ravel().tolist()))
    M = buildings.Mesh()
    classical.scrolls(M, (0, 0), (1, 0), 5, 3.0, 2, 3.5)
    U = shape(M)[2]
    assert (U[U[:, 0] >= o.CUT, 1] == 1).all()  # of the wall's stone


def test_gates_stand_on_a_sill_with_a_rail_at_the_foot():
    M = buildings.Mesh()
    classical.gates(M, (0, 0), (1, 0), 5, 4.0, 1.0, 9.0)
    P, _, _, T = shape(M)
    iron = np.array(M.K) == o.IRON
    assert P[~iron][:, 1].max() < 1.2 and iron.sum() > 500  # the sill is of stone
    low = iron & (P[:, 1] > 1.3) & (P[:, 1] < 1.5)
    assert np.ptp(P[low, 0]) > 3.9
    assert len(T) < 9000


def test_words_stand_where_the_stone_was_cut():
    M = buildings.Mesh()
    back = lambda x: 0.0 if 10 < x < 20 else .5
    o.inscribe(M, (0, 0), (1, 0), 15, 0, 1.0, "IN/ROMA·MD/CXII", room=30, back=back)
    x = np.array(M.P)[:, 0]
    assert ((x < 10) | (x > 10.1)).all() and (x < 10).any() and (x > 20).any()
    assert o._set([1, 1, 1, 1], [(0, 10), (10, 20)], .2, 1.0)[1] == [0, 2, 4]  # and with nothing told, as evenly as they can
