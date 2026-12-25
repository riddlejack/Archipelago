"""Bridges that open, and the boats that go under them."""
import numpy as np
import pytest
import shapely

from photocopy import bascule, boats, kit
from photocopy.buildings import GLASS
from photocopy.facades import FAMILIES
from photocopy.sources.overture import Feature
from test_bridges import BRIDGE, laid, road, valley


def leaves(name=None, cc="DE", deep=8.0, **tags):
    deck = Feature(shapely.box(-30, -9, 30, 9), {"subtype": "bridge", "class": "movable", "source_tags": [("man_made", "bridge"), ("bridge:movable", "bascule"), *([("name", name)] if name else []), *tags.items()]})
    return valley([road([(-30, v), (30, v)], c, road_flags=BRIDGE) for v, c in ((-7, "footway"), (0, "secondary"), (7, "footway"))], [deck], cc=cc, deep=deep)


def test_the_map_says_which_open():
    assert bascule.opens({"bridge:movable": "bascule"}) and not bascule.opens({"bridge:movable": "swing"}) and not bascule.opens({})
    b, = laid(leaves())
    assert b.kind == "bascule" and b.more["leaves"] == 2


def test_an_unknown_one_is_two_leaves_of_steel_that_meet_in_the_middle():
    w = leaves()
    b, = laid(w)
    M = kit.Kit()
    bascule.bascule(M, b, "west_europe", np.random.default_rng(1))
    q = kit.pack(M)["members"]
    a, z = b.more["faces"]
    assert len(q) > 100 and 0 < a < z < b.length
    assert min(q[:, 1].min(), q[:, 5].min()) > b.more["water"] + 1  # a boat gets under


def test_names_count_only_where_the_bridge_is():
    b, = laid(leaves("DuSable Bridge"))
    assert b.more["form"] == "girder"


def river(half=40.0, cc="US", **k):
    w = valley([], cc=cc, half=half, deep=8.0)
    w.data["near"]["water"] = [Feature(shapely.box(-half, -200, half, 200), {"id": "p", "subtype": "river", "class": "river"}),
                               Feature(shapely.LineString([(-12, -199), (15, 0), (-12, 199)]), {"id": "l", "subtype": "river", "class": "river"})]
    return w


def test_a_way_keeps_to_the_middle_of_the_water():
    way, = boats.lanes(river())
    assert abs(np.array(way["line"])[:, 0]).max() < 5 and 60 < way["wide"] <= 80 and way["level"] == pytest.approx(-6.5)
    assert not boats.lanes(river(half=16.0))  # too narrow for two to pass


def test_no_boat_goes_under_what_is_too_low():
    w = river()
    w.data["near"]["segment"] = [road([(-60, 0), (60, 0)], "footway", road_flags=BRIDGE)]
    b, = laid(w)
    whole, = boats.lanes(w)
    assert whole["clear"] < 99
    b.y[:] = -5.5
    assert not boats.lanes(w)


@pytest.mark.parametrize("style", bascule.HOUSES)
def test_the_windows_of_a_bridge_house_lie_on_its_walls(style):
    """Four of Chicago's had panes on two sides that stuck half a metre deep in the stone, where nobody saw them."""
    M = kit.Kit(kit.skins(FAMILIES["church"]) | {GLASS: (kit.PANE, "#20282c", 0)})
    bascule.HOUSES[style](M, bascule._spot((0, 0), (1, 0), 0.0), 2.2, 3.1, -5.0)
    P, T, S = np.asarray(M.P, float), np.asarray(M.T), np.asarray(M.S)
    N, glass = np.asarray(M.N, float)[T[:, 0]], S[T[:, 0]] == kit.PANE
    A, B, C = (P[T[:, i]] for i in range(3))
    assert glass.sum() >= 8
    for t in np.flatnonzero(glass & (np.abs(N[:, 1]) < .3)):
        d, q = N[t], P[T[t]].mean(0)
        h = np.cross(d, C - A)
        a = ((B - A) * h).sum(1)
        with np.errstate(all="ignore"):
            u = ((q - A) * h).sum(1) / a
            c = np.cross(q - A, B - A)
            v, out = c @ d / a, ((C - A) * c).sum(1) / a
            before = (np.abs(a) > 1e-9) & (u >= 0) & (v >= 0) & (u + v <= 1) & (out > .002)
        assert not before.any(), "nothing stands before the glass"
