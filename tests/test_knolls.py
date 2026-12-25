"""Rock that shows in the turf where ice scraped the land, and borders that don't run square."""
from types import SimpleNamespace

import numpy as np
import shapely

from photocopy import knolls, surface
from photocopy.raster import Grid
from photocopy.sources.overture import Feature


def land(rock="gneiss", lat=68.0, n=128, unit=""):
    g = Grid(n / 2, n)
    x, z = g.centres()
    h = 1.5 * np.cos(x / 9) * np.cos(z / 9) + .1 * x + 8
    k = np.full((2 * n, 2 * n), surface.GRASS, np.uint8)
    k[:, n:] = surface.SCRUB
    w = SimpleNamespace(grids=[g], ground=[h.astype(np.float32)], frame=SimpleNamespace(lat=lat, lon=13.), origin_elevation=5., notes=[],
                        data={"near": {}, "sats": [None], "stone": None, "canopy": [None] * 3}, fact=lambda q: SimpleNamespace(value=rock, how="mapped" if unit else "counted", detail=unit) if q == "rock" else None)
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


def test_what_a_river_laid_over_hard_rock_shows_no_rock():
    """The Snake River's bench below the Tetons: gneiss is the rock of the country, and lies deep under gravel and silt."""
    alluvium = "Alluvium and Colluvium (Cenozoic): clay, silt, sand, gravel; Layered gneiss (Archean): gneiss"
    for unit, rocky in ((alluvium, False), ("Layered gneiss (Archean): gneiss; Alluvium (Quaternary): gravel", True)):
        w, _, k = land(unit=unit)
        assert (knolls.show(w, 0, k) == surface.ROCK).any() == rocky


def test_a_lawn_ends_where_the_map_ends_it():
    w, _, k = land("chalk")
    k[:] = surface.SOIL
    lawn = shapely.box(-20, -20, 20, 20)
    k[np.kron(shapely.contains_xy(lawn, *w.grids[0].centres()), np.ones((2, 2), bool))] = surface.GRASS
    w.data["near"] = {"land_use": [Feature(shapely.box(-64, -64, 64, 64), {"id": "p", "class": "park"})]}
    assert np.array_equal(knolls.show(w, 0, k), k)


def test_bushes_hold_on_in_a_green_countrys_cliff_but_not_in_its_spray_nor_in_a_desert():
    from photocopy import cliffs
    g = Grid(64, 128)
    x, z = g.centres()
    h = np.where(x > 40, 60 + (x - 40) * .1, np.clip((x + 10) * 1.2, 0, 60)).astype(np.float32)
    face = (x > -10) & (x < 40)
    green, bare = np.zeros((128, 128, 3), np.float32) + [.05, .09, .03], np.zeros((128, 128, 3), np.float32) + [.3, .25, .2]
    def world(sat, lat):
        return SimpleNamespace(grids=[g], ground=[h], frame=SimpleNamespace(lat=lat, lon=9.7), origin_elevation=0., fact=lambda name: None,
                               data={"cliff": {0: face}, "sea": {0: x < -10}, "sats": [sat], "classes": [np.where(face, surface.ROCK, surface.GRASS).astype(np.uint8)]})
    out = cliffs.hung(world(green, 44.))
    assert .03 < out[face].mean() < .3 and not out[~face].any() and not out[face & (h < 4)].any()
    assert not cliffs.hung(world(bare, 36.)).any() and cliffs.hung(world(green, 68.)) is None


def test_a_hillside_goes_over_into_a_garden_without_a_line():
    x, z = Grid(100, 200).centres()
    c, h = np.full((200, 200, 3), [.05, .09, .03], np.float32), (x * .2 + 3 * np.sin(z / 9)).astype(np.float32)
    soft = x > 0
    out = knolls.heath(c, soft, h, 1.0, 3)
    off = np.abs(out - c).sum(-1)
    assert np.all(out[~soft] == c[~soft]) and off[(x > 0) & (x < 2)].mean() < .35 * off[x > 20].mean()
    rock = np.abs(knolls.heath(c, soft, h, 1.0, 3, None, np.ones_like(h)) - c).sum(-1)
    assert rock[(x > 0) & (x < 2)].mean() > .5 * rock[x > 20].mean()  # beside bare rock it does end at one
