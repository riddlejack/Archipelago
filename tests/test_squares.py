"""Squares are laid whole, level with the pavement beside them, and their courses run with the longest front."""
import math
from types import SimpleNamespace

import numpy as np
import pytest
import shapely

from photocopy import paving, squares, surface
from photocopy.raster import Grid


def _town(turn=.3):
    c, s = math.cos(turn), math.sin(turn)
    spin = lambda q: shapely.transform(q, lambda p: p @ np.array([[c, s], [-s, c]]))
    square = spin(shapely.Point(0, 0).buffer(20))
    house, small = spin(shapely.box(-15, -34, 25, -19)), spin(shapely.box(19, -5, 30, 4))
    return SimpleNamespace(square=square, houses=[house, small])


def _world(t):
    f = SimpleNamespace(geom=t.square, props={"class": "plaza"})
    kerb = np.zeros((41, 11), np.float32)
    kerb[:, 0], kerb[:, 1], kerb[:, 3], kerb[:, 4], kerb[:, 10] = np.linspace(-20, 20, 41), 17, 1, .3, .14
    notes = []
    return SimpleNamespace(data={"near": {"land_use": [f]}, "kerbs": kerb, "kerb_runs": [[0, 41]], "laid": []}, note=lambda *a: notes.append(a))


def test_a_square_is_covered_once_and_runs_with_its_longest_front():
    t = _town()
    w, plan = _world(t), SimpleNamespace(asphalt=shapely.box(-50, 17, 50, 30), houses=t.houses, box=shapely.box(-100, -100, 100, 100))
    found = squares.find(w, plan, {}, lambda place: 3)
    squares.lay(w, t.houses, found, lambda *_: (.1, .1, .1), .14)
    p, i = w.data["squares"]
    a, b, c = (p[i[k::3], :2].astype(float) for k in range(3))
    turn = (b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (b[:, 1] - a[:, 1]) * (c[:, 0] - a[:, 0])
    want = t.square.difference(plan.asphalt).difference(shapely.union_all(t.houses).buffer(-.15)).area
    assert (turn < 1e-9).all() and abs(-turn.sum() / 2 - want) < .02 * want
    way, _ = squares.heading(found[0][0], (shapely.STRtree(np.asarray(t.houses, object)), np.asarray(t.houses, object)))
    assert abs(math.remainder(way - .3, math.pi)) < .02
    # it rises to the kerb beside the street and lies low far from it
    assert p[np.argmin(np.hypot(p[:, 0], p[:, 1] - 17)), 2] > .13 and p[np.argmin(p[:, 1]), 2] < .02


def test_a_pinhole_in_a_square_is_paved_over_and_a_garden_in_it_is_not():
    t = _town()
    booth, court = shapely.box(-9, -1, -7.4, .6), shapely.box(2, 2, 7, 7)
    t.square = t.square.difference(shapely.union_all([booth, court]))
    plan = SimpleNamespace(asphalt=shapely.box(-50, 17, 50, 30), houses=t.houses, box=shapely.box(-100, -100, 100, 100))
    laid = shapely.union_all([g for g, _ in squares.find(_world(t), plan, {}, lambda place: 3)])
    assert laid.contains(booth.buffer(.1)) and laid.intersection(court).area < .01


def test_a_yards_open_side_comes_down_to_the_ground():
    w = _world(_town())
    yard, house = shapely.box(-6, 9, 6, 16.95), shapely.box(-6, 4, 6, 9)
    squares.lay(w, [house], [(yard, 3)], lambda *_: (.1, .1, .1), .14)
    p = w.data["squares"][0]
    side, kerb, wall = np.abs(np.abs(p[:, 0]) - 6) < .01, p[:, 1] > 16.9, p[:, 1] < 9.01
    assert (p[side & ~kerb & ~wall, 2] < .02).all() and (p[~side, 2] > .1).all() and (p[kerb, 2] > .1).all()


def test_a_terrace_the_map_forgot_is_traced_and_its_weeds_are_pulled():
    from photocopy import surface
    from photocopy.raster import Grid
    grid = Grid(64, 256, 0, 0)
    x, z = grid.centres()
    k = np.where((abs(x) < 20) & (abs(z) < 12), surface.PAVING, surface.GRASS).astype(np.uint8)
    k[(x - 5) ** 2 + z ** 2 < 9] = surface.GRASS
    w = SimpleNamespace(data={"near": {}, "paved": [shapely.box(-20, 8, 20, 12)]})
    k, left = squares.rest(w, k, grid)
    assert k[(x - 5) ** 2 + z ** 2 < 4].min() == surface.PAVING and k[abs(x) > 30].max() == surface.GRASS
    assert len(left) == 1 and abs(left[0].area - 40 * 20) < 90


def test_footpaths_are_laid_in_what_the_map_or_somebody_says():
    from photocopy import paving
    from photocopy.sources.overture import Feature
    walk = lambda line, **p: Feature(shapely.LineString(line), {"subtype": "road", "class": "footway", **p})
    brick, plain = walk([(-30, 0), (0, 0), (20, 15)], road_surface=[dict(value="paving_stones", between=None)]), walk([(-10, -20), (-10, 20)])
    dirt = walk([(-30, 10), (30, 10)], road_surface=[dict(value="unpaved", between=None)])
    plaza = dict(geom=shapely.box(-4, -4, 4, 4), laid="bricks", colour="#804030")
    w = SimpleNamespace(place={"cc": "US"}, data={"near": {"segment": [brick, plain, dirt]}, "grounds": [plaza]})
    plan = SimpleNamespace(asphalt=shapely.box(16, -50, 50, 50), houses=[], box=shapely.box(-100, -100, 100, 100))
    got = paving.walks(w, plan, [])
    of = lambda k: shapely.union_all([g for g, q in got if q == k])
    assert {k for _, k in got} == {paving.BLOCKS, paving.CONCRETE} and "walk" in plain.props
    assert of(paving.BLOCKS).contains(shapely.box(-29, -.9, -5, .9)) and of(paving.BLOCKS).contains(plaza["geom"].buffer(-.01)) and not of(paving.BLOCKS).intersects(plan.asphalt.buffer(-.01))
    assert of(paving.CONCRETE).intersection(of(paving.BLOCKS)).area < 1e-6 and not shapely.union_all([g for g, _ in got]).contains(shapely.Point(-25, 10))
    _, tint, _ = paving._stone(w)
    assert tint(paving.BLOCKS, 1, 1)[0] > 1.8 * tint(paving.BLOCKS, 1, 1)[2] and tint(paving.BLOCKS, -20, 0) == paving.BRICK


def test_a_strip_that_crosses_itself_is_still_taken_away():
    bow = shapely.Polygon([(0, 0), (4, 4), (4, 0), (0, 4)])
    left = squares.apart([(shapely.box(-1, -1, 5, 5), 1)], [bow, shapely.box(0, 0, 1, 1)])
    assert left and all(g.is_valid for g, _ in left)


def test_paving_is_cut_where_a_wall_holds_the_ground_up():
    from photocopy import embank
    from photocopy.raster import Grid
    t = _town()
    w = _world(t)
    # as embank.lay lists one: the high ground on the right of the line, here to the south (z grows to the south)
    w.data["embanked"] = [(np.array([[30.0, 0.0], [-30.0, 0.0]]), np.zeros(2) + 5, np.zeros(2), False, False)]
    k = embank._signed([w.data["embanked"][0][0]], Grid(32, 64), 4)[0]
    assert k[34, 32] > 0 > k[29, 32]
    plan = SimpleNamespace(asphalt=shapely.box(-50, 17, 50, 30), houses=t.houses, box=shapely.box(-100, -100, 100, 100))
    squares.lay(w, t.houses, squares.find(w, plan, {}, lambda place: 3), lambda *_: (.1, .1, .1), .14)
    p, i = w.data["squares"]
    z = p[i.astype(int), 1].reshape(-1, 3)
    assert not ((z.min(1) < -.5) & (z.max(1) > .5)).any()
    assert z[z > 0].min() > 2.2 and z[z < 0].max() < -.85 and (z > 2.4).any() and (z < -1).any()


def test_a_slip_by_the_sea_is_poured_in_one_piece_and_a_level_yard_beside_it_is_laid():
    g = Grid(64, 256)
    x, z = g.centres()
    ground = np.where(z < 0, np.clip((20 - x) * .2, 0, 6), 1.5).astype(np.float32)
    w = SimpleNamespace(grids=[g], ground=[ground], data={"sea": {0: x > 20}})
    slip, yard, inland = shapely.box(0, -20, 18, -5), shapely.box(0, 5, 18, 20), shapely.box(-50, -20, -30, -5)
    assert paving._slips(w, [slip, yard, inland]) == {0}
    w.data = {}
    assert paving._slips(w, [slip]) == set()
    # and its joints lie seven times as far apart
    w = SimpleNamespace(data={"kerbs": np.zeros((0, 11), np.float32), "near": {}, "ground": None})
    w.data["embanked"] = []
    squares.lay(w, [], [(shapely.box(0, 0, 14, 14), 3), (shapely.box(20, 0, 34, 14), 3)], lambda *_: (.1, .1, .1), .14, poured={0})
    p = w.data["squares"][0]
    a, b = p[p[:, 0] < 17], p[p[:, 0] > 17]
    assert abs(np.ptp(b[:, 3]) / np.ptp(a[:, 3]) - 7) < .01


def test_what_a_map_leaves_out_of_a_walk_goes_on_in_its_stone():
    from photocopy import surface
    grid = Grid(64, 256, 0, 0)
    x, z = grid.centres()
    k = np.where((abs(x) < 40) & (abs(z) < 14), surface.PAVING, surface.GRASS).astype(np.uint8)
    k[(abs(x) < 8) & (z > 40) & (z < 52)] = surface.PAVING  # and a yard by itself
    w = _world(_town())
    w.place, w.grids = {}, [grid]
    mapped = shapely.box(-40, -14, 40, 8)
    tints = iter([(.3, .3, .3), (.1, .1, .1), (.2, .2, .2), (.4, .4, .4)])
    squares.lay(w, [], [(mapped, 3)], lambda *_: next(tints), 0)
    _, left = squares.rest(SimpleNamespace(data={"near": {}, "paved": [mapped]}), k, grid)
    got = [squares.goes_on(g, w.data["manners"]) for g in left]
    assert sorted(q is None for q in got) == [False, True]
    by = next(i for i, q in enumerate(got) if q is not None)
    first = len(w.data["squares"][0])
    squares.lay(w, [], [(g, 5) for g in left], lambda *_: next(tints), 0, like={by: got[by]})
    p = w.data["squares"][0]
    old, new = p[:first], p[first:]
    walk, yard = new[new[:, 1] < 20], new[new[:, 1] > 30]
    assert np.allclose(walk[:, 6:9], .3) and (walk[:, 5] == 3).all() and (yard[:, 5] == 5).all() and not np.allclose(yard[:, 6:9], .3)
    at = lambda q: np.linalg.lstsq(np.column_stack([q[:, :2], np.ones(len(q))]).astype(float), q[:, 3:5].astype(float), rcond=None)[0]
    assert np.allclose(at(old), at(walk), atol=1e-2)  # the joints run through


def test_a_yard_the_map_has_no_name_for_meets_the_square_beside_it_along_the_squares_own_edge():
    grid = Grid(32, 128)
    mapped = shapely.Polygon([(-20, -20), (22, -3), (16, 12), (-26, -5)])
    _, left = squares.rest(SimpleNamespace(data={"near": {}, "paved": [mapped]}), np.full((128, 128), surface.PAVING, np.uint8), grid)
    yard = shapely.union_all(left)
    assert yard.intersection(mapped).area < .01  # neither over it, where the two came through one another in teeth
    assert shapely.box(-28, -28, 28, 28).difference(yard).difference(mapped).area < .01  # nor short of it


def test_a_strip_between_two_pavings_is_laid_however_narrow_it_is():
    grid = Grid(32, 256)
    x, z = grid.centres()
    lane, floor = shapely.box(-31, -20, 31, 0), shapely.box(-31, 1.25, 31, 20)
    stone = np.where((z > -20) & (z < 20), surface.PAVING, surface.GRASS).astype(np.uint8)
    _, left = squares.rest(SimpleNamespace(data={"near": {}, "paved": [lane, floor]}), stone, grid)
    assert abs(shapely.union_all(left).intersection(shapely.box(-31, 0, 31, 1.25)).area - 62 * 1.25) < 2
    stone[(z > 1) | (z < -20)] = surface.GRASS  # the same strip with a lawn beyond it is the lane's ragged hem
    _, left = squares.rest(SimpleNamespace(data={"near": {}, "paved": [lane]}), stone, grid)
    assert not left


def test_a_few_paved_cells_in_the_green_beside_a_lane_are_more_of_the_green():
    grid = Grid(32, 128)
    x, z = grid.centres()
    lane = shapely.box(-33, -6, 33, 0)
    k = np.where((z > -6) & (z < 0), surface.PAVING, surface.GRASS).astype(np.uint8)
    k[(abs(x) < 5) & (z > 0) & (z < 3)] = surface.COBBLE  # wide of the mark
    k[(abs(x) < 10) & (z > 10) & (z < 20)] = surface.PAVING  # a yard, which may be too far off to be laid
    k[(x > 20) & (z > 0) & (z < 3)] = surface.PAVING  # a forecourt, before a house
    k[(x > 19) & (z > 3)] = surface.ROOFTOP
    k[(x > 18) & (x < 20) & (z > 0)] = surface.ROOFTOP
    got = squares.scraps(k, grid, [lane])
    assert (got[(abs(x) < 5) & (z > 0) & (z < 3)] == surface.GRASS).all()
    rest = ~((abs(x) < 5) & (z > 0) & (z < 3))
    assert (got[rest] == k[rest]).all()


def test_one_square_has_two_pavings_at_most():
    side = [shapely.box(x, 0, x + 10, 10) for x in (0, 10, 20, 30)]
    assert [k for _, k in squares.agreed([(g, None) for g in side], lambda g: 5)] == [5] * 4  # nobody says: one town, one stone
    k = [k for _, k in squares.agreed(list(zip([*side[:3], shapely.box(30, 0, 60, 10)], (1, 2, None, 3))), lambda g: 5)]
    assert len(set(k)) == 2 and 3 in k  # the greatest that the map names stay
    k = [k for _, k in squares.agreed([(side[0], 1), (shapely.box(200, 0, 210, 10), None)], lambda g: 5)]
    assert k == [1, 5]  # and the square across town is another town's guess


def test_a_yard_goes_on_with_what_lies_beside_it():
    left = [shapely.box(10, 0, 20, 10), shapely.box(20, 0, 30, 10), shapely.box(90, 0, 99, 9)]
    manners = [(shapely.box(0, 0, 10, 10), 0, (0, 0), 6, None)]
    assert squares.as_beside(left, manners, lambda i, g: 2) == [6, 6, 2]


def test_where_two_pavings_meet_lies_one_row_of_edge_stones():
    great, small = shapely.box(0, 0, 40, 30), shapely.box(40, 0, 52, 30)
    found, manners = [(great, 3), (small, 5)], {}
    rows = squares.hands(found, manners, lambda g, laid: (g, .1 * laid, (0, 0), laid, (.1, .1, .1)), [])
    row = shapely.union_all([p for _, p in rows])
    assert abs(row.area - 30 * squares.EDGE) < .3 and small.buffer(.01).contains(row)  # taken out of the smaller of the two
    manners = {}
    assert not squares.hands([(great, 3), (small, 3)], manners, lambda g, laid: (g, float(g.area), (0, 0), laid, (.1, .1, .1)), [])
    assert manners[0][1:] == manners[1][1:]  # the same stone: its courses run on through both


def test_no_teeth_where_an_outline_was_traced_from_cells():
    from rasterio import Affine
    from rasterio.features import shapes
    y, x = np.mgrid[0:240, 0:240] / 2
    trace = lambda m: next(shapely.geometry.shape(q) for q, _ in shapes(m.astype(np.uint8), mask=m, transform=Affine(.5, 0, 0, 0, .5, 0)))
    for cell in (1, 3):  # half a metre, and a metre and a half
        round_ = trace(np.kron((np.hypot(x - 60, y - 60) < 40)[::cell, ::cell], np.ones((cell, cell), bool)))
        got = squares._unstepped(round_)
        assert round_.length > 1.2 * 2 * np.pi * 40 and got.length < 1.03 * 2 * np.pi * 40 and got.area == pytest.approx(round_.area, rel=.02)
    box = trace((abs(x - 60) < 20) & (abs(y - 60) < 3))
    assert squares._unstepped(box).equals(box)  # a house's own corners stay


def test_a_planted_bank_in_the_midst_of_paving_stays_one():
    k, grid = np.full((128, 128), surface.PAVING, np.uint8), Grid(32, 128)
    k[60:72, 60:72] = k[20:32, 20:32] = surface.SCRUB
    bank = shapely.box(-2, -2, 4, 4)
    k, left = squares.rest(SimpleNamespace(data={"near": {}, "paved": [], "banked": [bank]}), k, grid)
    assert (k[60:72, 60:72] == surface.SCRUB).all() and (k[20:32, 20:32] == surface.PAVING).all()  # what nobody planted is a speck
    assert shapely.union_all(left).intersection(bank.buffer(-1)).area < .1
