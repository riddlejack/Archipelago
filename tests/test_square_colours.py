"""A wide square has the colour the satellite measured, and no lawn, shade or narrow yard has a say in it."""
from types import SimpleNamespace

import numpy as np
import shapely

from photocopy import paving
from photocopy.raster import Grid


def world(paint):
    g = Grid(100, 200)
    sat = np.full((200, 200, 3), .02)
    paint(sat)
    notes = []
    return SimpleNamespace(grids=[g], data={"sats": [sat]}, place={"cc": "NL"}, note=lambda *a: notes.append(a), notes=notes)


def test_a_wide_square_is_as_gray_as_it_was_seen():
    def paint(s):
        s[60:140, 60:140] = .14, .12, .10
        s[60:90, 60:140] = .05, .045, .04  # in the shade of the houses
        s[125:140, 60:140] = .05, .12, .03  # a lawn
    w = world(paint)
    paving.from_orbit(w, [shapely.box(-40, -40, 0, 40), shapely.box(0, -40, 40, 40), shapely.box(60, 60, 68, 90)])
    (square, colour), = w.data["seen_stone"]
    assert np.allclose(colour, (.14, .12, .10), atol=1e-3) and abs(square.area - 6400) < 200
    assert paving.town(w, paving.HABITS["NL"]) == w.data["town_stone"] and np.allclose(w.data["town_stone"], colour)
    assert w.notes


def test_a_green_or_a_dark_one_tells_nothing():
    for c in ((.05, .12, .03), (.03, .03, .03)):
        w = world(lambda s: s.__setitem__(slice(None), c))
        paving.from_orbit(w, [shapely.box(-40, -40, 40, 40)])
        assert not w.data["seen_stone"] and paving.town(w, paving.HABITS["NL"]) in paving.HABITS["NL"].tint
