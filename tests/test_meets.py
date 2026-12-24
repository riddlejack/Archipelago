"""Decks that meet are one street: nothing lies across a road where another piece of the bridge begins."""
import numpy as np
import pytest

from photocopy import kit, meets, spans
from photocopy.bridges import Bridge
from photocopy.facades import FAMILIES


def deck(a, z, y=8.0, half=6.0, kind="beam", **more):
    a, z = np.array(a, float), np.array(z, float)
    L = float(np.hypot(*(z - a)))
    s = np.linspace(0, L, max(3, int(L / 2)))
    d = (z - a) / L
    n = len(s)
    return Bridge(s=s, c=a + d * s[:, None], n=np.tile([-d[1], d[0]], (n, 1)), half=np.full(n, half), y=np.full(n, y), low=np.zeros(n), road=(-half + 1.2, half - 1.2), name=None, tags={}, kind=kind, more=dict(more))


def across(M, x, z, y=8.0):
    """How much stands over the road's surface within these bounds."""
    P, T = np.array(M.P), np.array(M.T)
    c, top = P[T].mean(1), P[T][:, :, 1].max(1)
    m = np.array([(np.array(q[:3]) + q[4:7]) / 2 for q in M.members]).reshape(-1, 3)
    of = lambda c, h: (c[:, 0] > x[0]) & (c[:, 0] < x[1]) & (c[:, 2] > z[0]) & (c[:, 2] < z[1]) & (h > y - .05)
    return int(of(c, top).sum() + of(m, m[:, 1]).sum())


def made(b, what=spans.girder):
    M = kit.Kit(kit.skins(spans.family(b, "nyc", FAMILIES["church"])))
    what(M, b, "nyc", np.random.default_rng(1))
    return M


def test_no_beam_lies_across_a_road_that_comes_in_from_the_side():
    main, side = deck((-60, 0), (60, 0)), deck((0, 40), (0, -3))
    road = (-4.2, 4.2), (1, 7)  # where the side road comes onto the main one
    meets.find([main, side])
    M = made(main)
    assert across(M, *road)
    before = across(M, (-55, -9), (4, 7))
    assert meets.clear(M, main) and not across(M, *road)
    assert across(M, (-55, -9), (4, 7)) == before and across(M, (9, 55), (4, 7))  # elsewhere its edge stands
    S = made(side)
    meets.clear(S, side)
    assert not across(S, (-8, 8), (-4, 5))


def test_its_pavement_does_not_lie_on_the_others_road_either():
    main, side = deck((-60, 0), (60, 0)), deck((0, 40), (0, -3))
    meets.find([main, side])
    M = kit.Kit(kit.skins(FAMILIES["church"]))
    spans.floor(M, side, "nyc")
    raised = lambda M: across(M, (-8, 8), (-3, 4.5), 8.08)
    assert raised(M)
    meets.clear(M, side, (spans.FLAGS, spans.TRIM))
    assert not raised(M) and across(M, (-8, 8), (9, 39), 8.08)


@pytest.mark.parametrize("other", [deck((0, 40), (0, -3), y=14.0), deck((0, 40), (0, -3), kind="suspension"), deck((60, 0), (120, 0))], ids=["higher", "great", "end to end"])
def test_what_does_not_meet_keeps_its_edges(other):
    main = deck((-60, 0), (60, 0))
    meets.find([main, other])
    M = made(main)
    assert meets.clear(M, main) == 0
