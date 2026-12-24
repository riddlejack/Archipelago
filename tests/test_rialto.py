"""The Rialto Bridge: made one out of the ways a map draws, and built by measured heights."""
import types

import numpy as np
import shapely

from photocopy import bridges, buildings, kit, rialto
from photocopy.facades import FAMILIES


def way(v, half, length=50.0, back=False):
    s = np.linspace(0, length, 12)
    c = np.column_stack([s - length / 2, np.full(12, v)])
    if back:
        c = c[::-1].copy()
    return bridges.Bridge(s=s, c=c, n=np.tile([0, -1.0 if back else 1.0], (12, 1)), half=np.full(12, half), y=np.full(12, 3.0), low=np.full(12, -.3), road=None, name="Ponte di Rialto", tags={},
                          kind="arch", more={"build": "rialto", "water": -.3}, outline=shapely.LineString(c).buffer(half, cap_style="flat"))


def made():
    other = way(80, 2)
    other.name, other.more = "", {}
    c = np.column_stack([np.zeros(6), np.linspace(-9, 9, 6)])
    across = bridges.Bridge(s=c[:, 1] + 9, c=c, n=np.tile([1.0, 0], (6, 1)), half=np.full(6, 1.5), y=np.full(6, 3.0), low=np.full(6, -.3), road=None, name="Ponte di Rialto", tags={}, kind="covered",
                            more={}, outline=shapely.LineString(c).buffer(1.5, cap_style="flat"))
    B = [across, way(1.0, 3.5, 69.0), way(-9.85, 1.5), way(9.85, 1.5, back=True), other]
    rialto.settle(types.SimpleNamespace(height=lambda x, z: np.full(np.shape(x), .9)), B)
    return B


def test_the_flights_of_stairs_on_the_map_are_one_bridge():
    B = made()
    assert len(B) == 2
    b = next(b for b in B if b.name)
    assert abs(float(b.at(b.more["mid"])[1])) < .01 and abs(float(b.at(b.more["mid"])[0])) < .01  # half way between the outer stairs
    assert b.half.min() == rialto.HALF and 50 < b.length < 60
    assert abs(float(b.deck(b.more["mid"])) - (-.3 + rialto.CROWN)) < 1e-6
    assert np.allclose(b.y[[0, -1]], .94, atol=.01)  # the street's height
    assert (np.abs(np.diff(b.y)) < .19).all()  # steps one can climb
    assert len(b.strips) == 3 and all(q[3] == "foot" for q in b.strips)


def test_the_shops_the_map_holds_as_houses_are_not_built_a_second_time():
    w = types.SimpleNamespace(data={"bridges": made(), "near": {}})
    own = shapely.union_all(buildings._bridges_own(w))
    assert own.contains(shapely.box(-20, 4, -13, 9)) and own.contains(shapely.box(13, -9, 20, -4))
    assert not own.intersects(shapely.box(-5, 78, 5, 82))  # a bridge like any other keeps what stands on it


def test_the_arch_is_open_and_the_shops_are_not_in_the_way():
    b = next(b for b in made() if b.name)
    M = kit.Kit(kit.skins(FAMILIES["church"]), -.3)
    rialto.rialto(M, b, "italy", np.random.default_rng(1))
    P, T = np.array(M.P, float), np.array(M.T)
    mid = P[T].mean(1)
    a, v, h = mid[:, 0], np.abs(mid[:, 2]), mid[:, 1] + .3
    assert not ((np.abs(a) < 12) & (v < 11) & (h > .2) & (h < 2)).any()  # boats pass
    assert not ((np.abs(a) < 3) & (v < 2.7) & (h > rialto.CROWN + .1) & (h < rialto.CROWN + 5)).any()  # and people, between the porticos
    assert abs(P[:, 1].max() + .3 - rialto.CROWN - 8.9) < .5  # the gable, as high over the landing as on the photograph
    f = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    assert (np.einsum("ij,ij->i", f, np.array(M.N, float)[T].mean(1)) > -1e-6).mean() > .999


def test_six_shops_to_a_row_either_side():
    assert len({round(q[0], 2) for q in rialto._treads(-6.2) if q[0] < rialto.ROWS}) == 30  # six flights of five
    far, n = rialto._end(-6.2)
    assert .12 < (6.2 - 6 * rialto.DROP) / n < .19 and far > rialto.ROWS
