"""Rock that shows in the turf where ice scraped the land, and borders that don't run square."""
from types import SimpleNamespace

import numpy as np
import shapely

from photocopy import knolls, surface
from photocopy.raster import Grid
from photocopy.sources.overture import Feature


def land(rock="gneiss", lat=68.0, n=128):
    g = Grid(n / 2, n)
    x, z = g.centres()
    h = 1.5 * np.cos(x / 9) * np.cos(z / 9) + .1 * x + 8
    k = np.full((2 * n, 2 * n), surface.GRASS, np.uint8)
    k[:, n:] = surface.SCRUB
    w = SimpleNamespace(grids=[g], ground=[h.astype(np.float32)], frame=SimpleNamespace(lat=lat, lon=13.), origin_elevation=5., notes=[],
                        data={"near": {}, "sats": [None], "stone": None, "canopy": [None] * 3}, fact=lambda q: SimpleNamespace(value=rock) if q == "rock" else None)
    w.note = lambda *a: w.notes.append(a)
    return w, h, k


def test_rock_comes_through_on_the_knolls_and_wears_its_own_colour():
    w, h, k = land()
    out = knolls.show(w, 0, k)
    rock = out == surface.ROCK
    assert .04 < rock.mean() < .13 and w.notes
    up = np.kron(h - .1 * w.grids[0].centres()[0], np.ones((2, 2)))
    assert up[rock].mean() > up[~rock].mean() + .3
    seen = np.tile(np.array([.05, .1, .04], np.float32), (*k.shape, 1))
    c = knolls.paint(w, 0, seen, out)
    assert np.ptp(c[rock].mean(0)) < .03


def test_a_hillside_seen_as_one_green_is_heather_sedge_and_bent_grass():
    w, h, k = land()
    seen = np.tile(np.array([.05, .1, .04], np.float32), (*k.shape, 1))
    c = knolls.paint(w, 0, seen, k)
    lum = np.array([.3, .6, .1])
    assert abs((c @ lum).mean() / (seen @ lum).mean() - 1) < .2 and (c @ lum).std() > .15 * (c @ lum).mean()  # as bright as it was, and no longer even
    assert c[..., 1].mean() / c[..., 0].mean() < 1.5  # and browner than from above
    up, dark = np.kron(h - .1 * w.grids[0].centres()[0], np.ones((2, 2))), (c @ lum) < .75 * np.quantile(c @ lum, .7)
    assert up[dark].mean() > up[~dark].mean() + .2  # the heather keeps to the backs
    w.data["near"] = {"building": [Feature(shapely.box(-5, -5, 5, 5), {"id": "h"})]}
    c = knolls.paint(w, 0, seen, k)
    assert np.allclose(c[118:138, 118:138], [.05, .1, .04])  # a garden is as it was seen
    assert np.array_equal(knolls.paint(land("chalk")[0], 0, seen, k), seen)


def test_soil_that_no_ice_scraped_keeps_its_turf_but_no_square_border():
    for w, _, k in (land("chalk"), land(lat=43.)):
        out = knolls.show(w, 0, k)
        assert not (out == surface.ROCK).any()
        edge = (out == surface.SCRUB).argmax(1)
        assert 4 < np.std(edge) < 20


def test_a_lawn_ends_where_the_map_ends_it():
    w, _, k = land("chalk")
    k[:] = surface.SOIL
    lawn = shapely.box(-20, -20, 20, 20)
    k[np.kron(shapely.contains_xy(lawn, *w.grids[0].centres()), np.ones((2, 2), bool))] = surface.GRASS
    w.data["near"] = {"land_use": [Feature(shapely.box(-64, -64, 64, 64), {"id": "p", "class": "park"})]}
    assert np.array_equal(knolls.show(w, 0, k), k)
