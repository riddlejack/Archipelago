"""A bank that a river is cutting is bare earth, and the edge of the plain above it is no hedge."""

from types import SimpleNamespace as N

import numpy as np

from photocopy import cliffs, plants, surface
from photocopy.raster import Grid


def _river():
    g = Grid(128.0, 256)
    x = np.arange(256.0)[None].repeat(256, 0)
    # water, a slope of nine metres with a lip of two at its top, and a plain
    h = np.interp(x, [0, 100, 114, 115, 255], [0, 0, 7, 9, 9]).astype(np.float32)
    wet = x < 98
    air = np.full((512, 512, 3), .5, np.float32)
    air[:, 196:232] = .75
    air[200:300, 196:232] = (.35, .55, .3)  # here it has grown over
    return g, h, wet, air


def test_what_is_bare_and_what_has_grown_over():
    g, h, wet, air = _river()
    w = N(grids=[g], ground=[h], data=dict(bank={0: ~wet}, wet={0: wet}, aerial=air))
    m = cliffs.raw(w)
    assert m[20:90, 103:113].mean() > .9
    assert m[110:140, 103:111].mean() < .1
    assert not m[:, 125:].any() and not (m & wet).any()
    w.data["bank"] = {0: np.zeros_like(wet)}
    assert cliffs.raw(w) is None


def test_the_lip_is_no_bush():
    g, h, wet, _ = _river()
    top = np.maximum(h, np.roll(h, -1, 1))  # the highest return in a cell is from the ground beside it, up the slope
    top[:, -1] = h[:, -1]
    top[60, 180] += .8  # a real one, on the plain
    scan = N(ground=h, surface=top, roof=np.zeros_like(h), measured=np.ones_like(wet))
    w = N(grids=[g], ground=[h], data=dict(scans=[scan], classes=[np.full((512, 512), surface.GRASS, np.uint8)]))
    low, n = plants.ground(w)
    assert low[60, 180] > 40 and n == 1


def test_it_is_as_pale_as_seen_from_the_air():
    g, h, wet, air = _river()
    w = N(grids=[g], ground=[h], data=dict(bank={0: np.zeros_like(wet)}, wet={0: wet}, aerial=air))
    w.data["raw"] = torn = np.zeros_like(wet)
    torn[20:90, 103:113] = True
    c = np.full((512, 512, 3), .15, np.float32)
    out = cliffs.pale(w, c)
    assert np.allclose(out[80:140, 212:220].mean() / .15, 1.5 ** 2.2, rtol=.1)
    assert np.allclose(out[:, 300:], .15)


def test_a_dry_place_has_no_water_to_ask_about():
    g, h, wet, air = _river()
    c = np.full((512, 512, 3), .15, np.float32)
    assert cliffs.pale(N(grids=[g], ground=[h], data=dict(wet={}, aerial=air)), c) is c
    out = cliffs.pale(N(grids=[g], ground=[h], data=dict(bank={0: np.zeros_like(wet)}, wet={}, aerial=air, raw=np.zeros_like(wet))), c)
    assert np.allclose(out, .15)


def test_a_picture_older_than_the_bank_does_not_paint_it_green():
    g, h, wet, air = _river()
    air[80:120, 206:226] = (.35, .55, .3)  # the river has come this far since
    w = N(grids=[g], ground=[h], data=dict(bank={0: np.zeros_like(wet)}, wet={0: wet}, aerial=air))
    w.data["raw"] = np.zeros_like(wet)
    w.data["raw"][20:90, 103:113] = True
    out = cliffs.pale(w, np.full((512, 512, 3), .15, np.float32))[90:110, 210:222]
    assert (out[..., 1] < 1.1 * out[..., 0]).all()
