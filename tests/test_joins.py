"""Where a deck comes down to the street: no step across the road, no steeper way up to it than a road has, and nothing moved that belongs to somebody else."""
from dataclasses import replace

import numpy as np
import pytest
import shapely

from photocopy import bridges, joins
from photocopy.sources.overture import Feature
from test_bridges import BRIDGE, laid, road, valley


def street(*more, **how):
    return valley([road([(-100, 0), (-30, 0)]), road([(-30, 0), (30, 0)], road_flags=BRIDGE), road([(30, 0), (100, 0)]), *more], **how)


def step(w, b, e, side=0.0):
    """The most that the ground is off the deck in the two metres before an end."""
    t = b.c[e] - b.c[1 if e == 0 else -2]
    p = b.c[e] + t / np.hypot(*t) * np.linspace(.05, 2, 12)[:, None] + b.n[e] * side
    return float(np.abs(w.height(*p.T) - b.y[e]).max())


@pytest.mark.parametrize("off", [.7, -.7, 2.4])
def test_the_street_comes_up_to_a_deck_or_down_to_it(off):
    w = street()
    b, = laid(w)
    b.y = b.y + off
    assert step(w, b, 0) > .5
    found = joins.lay(w)
    assert len(found) == 2 and all(q["cured"] for q in found)
    for e in (0, -1):
        for side in (-2, 0, 2):
            assert step(w, b, e, side) < .06
    y = w.height(np.arange(-99, -30.0), np.zeros(69))
    assert np.abs(np.diff(y)).max() < joins.SLOPE + .02  # no steeper than a road
    assert abs(y[0]) < .05  # and it is the old street again farther off
    assert max(q["worst"] for q in joins.lay(w)) < .06  # once is enough


def test_a_hole_that_the_survey_left_before_a_deck_is_filled():
    w = street()
    b, = laid(w)
    x, z = w.grids[0].centres()
    w.ground[0][(x > b.c[-1, 0] + 1) & (x < b.c[-1, 0] + 9)] -= 6
    joins.lay(w)
    assert step(w, b, -1) < .06
    at = np.arange(b.c[-1, 0] + .1, 60)
    assert w.height(at, np.zeros(len(at))).min() > float(b.y[-1]) - 1.2


def test_a_street_far_below_is_let_be():
    w = street()
    b, = laid(w)
    b.y = b.y + 7
    was = w.ground[0].copy()
    assert not any(q["cured"] for q in joins.lay(w))
    assert (w.ground[0] == was).all()


def test_the_street_that_runs_beside_the_bank_keeps_its_height():
    w = street(road([(-60, 11), (60, 11)]))
    x, z = w.grids[0].centres()
    b = laid(w)[0]
    b.y = b.y + 1.5
    before = w.height(np.arange(-60, -32.0), np.full(28, 11.0))
    joins.lay(w)
    assert np.abs(w.height(np.arange(-60, -32.0), np.full(28, 11.0)) - before).max() < .05


def test_the_river_beside_the_street_to_a_bridge_stays_down():
    w = street()
    b = laid(w)[0]
    b.y = b.y + .5
    x, z = np.broadcast_arrays(*w.grids[0].centres())
    river = (z > float(b.half[0]) + 2.2) & (x < b.c[0, 0] - 1)
    w.ground[0][river] = -9
    joins.lay(w)
    assert step(w, b, 0) < .06
    assert w.ground[0][river & (z > float(b.half[0]) + 3.2) & (x < b.c[0, 0] - 7)].max() < -8.9  # past the quay's wall no spike of ground stands up


def test_the_river_under_a_deck_begins_at_its_abutment():
    w = street()
    b = laid(w)[0]
    b.y = b.y + .5
    x, z = np.broadcast_arrays(*w.grids[0].centres())
    river = (x > b.c[0, 0] + 1.2) & (x < b.c[0, 0] + 8)
    w.ground[0][river] = -9
    joins.lay(w)
    assert step(w, b, 0) < .06
    assert w.ground[0][river].max() < -8.9


def test_two_decks_that_are_one_road_end_as_high_as_each_other():
    b, = laid(street())
    half = len(b.s) // 2
    part = lambda q, up: replace(b, s=b.s[q] - b.s[q][0], c=b.c[q], n=b.n[q], half=b.half[q], y=b.y[q] + up, low=b.low[q], more={}, outline=b.outline.intersection(shapely.LineString(b.c[q]).buffer(b.half[0], cap_style="flat")))
    B = [part(slice(None, half + 1), 0), part(slice(half, None), .6)]
    was = float(B[0].y[0]), float(B[1].y[-1])
    assert joins.decks(B) == 1
    assert float(B[0].y[-1]) == pytest.approx(float(B[1].y[0]), abs=.01)
    assert (float(B[0].y[0]), float(B[1].y[-1])) == pytest.approx(was, abs=.02)  # and their other ends stay


def test_nothing_is_asked_of_a_place_without_bridges():
    w = valley([road([(-100, 0), (100, 0)])])
    bridges.find(w)
    assert joins.lay(w) == []


def test_a_gap_between_two_outlines_of_one_bridge_is_a_piece_of_it():
    deck = lambda a, z: Feature(shapely.box(a, -6, z, 6), {"subtype": "bridge", "class": "bridge", "source_tags": [("man_made", "bridge"), ("name", "Long Bridge")]})
    w = valley([road([(-100, 0), (-40, 0)]), road([(-40, 0), (40, 0)], "secondary", road_flags=BRIDGE), road([(40, 0), (100, 0)])], [deck(-40, -4), deck(5, 40)])
    B = laid(w)
    assert shapely.union_all([b.outline for b in B]).buffer(.6).covers(shapely.LineString([(-39, 0), (39, 0)]))


def test_a_short_piece_of_road_in_a_wide_outline_is_not_left_out():
    """A round of upper streets over a plaza, all of it one outline on the map: the deck is a band along one of them, and the few metres between two others were a hole."""
    plaza = Feature(shapely.box(-60, -6, 60, 6).union(shapely.box(10, 0, 45, 60)), {"subtype": "bridge", "class": "bridge", "source_tags": [("man_made", "bridge")]})
    ways = [road([(-60, 0), (60, 0)], road_flags=BRIDGE), road([(20, 0), (20, 40)], road_flags=BRIDGE), road([(20, 40), (27, 40)], road_flags=BRIDGE), road([(27, 40), (27, 0)], road_flags=BRIDGE)]
    w = valley(ways, [plaza])
    assert shapely.union_all([b.outline for b in laid(w)]).buffer(.6).covers(shapely.LineString([(21, 40), (26, 40)]))


def test_a_wall_that_the_street_now_runs_over_is_none():
    """In Chicago's State Street the brink that the survey had seen there was dug out again between the lanes."""
    from photocopy import embank
    w = street()
    b, = laid(w)
    x, z = w.grids[0].centres()
    end = float(b.c[-1, 0])
    w.ground[0][(x > end + 1) & (x < end + 9)] -= 6
    p = np.column_stack([np.full(81, end + 9), np.linspace(-20, 20, 81)])
    top, foot = np.zeros(81), np.full(81, -6.0)
    w.data["embanked"] = [(p, top, foot, False, False)]
    w.data["ledges"] = dict(lines=[p], p=p, up=np.tile([1.0, 0.0], (81, 1)), top=top, foot=foot, good=np.ones(81, bool))
    joins.lay(w)
    left = np.concatenate([q[0] for q in w.data["embanked"]])
    assert len(w.data["embanked"]) == 2 and np.abs(left[:, 1]).min() > 3  # beside the street it stands as it did
    assert np.abs(left[:, 1]).max() == 20
    embank.again(w)
    assert abs(float(w.height(end + 9, 0.0)[0])) < .5
    assert float(w.height(end + 8, 18.0)[0]) < -4
