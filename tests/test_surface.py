"""What the ground is made of, told from land cover, the picture from the air and the laser."""

import numpy as np
import pytest
import shapely

from photocopy import surface
from photocopy.sources.overture import Feature


def test_land_covers_lose_their_ten_metre_squares():
    """A bank of grass by a gravel bar, told in squares, with a picture from the air that has the true winding line and a clearing no square knew of."""
    n = 256
    yy, xx = np.mgrid[:n, :n]
    line = 128 + 9 * np.sin(xx / 23)
    true = np.where(yy < line, 30, 60)
    told = np.kron(np.where(np.add.reduceat(np.add.reduceat(true == 30, np.arange(0, n, 8), 0), np.arange(0, n, 8), 1) > 32, 30, 60), np.ones((8, 8), int)).astype(np.uint8)
    seen = np.where((true == 30)[..., None], [.05, .09, .035], [.3, .27, .23]).astype(np.float32)
    got = surface.settled(1.0, told, seen)
    assert (got != true).mean() < .4 * (told != true).mean()
    alone = surface.settled(1.0, told)
    runs = lambda k: np.mean([(np.diff(np.argmax(k == 60, 0)) == 0).mean()])
    assert runs(alone) < .7 * runs(told)  # it wanders where nothing was seen
    seen[60:75, 100:120] = [.3, .27, .23]
    assert (surface.opened(1.0, got, seen)[63:72, 103:117] == 60).all()
    wood = np.full((n, n), 10, np.uint8)
    top = np.zeros((n, n), np.float32)
    top[40:60, 40:60] = 9
    out = surface.opened(1.0, wood, np.broadcast_to(np.float32([.05, .09, .035]), (n, n, 3)), top)
    assert out[50, 50] == 10 and out[150, 150] == 30


def test_a_shadow_in_the_picture_from_the_air_is_not_the_colour_of_the_ground():
    rng = np.random.default_rng(3)
    grass = np.array([.46, .47, .36], np.float32) * (1 + .05 * rng.standard_normal((200, 200, 1)).astype(np.float32))
    seen = grass.copy()
    seen[80:104, 60:140] = grass[80:104, 60:140] * [.28, .33, .46]  # behind a row of trees: dark, and lit by the sky alone
    out = surface.sunlit(seen, .5)
    shade, about = out[84:100, 64:136].mean((0, 1)), out[:60].mean((0, 1))
    assert np.all(np.abs(shade / about - 1) < .15)
    assert np.allclose(out[:60], seen[:60], atol=.01)  # and what lay in the sun is left as it was


def test_dry_ground_in_a_square_of_water_is_what_the_nearest_land_is():
    cover = np.full((40, 40), 30, np.uint8)
    cover[:, 20:] = 80
    wet = np.zeros((40, 40), bool)
    wet[:, 26:] = True
    out = surface.ashore(cover, wet)
    assert (out[:, 20:26] == 30).all() and (out[:, 26:] == 80).all()


def test_squares_of_water_on_a_dry_hillside_go_by_the_sea_as_by_a_pond():
    cover = np.full((40, 40), 30, np.uint8)
    cover[:, 20:] = 80
    sea = np.zeros((20, 20), bool)
    sea[:, 13:] = True
    assert (surface.dried(cover, sea) == 80).sum() == 40 * 14
    assert surface.dried(cover, None) is cover and surface.dried(cover, np.zeros((20, 20), bool)) is cover


def test_a_bank_by_a_quay_that_was_taken_for_water_is_no_yard():
    k = np.full((40, 40), surface.GRASS, np.uint8)
    k[:, 20:] = surface.PAVING
    taken = np.zeros((40, 40), bool)
    taken[:, 20:30] = True
    slope = np.where(np.arange(40)[:, None] < 20, .5, .02) * np.ones((1, 40))
    out = surface.unseen(k, taken, 1.0, slope)
    assert (out[:20, 20:30] == surface.GRASS).all() and (out[20:, 20:] == surface.PAVING).all() and (out[:, 30:] == surface.PAVING).all()


def test_snow_of_a_mountain_starts_where_it_lies_and_not_where_a_far_ring_dips_under_the_horizon():
    from types import SimpleNamespace as S

    n = 64
    up = np.linspace(0, 1500, n)[:, None] * np.ones((1, n))
    k = np.where(up > 1000, surface.SNOW, surface.ROCK)
    k[:, ::3] = surface.ROCK
    c = np.where((k == surface.SNOW)[..., None], surface.ALBEDO[surface.SNOW], np.array([.02, .05, .02]))
    w = S(grids=[S(cell=8)] * 4, ground=[up, up, up, up - 900], data=dict(classes=[k] * 4, colours=[c] * 4))
    doc = surface.patchy(w)
    assert 800 < doc["low"] < 1050
    grey = np.array(doc["bare"])
    assert grey.min() > .05 and np.ptp(grey) < .1  # a shadow under a wood is no colour for rock
    w.data["classes"] = [np.full((n, n), surface.ROCK)] * 4
    assert surface.patchy(w) is None


def test_no_dry_land_is_teal():
    c, k = np.full((64, 64, 3), (.14, .11, .07), np.float32), np.full((64, 64), surface.SOIL, np.uint8)
    c[20:30, 20:30] = (.01, .12, .14)
    c[40:50, 40:50] = (.05, .09, .02)  # grass may be green
    got = surface.earthly(c, k)
    assert got[25, 25, 0] > got[25, 25, 2] and np.allclose(got[45, 45], c[45, 45]) and np.allclose(got[0, 0], c[0, 0])


def test_rock_at_a_wood_s_edge_is_the_hue_of_the_rock():
    k = np.full((256, 256), surface.FOREST, np.uint8)
    k[:, :128] = surface.ROCK
    c = np.where((k == surface.ROCK)[..., None], np.array([.30, .29, .27]), np.array([.05, .08, .03])).astype(np.float32)
    c[:, 120:128] = (.12, .18, .11)  # a square of the satellite's with some of both
    out = surface.bare_edges(c, k, 1.0)
    assert np.all(out[50:200, 124, 1] < 1.08 * out[50:200, 124, 0])
    assert np.allclose(out[50:200, 124] @ [.3, .6, .1], c[50:200, 124] @ [.3, .6, .1], rtol=.02)
    assert np.allclose(out[:, 128:], c[:, 128:]) and np.allclose(out[:, :100], c[:, :100])


def test_a_street_is_as_wide_as_the_tracks_in_it():
    from types import SimpleNamespace

    import shapely
    piece = lambda kind, c, y: SimpleNamespace(props={"subtype": kind, "class": c}, geom=shapely.LineString([(0, y), (80, y)]))
    street, lane, far = piece("road", "residential", 0), piece("road", "residential", 40), piece("rail", "tram", 48)
    surface.fit_roads([street, lane, piece("rail", "tram", -1.5), piece("rail", "tram", 2.9), far], [], "PT")
    assert street.props["tracks"] and street.props["fits"] >= 2 * 2.9 + 2.7
    assert "tracks" not in lane.props and lane.props["fits"] < street.props["fits"]


def test_the_sea_leaves_no_turquoise_on_dry_rocks():
    sat = np.full((200, 200, 3), (.22, .20, .17), np.float32)
    wet = np.zeros((200, 200), bool)
    wet[:, :80] = True
    sat[:, :95] = (.05, .22, .24)
    sat[150:, 95:] = (.10, .18, .05)
    got = surface.undyed(sat, wet, 4.0)
    assert (got[wet] == sat[wet]).all() and np.allclose(got[:, 130:], sat[:, 130:])
    dry = got[20:120, 82:93]
    assert (dry[..., 0] > dry[..., 2]).all()
    assert surface.undyed(sat, ~wet & False, 4.0) is sat


def test_a_bank_by_the_sea_that_was_taken_for_water_is_turf_and_not_dark_earth():
    """Kilkee's lay as gray as tar between the cliff and the road."""
    k = np.full((100, 100), surface.GRASS, np.uint8)
    wet, taken = np.zeros((2, 100, 100), bool)
    wet[:, :40], taken[:, 40:50] = True, True
    k[wet], k[taken] = surface.BED, surface.SOIL
    k[:, 90:] = surface.SOIL
    got = surface.unseen(k, taken, 1.0)
    assert (got[taken] == surface.GRASS).all() and (got[:, 90:] == surface.SOIL).all() and (got[wet] == surface.BED).all()
    sat = np.where(taken[..., None], .04, np.float32((.10, .13, .05))) * np.ones((100, 100, 3), np.float32)
    lit = surface.undyed(sat, wet, 1.0, taken=taken)
    assert np.allclose(lit[50, 45], (.10, .13, .05), atol=.02) and np.allclose(surface.undyed(sat, wet, 1.0)[50, 45], .04, atol=.02)


def test_a_beach_goes_on_to_the_foot_of_its_cliff():
    k = np.full((60, 60), surface.GRASS, np.uint8)
    sand, face = np.zeros((60, 60), bool), np.zeros((60, 60), bool)
    sand[:, :20], face[:, 34:38] = True, True
    high = np.where(np.arange(60) < 34, 4., 40.) * np.ones((60, 1))
    got = surface.to_the_foot(k, sand, face, high, np.zeros((60, 60)), 1.0)
    assert (got[:, 21:34] == surface.SAND).all() and (got[:, 38:] == surface.GRASS).all()
    assert (surface.to_the_foot(k, sand, face & False, high, np.zeros((60, 60)), 1.0) == k).all()


def test_under_the_trees_of_a_suburb_lies_lawn_and_round_a_cabin_a_wood():
    import shapely
    from photocopy.raster import Grid
    from photocopy.sources.overture import Feature
    g = Grid(128, 256)
    k, flat = np.full((256, 256), surface.FOREST, np.uint8), np.zeros((256, 256), np.float32)
    rows = [Feature(shapely.box(x - 7, z - 5, x + 7, z + 5), {}) for x in range(-110, 111, 24) for z in range(-100, 101, 40)]
    lawn = surface.under_garden_trees(g, k, flat, {"building": rows})
    middle = lawn[64:192, 64:192]
    assert (middle == surface.GRASS).mean() > .9
    assert (surface.under_garden_trees(g, k, flat + 1, {"building": rows}) == surface.FOREST).all()  # not on a hillside
    assert (surface.under_garden_trees(g, k, flat, {"building": rows[30:32]}) == surface.FOREST).all()


def test_a_building_site_in_the_middle_of_a_city_is_no_meadow():
    import shapely
    from photocopy.raster import Grid
    from photocopy.sources.overture import Feature
    g = Grid(128, 256)
    site = Feature(shapely.box(-30, -20, 30, 20), {"class": "construction"})
    blocks = [Feature(shapely.box(x, z, x + 40, z + 40), {}) for x in range(-128, 100, 56) for z in range(-128, 100, 56) if not (-60 < x < 40 and -50 < z < 30)]
    k = lambda b: surface.classify(g, np.full((256, 256), 50, np.uint8), np.zeros((256, 256), np.float32), {"land_use": [site], "building": b})[118:138, 108:148]
    assert (k(blocks) == surface.PAVING).all() and (k([]) == surface.SOIL).all()


def test_a_bare_dome_in_a_desert_is_rock_to_its_top_and_a_dune_is_not():
    n, cell = 400, 8.0
    x, z = np.meshgrid((np.arange(n) - n / 2 + .5) * cell, (np.arange(n) - n / 2 + .5) * cell)
    far = np.hypot(x, z)
    cover = np.where(far < 700, 60, 30).astype(np.uint8)
    cover[(far < 700) & (x > 100) & (x < 200)] = 30  # a stripe that the land cover takes for grass
    rock = np.clip((700 - far) * 1.4, 0, 250).astype(np.float32)
    m = surface.domes(rock, cell, cover)
    assert m[far < 550].mean() > .98 and not m[far > 760].any()
    dune = np.clip((900 - far) * .6, 0, 250).astype(np.float32)
    assert not surface.domes(dune, cell, np.full_like(cover, 60)).any()


def test_rock_that_was_seen_in_shade_is_not_violet():
    from photocopy.raster import Grid
    g = Grid(64, 128)
    k = np.full((128, 128), surface.ROCK, np.uint8)
    k[:, 100:] = surface.SNOW
    sat = np.broadcast_to(np.array([.07, .067, .092], np.float32), (128, 128, 3)).copy()
    c = surface.colour(g, k, sat, None, None)
    rock, snow = c[:, :90].reshape(-1, 3), c[:, 104:].reshape(-1, 3)
    assert (rock[:, 2] <= rock[:, 1]).all() and rock[:, :2].min() > .04
    assert (snow[:, 2] > .98 * snow[:, 1]).all()  # (snow is, a little)


def test_a_deck_is_as_wide_as_the_road_that_leads_to_it():
    way = lambda p, **more: Feature(shapely.LineString(p), {"subtype": "road", "class": "secondary", **more})
    land, deck = way([(0, 0), (100, 0)]), way([(100, 0), (150, 0)], road_flags=[{"values": ["is_bridge"], "between": None}])
    surface.fit_decks([land, deck], "CA")
    surface.fit_roads([land, deck], [], "CA")
    assert surface.width_of(deck) == pytest.approx(surface.width_of(land), abs=.02)


def test_a_shape_whose_corner_the_box_only_grazes_costs_no_world(monkeypatch):
    def throws(*_):
        raise shapely.errors.GEOSException("Invalid number of points in LinearRing found 3 - must be 0 or >= 4")
    monkeypatch.setattr(shapely, "clip_by_rect", throws)
    assert [round(q.area, 6) for q in surface.cut([shapely.box(0, 0, 4, 4), shapely.box(8, 8, 9, 9)], 2, 2, 6, 6)] == [4, 0]


def test_a_lawn_seen_in_june_is_white_under_snow():
    """Central Park on 2 February 2021: the aerial picture's summer green, lifted to snow's brightness, was a neon lawn."""
    n = 64
    k = np.full((n, n), surface.SNOW, np.uint8)
    seen = np.tile(np.array([.33, .47, .30], np.float32), (n, n, 1))
    seen[:, 40:] = (.86, .88, .9)  # and a glacier that was as white in the picture keeps the shade in its hollows
    seen[20:30, 45:55] *= .8
    c = surface.colour(surface.Grid(n / 2, n), k, None, None, seen)
    assert (np.ptp(c[:, :36], axis=-1) < .09).all() and c[:, :36].min() > .6
    assert c[25, 50].mean() < .93 * c[45, 60].mean()


def test_a_road_that_parts_round_an_island_has_half_its_lanes_on_either_side():
    way = lambda *line, **more: Feature(shapely.LineString(line), {"subtype": "road", "class": "trunk", **more})
    one = {"access_restrictions": [{"access_type": "denied", "when": {"heading": "backward"}}]}
    before = way((0, 0), (80, 0))
    left, right = way((80, 0), (95, -6), (110, 0), **one), way((110, 0), (95, 6), (80, 0), **one)
    alone = way((200, 0), (260, 0), **one)
    surface.fit_roads([before, left, right, alone], [], "GB")
    whole = before.props["fits"]
    assert left.props["fits"] == right.props["fits"] <= .6 * whole + .01 and alone.props["fits"] == surface.width_of(alone) > left.props["fits"]


def test_a_lane_through_a_meadow_has_no_dust_along_it():
    """The satellite's ten metre squares that a lane runs through are bare or a town to it. A gravel bar on the lane's other side stays one."""
    n = 256
    grid = surface.Grid(n / 2, n)
    at = np.arange(n) - n / 2 + .5
    cover = np.full((n, n), 30, np.uint8)
    cover[:, np.abs(at) < 9] = 60
    cover[:40, np.abs(at) < 9] = 50
    cover[128:, at < -4] = 60  # the bar, down to the lane
    lane = Feature(shapely.LineString([(0, -128), (0, 128)]), {"subtype": "road", "class": "residential"})
    own = surface.beside_roads(cover, {"segment": [lane]}, grid)
    assert own[:120][cover[:120] != 30].all() and not own[cover == 30].any()
    assert own[140:, np.abs(at - 6) < 2].all() and not own[160:, at < -8].any()
    assert not surface.beside_roads(cover, {}, grid).any()


def test_a_sea_with_a_thousand_islands_is_burnt_as_it_was_when_it_reaches_far_beyond():
    import shapely

    from photocopy.raster import Grid
    from photocopy.surface import rasterize
    rng = np.random.default_rng(3)
    isles = [shapely.Point(*rng.uniform(-3000, 3000, 2)).buffer(rng.uniform(5, 60)) for _ in range(300)]
    sea = shapely.box(-4000, -4000, 4000, 4000).difference(shapely.union_all(isles))
    g = Grid(200, 256)
    X, Z = g.centres()
    a = rasterize([(sea, 1), (shapely.box(-10, -10, 10, 10), 2)], g)
    want = shapely.contains_xy(sea, X, Z).astype(np.uint8)
    want[(np.abs(X) < 10) & (np.abs(Z) < 10)] = 2
    assert (a != want).mean() < 1e-4


def test_two_streets_on_two_levels_leave_room_for_the_wall_between_them():
    """Larkin Street in San Francisco: two lanes eight metres apart, the one two metres over the other. Each at its whole breadth, they were levelled into one."""
    n = 256
    grid = surface.Grid(n / 2, n)
    x, z = grid.centres()
    lane = lambda at, a, b, **more: Feature(shapely.LineString([(at, a), (at, b)]), {"subtype": "road", "class": "residential", "fits": 11.0, "id": str(at), **more})
    over = lambda: {"segment": [lane(-4.5, -20, 20), lane(3.5, -100, 100), lane(60, -100, 100)]}
    two = over()
    assert surface.part(two, grid, np.where((x < 0) & (np.abs(z) < 40), 2.0, 0.0)) == 2
    upper, *lower, far = two["segment"]
    assert upper.props["fits"] < 8.6 and far.props["fits"] == 11 and upper.geom.length == 40
    assert [q.props["fits"] < 7 for q in lower] == [False, True, False]  # only where the other runs beside it
    assert sum(q.geom.length for q in lower) == pytest.approx(200, abs=.3) and lower[1].geom.length < 60
    near = {"segment": [lane(-7, -20, 20), lane(1, -100, 100)]}  # the map drew the lower one along the wall itself: it moves over
    surface.part(near, grid, np.where((x < 0) & (np.abs(z) < 40), 2.0, 0.0))
    beside = [q for q in near["segment"] if q.props["fits"] < 7][-1]
    assert beside.geom.interpolate(.5, normalized=True).x - beside.props["fits"] / 2 > .1 and beside.geom.coords[0][0] == 1
    even = over()
    assert surface.part(even, grid, x * .15) == 0 and len(even["segment"]) == 3  # a hillside that both lie on is no wall
