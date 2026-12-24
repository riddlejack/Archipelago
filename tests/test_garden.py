"""Hedges and garden beds: where the map has them, what is planted, and what they keep clear of."""
from datetime import datetime
from types import SimpleNamespace

import numpy as np
import pytest
import shapely

from photocopy import garden, paving
from photocopy.sources.overture import Feature
from photocopy.surface import ASPHALT, FIELD, GRASS
from photocopy.raster import Grid


def _place(near, lat=37.802, lon=-122.419, month=7):
    notes = []
    return SimpleNamespace(data=dict(near=near, classes=[np.full((512, 512), GRASS, np.uint8)], scans=[None]), grids=[Grid(64., 128)], frame=SimpleNamespace(lat=lat, lon=lon),
                           origin_elevation=20., when=datetime(2024, month, 10, 12), notes=notes, note=lambda *a: notes.append(a))


def _hedge(line, **props):
    return Feature(shapely.LineString(line), {"class": "hedge", **props})


BED = Feature(shapely.box(10, 10, 18, 14), {"class": "flowerbed"})
HOUSE = Feature(shapely.box(-10, -10, 0, 0), {"class": "house"})


@pytest.mark.parametrize("lat,lon,want", [(37.80, -122.42, "cool"), (51.5, -0.1, "cool"), (43.7, 7.3, "warm"), (1.3, 103.8, "tropic"), (36.1, -115.2, "dry"),
                                          (41.88, -87.62, "snowy"), (40.72, -73.99, "snowy"), (33.75, -84.4, "cool")])
def test_the_gardeners_of_a_place_choose_from_its_own_list(lat, lon, want):
    assert garden.climate(_place({}, lat, lon)) == want


@pytest.mark.parametrize("which", list(garden.BEDS))
def test_every_list_has_something_in_flower_in_summer_and_says_which_species_it_is(which):
    summer, winter = garden._kinds(which, 7), garden._kinds(which, 1)
    assert summer and winter
    assert any(q["bloom"] is not None for q in summer)
    assert all(q["latin"] and q["h"][0] <= q["h"][1] and q["apart"] > 0 for q in summer + winter)
    assert sum(q["share"] for q in garden._kinds(which, 7)) > 0


def test_a_hedge_stands_along_its_line_at_the_height_the_map_tells():
    w = _place({"infrastructure": [_hedge([(-20, 5), (20, 5)], height="1.5")], "building": [HOUSE]})
    p = garden.plant(w)
    A, k = p["stand"], p["kinds"][0]
    assert k["form"] == "hedge" and abs(k["h"][0] - 1.5) < .15
    assert np.allclose(A[:, 2], 5, atol=1e-3)
    x = np.sort(A[:, 1])
    assert np.diff(x).max() < k["box"][0]  # each piece reaches the next: no gaps
    assert x[0] - k["box"][0] / 2 < -19.8 and x[-1] + k["box"][0] / 2 > 19.8
    assert any(n[0] == "hedges" and n[1] == "mapped" for n in w.notes)


def test_hydrangeas_fill_a_bed_in_san_francisco_and_not_in_london():
    def held(lat, lon):
        p = garden.plant(_place({"land_use": [Feature(shapely.box(10, 10, 40, 24), {"class": "flowerbed"})]}, lat, lon))
        return np.mean([p["kinds"][int(k)]["form"] == "hydrangea" for k in p["stand"][:, 0]])
    assert held(37.802, -122.419) > .6 > .35 > held(51.5, -.1)


def test_a_bed_keeps_to_a_few_colours_set_in_small_groups():
    got = garden._fill(shapely.box(0, 0, 16, 12), np.full(7, 1.), np.full(7, .7), np.random.default_rng(5), True, None, np.zeros(7, int))
    p, q = got[:, :2], got[:, 2]
    near = np.hypot(*(p[:, None] - p[None]).transpose(2, 0, 1)) + 99 * np.eye(len(p))
    assert 2 <= len(np.unique(q)) <= 3
    alike, chance = np.mean(q[near.argmin(1)] == q), ((np.unique(q, return_counts=True)[1] / len(q)) ** 2).sum()
    assert chance + .15 < alike < .85  # two to four of a colour side by side: not dealt out one by one, and no carpet of one


def test_a_bed_on_a_bank_is_planted_as_close_along_its_slope():
    b, one = shapely.box(0, 0, 12, 12), (np.array([1.]), np.array([.8]))
    level, bank = (len(garden._fill(b, *one, np.random.default_rng(3), True, rise)) for rise in (None, lambda x, z: 1.2 * x))
    assert 1.25 * level < bank < 1.8 * level


def test_a_clipped_hedge_goes_round_a_bend_and_keeps_a_square_corner():
    way = lambda q: np.degrees(np.abs(np.diff(np.unwrap(np.arctan2(*np.diff(q, axis=0).T)))))
    bend, corner = np.array([(0., 0.), (5., 0.), (9., 3.)]), np.array([(0., 0.), (5., 0.), (5., 5.)])
    eased = garden._eased(bend)
    assert way(eased).max() < 20 < way(bend).max() and (eased[[0, -1]] == bend[[0, -1]]).all()
    assert np.allclose(garden._eased(corner), corner)


def test_a_hedge_leaves_the_road_free():
    w = _place({"infrastructure": [_hedge([(-20, 5), (20, 5)])]})
    w.data["classes"][0][:, 246:266] = ASPHALT  # a lane five metres wide, across it
    x = garden.plant(w)["stand"][:, 1]
    assert len(x) and not ((x > -2.4) & (x < 2.4)).any()


def test_a_bed_is_dug_and_planted_within_its_edge():
    w = _place({"land_use": [BED]})
    k = garden.dig(w, w.data["classes"][0], Grid(64., 512))
    assert (k == FIELD).sum() * .0625 == pytest.approx(32, rel=.2)
    p = garden.plant(w)
    A = p["stand"]
    assert len(A) > 15 and set(A[:, 0].astype(int)) == set(range(len(p["kinds"])))
    assert shapely.contains_xy(BED.geom, A[:, 1], A[:, 2]).all()
    assert any(n[0] == "garden beds" and n[1] == "inferred" for n in w.notes)


def test_nothing_wild_comes_up_in_a_bed_or_along_its_rim():
    w = _place({"land_use": [BED]})
    garden.dig(w, w.data["classes"][0], Grid(64., 512))
    low = np.zeros((128, 128), np.uint8)
    low[:, :64] = 255
    garden.clear(w, low)
    dug = w.data["dug"][::4, ::4]
    assert (low[:, 64:][dug[:, 64:]] == 253).all() and (low[:, :64] == 255).all()
    assert dug.sum() < (low == 253).sum() + dug[:, :64].sum() < 5 * dug.sum()


def test_a_bed_walled_in_between_two_bends_is_planted_where_the_map_has_none():
    w = _place({"land_use": [BED]})
    w.data["walled"] = [shapely.box(8, 8, 30, 16)]
    A = garden.plant(w)["stand"]
    assert ((A[:, 1] > 19) & (A[:, 1] < 30)).sum() > 20  # beyond the bed the map has
    assert "1 beds lie where the map has them and 1 between" in next(n[3] for n in w.notes if n[0] == "garden beds")


def test_a_small_garden_behind_a_hedge_is_a_bed_and_no_pavement():
    ring = shapely.box(-20, 20, -8, 30)
    w = _place({"land_use": [Feature(ring, {"class": "garden"})], "infrastructure": [_hedge(ring.exterior.coords)]})
    assert len(garden.hedged(w)) == 1 and paving.planted(w)[0].within(ring)


def test_no_wild_bush_comes_up_among_what_is_planted():
    w = _place({"land_use": [BED], "infrastructure": [_hedge([(-20, 5), (-5, 5)])]})
    low = np.full((128, 128), 40, np.uint8)
    low[0, 0] = 255
    garden.clear(w, low)
    assert low[76, 78] == 251 and low[69, 52] == 251 and low[0, 0] == 255 and low[20, 20] == 40


def test_where_the_map_has_no_garden_nothing_is_planted():
    w = _place({"building": [HOUSE]})
    assert garden.plant(w) is None and not w.notes


def test_a_garden_is_the_same_every_time():
    a, b = (garden.plant(_place({"land_use": [BED]}))["stand"] for _ in range(2))
    assert np.array_equal(a, b)


def test_the_hedge_beside_a_walled_bed_stands_on_its_wall_in_one_piece():
    bed = shapely.box(10, 10, 30, 14)
    w = _place({"infrastructure": [_hedge([(9, 9.6), (17, 9.6)]), _hedge([(20, 9.4), (31, 9.4)]), _hedge([(-30, -20), (-10, -20)])]})
    w.data["walled"] = [bed]
    runs = garden._on_the_wall(garden._mapped(w)[0], w.data["walled"])
    inside = [a for a, _ in runs if bed.contains(a)]
    assert len(inside) == 1 and inside[0].length > 17  # the gap is closed, and none is left in the gutter
    assert sum(a.length for a, _ in runs if not bed.intersects(a)) == pytest.approx(20)
    p = garden.plant(w)
    hedge = [i for i, q in enumerate(p["kinds"]) if q["form"] == "hedge"]
    at, other = (p["stand"][np.isin(p["stand"][:, 0], hedge) == v][:, 1:3] for v in (True, False))
    near = at[at[:, 1] > 0]
    assert len(near) and shapely.contains_xy(bed, near).all()
    assert np.hypot(*(other[:, None] - near[None]).transpose(2, 0, 1)).min() > .25


def test_a_clipped_hedge_a_laser_saw_too_low_is_still_a_hedge():
    w = _place({"infrastructure": [_hedge([(-20, 5), (20, 5)])], "building": [HOUSE]})
    n = w.grids[0].n
    w.data["scans"] = [SimpleNamespace(roof=np.zeros((n, n)), ground=np.zeros((n, n)), surface=np.full((n, n), .4))]
    assert garden.plant(w)["stand"][:, 3].mean() > .5


def test_a_walled_bed_reaches_as_far_as_the_maps_hedge_and_nothing_hangs_over_its_edge():
    ring = shapely.box(4, 4, 24, 14)
    w = _place({"land_use": [Feature(ring, {"class": "garden"})], "infrastructure": [_hedge(ring.exterior.coords)], "building": [HOUSE]})
    assert garden.outlines(w)[0].equals(ring)
    road = SimpleNamespace(geom=shapely.LineString([(0, 0), (0, 2), (20, 2), (26, 4), (26, 16), (40, 18)]), props={"class": "residential", "width_rules": [{"value": 3.}]})
    plan = SimpleNamespace(kerbed=[road], asphalt=road.geom.buffer(1.5), paths=[], houses=[])
    held = paving.beds(plan, garden.outlines(w))
    assert shapely.union_all(held).contains(ring.buffer(-.8))
    w.data["walled"] = held
    p = garden.plant(w)
    wide = np.array([k["form"] != "hedge" for k in p["kinds"]])[p["stand"][:, 0].astype(int)]
    edge = shapely.distance(shapely.points(p["stand"][wide, 1:3]), shapely.union_all(held).boundary)
    assert wide.sum() > 20 and edge.min() > .3  # each stands back by half its own width, more or less
    said = next(n[3] for n in w.notes if n[0] == "garden beds")
    assert "beds lie where the map has them" in said and "nothing says so" not in said


def test_every_hedge_has_leaves_of_its_own_length():
    assert {k[1] for row in garden.HEDGES.values() for k in row} <= set(garden.LEAVES)
    assert all(.005 < long < .15 and set_ in garden.TWIGS for long, set_ in garden.LEAVES.values())


def test_a_garden_rose_has_a_wild_roses_leaves_and_its_own_flowers():
    rose = dict(form="rosebush", latin="Rosa × hybrida")
    assert garden.twigs(rose) == "rosa-canina" and garden.twigs(dict(form="hedge", latin="Buxus sempervirens")) is None
    got = garden.wear(rose, dict(file="a.webp", look=dict(len=[.1, .2], gap=.1, lead=.3), bloom=dict(share=.26, len=.055)))
    assert got == dict(file="a.webp", look=dict(len=[.1, .2], gap=.1))


def test_a_hedge_between_fields_is_a_row_of_bushes_and_not_a_box():
    w = _place({"infrastructure": [_hedge([(-20, 5), (20, 5)], height="1.6")]})
    p = garden.plant(w)
    assert {k["form"] for k in p["kinds"]} == {"shrub"} and {"Crataegus monogyna", "Prunus spinosa"} <= {k["latin"] for k in p["kinds"]}
    x = np.sort(p["stand"][:, 1])
    assert np.diff(x).max() < 1.6 and np.abs(p["stand"][:, 2] - 5).max() < .8  # grown into each other, and on the line
    w = _place({"infrastructure": [_hedge([(-20, 5), (20, 5)])], "building": [HOUSE]})
    w.frame.lat = 63.5
    assert {k["form"] for k in garden.plant(w)["kinds"]} == {"shrub"}  # nor does anybody clip one in Iceland
