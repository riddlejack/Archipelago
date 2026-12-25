"""An elevated railway (photocopy/elevated.py): how high it lies, and the ways trains find through it."""
from types import SimpleNamespace

import numpy as np
import shapely

from photocopy import elevated as el


def _town(lines):
    return SimpleNamespace(height=lambda x, z, *_: np.zeros(np.shape(np.atleast_1d(x))), data={}), dict(lines=[(shapely.LineString(c), n) for c, n in lines], platforms=[])


def _tracks(E):
    out = []
    for g, name in E["lines"]:
        d = np.linspace(0, g.length, int(g.length) + 1)
        c = shapely.get_coordinates(shapely.line_interpolate_point(g, d))
        out.append(el.Track(c, np.full(len(c), 6.5), el._tangent(c), name, np.zeros(len(c), bool)))
    return out


def test_a_train_that_went_by_does_not_lift_the_rail():
    y = np.full(400, 6.5)
    y[150:260] += 3.7
    rail = el._calm(y)
    assert rail.max() < 6.5 + 55 * el.GRADE + .01 and np.abs(np.diff(rail)).max() <= el.GRADE + 1e-9
    assert np.allclose(rail[:140], 6.5)


def test_trains_go_through_and_none_ends_in_the_air():
    far = el.THROUGH + 100
    w, E = _town([([(-far, 0), (0, 0)], "in"), ([(0, 0), (far, 0)], "straight on"), ([(0, 0), (60, 25), (400, 300)], "a branch that stops")])
    ways = el._ways(w, E, _tracks(E))
    assert len(ways) == 1 and "straight on" in ways[0]["name"] and not ways[0]["loop"]
    assert np.hypot(*np.diff(ways[0]["line"][:, [0, 2]], axis=0).T).max() < 7


def test_a_ring_is_a_loop():
    a = np.linspace(0, 2 * np.pi, 181)
    c = np.column_stack([200 * np.cos(a), 200 * np.sin(a)])
    c[-1] = c[0]
    w, E = _town([(c[:91], "ring"), (c[90:], "ring")])
    ways = el._ways(w, E, _tracks(E))
    assert len(ways) == 1 and ways[0]["loop"]


def test_the_part_in_a_tunnel_is_left_to_the_ground():
    f = SimpleNamespace(props=dict(level_rules=[dict(value=1, between=[0, .4]), dict(value=1, between=[.4, .6]), dict(value=-1, between=[.6, 1])]))
    assert el._levels(f) == [(0, .6)]


def test_a_great_bridge_carries_the_tracks_itself():
    """New York's trains cross on the Manhattan Bridge: no low trestle a second time below its deck, across the park and into the river."""
    s = np.arange(0, 1001, 10.0)
    c = np.column_stack([s, 0 * s])
    deck = lambda form, rail=False: SimpleNamespace(c=c, half=np.full(len(s), 18.0), rail=rail, length=1000.0, more=dict(form=form))
    lines = [(shapely.LineString([(-200, 5), (900, 5)]), "along"), (shapely.LineString([(400, -300), (420, 300)]), "over")]
    left = lambda b: [(n, round(q.length)) for q, n in el.ashore(lines, [b])]
    assert left(deck("suspension")) == [("along", 200), ("over", 600)]
    assert left(deck("el")) == left(deck("beam", rail=True)) == [("along", 1100), ("over", 600)]
