"""The great towers of the Low Countries, storey by storey (photocopy/storied.py), and the records of their stones (coats.py)."""
import numpy as np
import shapely

from photocopy import coats, facades as fa, storied
from photocopy import ornament as o


def square(s, t=0.0):
    return shapely.Polygon(o.square((0, 0), (np.cos(t), np.sin(t)), s / 2))


def eight(s):
    return shapely.Polygon(o.ngon((0, 0), s / 2, 8, np.pi / 8))


DELFT = [(dict(height=37., facade_material="brick"), square(13.7)), (dict(height=57., min_height=37.), eight(12.4)), (dict(height=108., min_height=57., roof_shape="pyramidal", roof_height=35.), eight(11)),
         (dict(height=36., roof_shape="gabled"), shapely.box(8, -9, 60, 9)), (dict(height=56., min_height=37., roof_shape="pyramidal"), shapely.box(-6, -6, -4.3, -4.3))]


def test_a_pile_is_found_among_the_parts_of_a_church():
    found = storied.pile(DELFT, "NL")
    assert [q["height"] for q, _ in found] == [37, 57, 108]
    assert storied.pile(DELFT, "US") is None and storied.pile(DELFT[3:], "NL") is None


def test_brick_below_pale_stone_above_and_no_green():
    S = storied.storeys(storied.pile(DELFT, "NL"), 0., 0.)
    assert [s.skin for s in S] == [fa.BRICK, fa.ASHLAR, fa.ASHLAR] and [s.eight for s in S] == [False, True, True]
    assert S[1].wall.mean() > 2 * S[0].wall.mean()
    assert not any(s.green for s in S) and S[-1].roof[1] < 1.1 * S[-1].roof[0]
    assert S[-1].eave + S[-1].rise == 108


def test_delfts_own_measures():
    S = storied.storeys(storied.pile(DELFT, "NL"), 0., 0., "Nieuwe Kerk", (52.0123, 4.3611, "NL"))
    assert S[2].wall.mean() < .3 * S[1].wall.mean() and .44 < S[0].eave / 108 < .47 and abs(S[-1].eave + S[-1].rise - 108) < .01


def test_told_colours_and_copper():
    parts = [(dict(height=49., facade_color="#778899", facade_material="stone"), square(14)), (dict(height=78., min_height=49., facade_color="#404040"), eight(10)),
             (dict(height=97., min_height=78., facade_material="metal", facade_color="#43B3AE", roof_color="#43B3AE", roof_shape="onion", roof_height=7.), eight(4))]
    S = storied.storeys(storied.pile(parts, "NL"), 0., 0.)
    assert S[2].green and S[2].small and not S[0].green
    assert S[1].wall @ (.21, .72, .07) > .09  # no stone is as black as the chart's


def test_each_storey_gets_a_record_of_its_own():
    P = np.array([[0, y, 0] for y in (1, 2, 3, 11, 12, 13)] + [[50, 1, 0], [50, 2, 0], [51, 2, 0]], float)
    how = dict(wall=(.5, .5, .5), skin=fa.ASHLAR, trim=(.6, .6, .6), roof=(.1, .1, .1), roof_skin=fa.SLATE, accent=(.1, .1, .1))
    m = dict(position=P, index=np.arange(9), building=np.zeros(9, np.uint32), spans=[["a", 0, 9]], coats=[(0, (0, 0, 0, 5, 0, 12.5), how), (0, (0, 0, 0, 5, 10, 20), {**how, "wall": (.9, .9, .9)})])
    F, T = coats.split(m, np.zeros((1, 57)), np.zeros((1, 16)), lambda skin, c: [1.] * 6)
    assert len(F) == 3 and list(m["building"]) == [2] * 3 + [1] * 3 + [0] * 3 and F[1, 0] == .9
    assert list(m["flanks"]) == [0, 0]
