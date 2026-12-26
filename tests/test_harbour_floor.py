"""The floor and the edge of a harbour: walls on the mapped line, a river right at their foot, yards laid even, rocks in the sea with their sides."""
from types import SimpleNamespace

import numpy as np
import shapely
from scipy import ndimage

from photocopy import apron, coast, embank, quays, surface
from photocopy.raster import Grid
from photocopy.sources.overture import Feature

from test_embank import quay


def world(ground, classes, near=None, cell=1.0):
    g = Grid(len(ground) * cell / 2, len(ground))
    w = SimpleNamespace(grids=[g], ground=[ground.astype(np.float32)], notes=[], data={"classes": [classes], "near": near or {}})
    w.note = lambda *a: w.notes.append(a)
    return w


def rough_yard(made=surface.PAVING):
    n = 128
    x, z = Grid(n / 2, n).centres()
    plane = .06 * x + 2
    heaps = ndimage.gaussian_filter(np.random.default_rng(3).standard_normal((n, n)), 1.6)
    yard = (abs(x) < 30) & (abs(z) < 30)
    k = np.where(np.kron(yard, np.ones((2, 2), bool)), made, surface.GRASS).astype(np.uint8)
    return plane, plane + heaps / heaps.std() * .35, yard, k


def test_boats_and_nets_are_taken_out_of_a_yard_and_its_slope_stays():
    plane, met, yard, k = rough_yard()
    w = world(met, k)
    apron.even(w)
    core = ndimage.binary_erosion(yard, iterations=6)
    left = (w.ground[0] - plane)[core]
    assert left.std() < .6 * (met - plane)[core].std() and abs(left.mean()) < .08
    assert np.array_equal(w.ground[0][~yard], met.astype(np.float32)[~yard]) and w.notes


def test_grass_and_even_paving_stay_as_they_are():
    plane, met, _, k = rough_yard(surface.GRASS)
    w = world(met, k)
    apron.even(w)
    assert np.array_equal(w.ground[0], met.astype(np.float32))
    plane, _, _, k = rough_yard()
    w = world(plane, k)
    apron.even(w)
    assert np.allclose(w.ground[0], plane, atol=.02) and not w.notes


def test_the_river_stands_at_the_foot_of_its_wall():
    w = quay(4.0)
    x, z = w.grids[0].centres()
    w.data["wet"] = {0: abs(x) < 27}  # the map draws the river narrower than its walls, and the ground rises out of it before them
    w.data["water_wet"] = [w.data["wet"][0].copy()]
    w.ground[0] = np.where(abs(x) < 28, np.interp(abs(x), [20, 28], [-6, -2]), w.ground[0]).astype(np.float32)
    embank.lay(w)
    assert w.data["embanked"]
    before = (abs(x) > 27) & (abs(x) < 28.6) & (abs(z) < 150)
    assert w.data["wet"][0][before].mean() > .95
    assert w.ground[0][(abs(x) < 28.6) & (abs(z) < 150)].max() < -5


def test_a_quay_stands_outside_the_walk_that_runs_along_it():
    w = quay(4.0)
    w.data["near"]["segment"] = [Feature(shapely.LineString([(30.2, -240), (30.2, 240)]), {"id": "walk", "class": "footway"})]
    embank.lay(w)
    walk = shapely.LineString([(30.2, -140), (30.2, 140)]).buffer(.9)
    mine = [ln for ln, *_ in w.data["embanked"] if ln[:, 0].mean() > 0]
    assert mine and all(shapely.LineString(ln).intersection(walk).length < 4 for ln in mine)


def test_a_ledge_of_a_cliff_is_no_wall():
    w = quay(2.0)
    g = w.grids[0]
    x, z = g.centres()
    p = np.stack([np.full(40, 30.), np.linspace(-20, 20, 40)], 1)
    k = {"p": p, "up": np.tile([1., 0.], (40, 1)), "at": [0, 40], "top": np.zeros(40), "foot": np.full(40, -8.)}
    rising = np.where(x > 32, (x - 32) * .9, 0).astype(np.float32)
    assert embank._crag(w, g, k, rising).all()
    assert not embank._crag(w, g, k, np.zeros_like(rising)).any()  # level behind: a terrace somebody built
    w.data["near"]["segment"] = [Feature(shapely.LineString([(33, -40), (33, 40)]), {"id": "lane", "class": "footway"})]
    assert not embank._crag(w, g, k, rising).any()  # it carries a lane
    sea = np.where(x < 24, -40, 0).astype(np.float32)
    assert embank._crag(w, g, k, sea).all()  # but on the brink of a sea cliff a footpath has no wall under it
    w.data["near"]["segment"] = [Feature(shapely.LineString([(33, -40), (33, 40)]), {"id": "road", "class": "residential"})]
    assert not embank._crag(w, g, k, sea).any()  # and a road has


def test_a_rock_in_the_sea_keeps_the_sides_the_survey_has():
    n = 128
    x, z = Grid(n / 2, n).centres()
    far = np.hypot(x, z)
    h = np.maximum(6 - .5 * far, -2)
    land = (far < 4) | (x > 50)  # the map draws round its top; the mainland is no rock
    low = coast._flanks(h, ~land, 1.0)
    assert low[(far > 5) & (far < 10)].all() and not low[far > 12].any() and not low[land].any()


def test_a_way_along_the_sea_is_level_and_has_no_arches():
    from photocopy import ledge
    n = 128
    g = Grid(n / 2, n)
    x, z = g.centres()
    rock = 3.0 * np.exp(-((z / 7) ** 2))  # the survey has a rock beside the way
    h = np.where(x < 0, -3, np.clip(x * 1.2, 0, 6) + rock * (x > 0)).astype(np.float32)
    way = Feature(shapely.LineString([(3, a) for a in range(-60, 61, 4)]), {"class": "footway", "subtype": "road"})
    w = world(h, np.zeros((n, n), np.uint8), {"segment": [way]})
    w.data.update(wet={0: x < 0}, water_level=[np.zeros((n, n), np.float32)], embanked=[])
    ledge.lay(w, h.copy())
    walls = w.data["embanked"]
    assert walls and all(q[3] and len(q) == 6 for q in walls)
    tops = np.concatenate([q[1] for q in walls])
    assert np.ptp(tops) < 1.2 and tops.min() > 1.3


def test_a_path_across_a_cliff_goes_over_no_knob_and_on_past_the_mouth_of_another():
    from photocopy import ledge
    n = 128
    g = Grid(n / 2, n)
    x, z = g.centres()
    slope = (x * 1.1).astype(np.float32)
    h = slope + (3.0 * np.exp(-((z / 3) ** 2)) * (np.abs(x) < 5)).astype(np.float32)  # what a survey smeared over the path
    way = Feature(shapely.LineString([(0, a) for a in range(-50, 51, 4)]), {"id": "a", "class": "footway", "subtype": "road", "road_surface": [{"value": "paved"}]})
    down = Feature(shapely.LineString([(-1, 1), (-14, 2)]), {"id": "b", "class": "steps", "subtype": "road"})
    w = world(h, np.zeros((n, n), np.uint8), {"segment": [way, down]})
    w.data.update(embanked=[], cliff={0: np.abs(slope) < 30}, cliff_steep={0: np.ones((n, n), np.float32)})
    ledge.lay(w, slope)
    along = g.sample(w.ground[0], np.zeros(81), np.arange(-40., 41))
    assert w.data["embanked"] and np.ptp(along) < .8


def test_a_walk_on_a_quay_that_has_its_wall_gets_no_second_one_inside_it():
    from photocopy import ledge
    n = 128
    g = Grid(n / 2, n)
    x, z = g.centres()
    h = np.where(x < 0, -3.8, 0).astype(np.float32)
    way = Feature(shapely.LineString([(2, a) for a in range(-60, 61, 4)]), {"class": "footway", "subtype": "road", "road_surface": [{"value": "paved"}]})
    w = world(h, np.zeros((n, n), np.uint8), {"segment": [way], "building": [Feature(shapely.box(12, a, 20, a + 9), {"id": a}) for a in range(-50, 50, 12)]})
    w.data.update(embanked=[])
    ledge.lay(w, h.copy())
    assert not w.data["embanked"] and np.array_equal(w.ground[0], h)


def test_a_path_along_a_wild_cliff_has_no_wall_under_it_but_where_people_built_such_ways():
    from types import SimpleNamespace

    from photocopy import ledge
    n = 128
    x, _ = Grid(n / 2, n).centres()
    slope = (x * 1.1).astype(np.float32)
    way = Feature(shapely.LineString([(0, a) for a in range(-50, 51, 4)]), {"id": "a", "class": "footway", "subtype": "road", "road_surface": [{"value": "paved"}]})
    house = Feature(shapely.box(20, -10, 30, 0), {"id": "h"})

    def walls(cc, lat, lon, houses=()):
        w = world(slope, np.zeros((n, n), np.uint8), {"segment": [way], "building": list(houses)})
        w.place, w.frame, w.origin_elevation = {"cc": cc, "rc": ""}, SimpleNamespace(lat=lat, lon=lon), 100.0
        w.data.update(embanked=[])
        ledge.lay(w, slope)
        return len(w.data["embanked"])

    assert not walls("IE", 52.97, -9.43)  # the Cliffs of Moher
    assert walls("IT", 44.1, 9.74)  # the Via dell'Amore
    assert walls("IE", 52.97, -9.43, [house])  # a lane in a village


def test_the_ground_under_a_floor_that_a_place_tells_is_not_evened_up_through_it():
    _, met, yard, k = rough_yard()
    w = world(met, k)
    x, _ = w.grids[0].centres()
    w.data["floored"] = under = yard & (x > 5)
    apron.even(w)
    assert np.array_equal(w.ground[0][under], met.astype(np.float32)[under]) and w.notes


def test_a_quay_does_not_sag_towards_the_paved_floor_below_it():
    n = 128
    x, z = Grid(n / 2, n).centres()
    wavy = .1 * np.sign(np.sin(x) * np.sin(z * .8))
    w = world(np.where(z < 10, -1.0, -6.0) + wavy, np.full((2 * n, 2 * n), surface.PAVING, np.uint8))
    w.data["embanked"] = [(np.array([[-64.0, 10.0], [64.0, 10.0]]), np.full(2, -1.0), np.full(2, -6.0), True, False)]
    apron.even(w)
    assert np.abs(w.ground[0][z < 9] + 1).max() < .2 and np.abs(w.ground[0][z > 11] + 6).max() < .2


def test_a_gravel_street_runs_on_through_a_paved_harbour_yard():
    n = 128
    x, z = Grid(n / 2, n).centres()
    k = np.full((2 * n, 2 * n), surface.SOIL, np.uint8)
    street = lambda at, said: Feature(shapely.LineString([(-60, at), (60, at)]), {"subtype": "road", "class": "residential", "road_surface": said})
    near = {"segment": [street(-20, [{"value": "gravel", "between": None}]), street(20, [{"value": "gravel", "between": None, "guessed": True}])]}
    w = world(np.full((n, n), 2.0), k, near)
    w.data["fine"] = Grid(n / 2, 2 * n)
    w.data["made_ground"] = {0: np.ones((n, n), bool)}
    lane = lambda at: np.kron(abs(z - at) < 1.5, np.ones((2, 2), bool)) & np.kron(abs(x) < 50, np.ones((2, 2), bool))
    k[lane(-20) | lane(20)] = surface.GRAVEL
    out = quays.pave(w, 0, k)
    assert (out[lane(-20)] == surface.GRAVEL).all()  # the map says so
    assert (out[lane(20)] == surface.PAVING).all() and (out[lane(0)] == surface.PAVING).all()


def test_a_street_laid_level_on_a_bank_is_not_tilted_with_the_yard_below():
    n = 128
    x, z = Grid(n / 2, n).centres()
    ground = np.where(x < 0, 2.0, .7) + .05 * np.sin(z * .9) * (x > 0)
    k = np.full((2 * n, 2 * n), surface.PAVING, np.uint8)
    w = world(ground, k)
    apron.even(w)
    assert w.ground[0][(x > -5) & (x < 0) & (abs(z) < 40)].min() < 1.9  # as it was
    w = world(ground, k)
    w.data["tar"] = shapely.box(-8, -64, -1.5, 64)
    apron.even(w)
    assert np.allclose(w.ground[0][(x > -9) & (x < 0)], 2.0, atol=1e-3)
