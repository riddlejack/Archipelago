"""Needles that a survey from orbit cut short."""
import numpy as np
import pytest
from types import SimpleNamespace

import shapely

from photocopy import summits
from photocopy.raster import Grid

G = Grid(2000, 500)
X, Z = G.centres()
ROUND = 2300 + 240 * np.exp(-((X / 260) ** 2 + (Z / 260) ** 2)).astype(np.float32)  # a shoulder 2,540 m high where a horn of 2,690 stands
COARSE = np.full(X.shape, 30.0, np.float32)
peak = lambda x, z, high, name="Horn": SimpleNamespace(geom=shapely.Point(x, z), props={"elevation": high}, name=name)


def test_a_horn_is_as_high_as_the_map_says_and_no_higher():
    q, = summits.missing([peak(40, 20, 2690)], [(G, ROUND, COARSE)])
    new = summits.put_back(ROUND, COARSE, G, [q])
    assert abs(new.max() - 2690) < 6 and ROUND.max() < 2541  # what was given is left alone
    far = np.hypot(X - q.x, Z - q.z) > 1.3 * q.reach
    assert (new[far] == ROUND[far]).all() and (new >= ROUND - 1e-3).all()
    ring = np.abs(np.hypot(X - q.x, Z - q.z) - 90) < 5
    assert 40 < 2690 - new[ring].mean() < 160  # steep


@pytest.mark.parametrize("feats,native", [
    ([peak(0, 0, 2545)], 30.0),  # the survey's usual error
    ([peak(0, 0, 8900)], 30.0),  # feet, or a slip of the pen
    ([peak(0, 0, 2690)], 1.0),  # surveyed from the air
    ([peak(700, 0, 2420)], 30.0),  # a name on the slope
    ([peak(0, 0, None)], 30.0),
    ([peak(9000, 0, 2690)], 30.0),
])
def test_everything_else_stays_as_surveyed(feats, native):
    assert summits.missing(feats, [(G, ROUND, np.full(X.shape, native, np.float32))]) == []


def test_a_tower_of_rock_that_the_survey_lost_whole_is_put_back_and_a_hill_by_that_name_is_not():
    crest = (2300 + 240 * np.exp(-((X / 260) ** 2)) * (np.abs(Z) < 1200) - .3 * np.abs(X)).astype(np.float32)
    q, = summits.missing([peak(0, 0, 3100, "Torre Central")], [(G, crest, COARSE)])
    new = summits.put_back(crest, COARSE, G, [q])
    assert abs(new.max() - 3100) < 12
    assert summits.missing([peak(0, 0, 3100, "Monte Alto")], [(G, crest, COARSE)]) == []
    hill = (60 + 200 * np.exp(-((X / 300) ** 2 + (Z / 300) ** 2))).astype(np.float32)
    assert summits.missing([peak(0, 0, 853, "Tower Hill")], [(G, hill, COARSE)]) == []  # 260 m, told in feet


def test_ground_flown_over_is_not_touched():
    q, = summits.missing([peak(0, 0, 2690)], [(G, ROUND, COARSE)])
    fine = np.where(X < 0, 1.0, 30.0).astype(np.float32)
    new = summits.put_back(ROUND, fine, G, [q])
    assert (new[X < 0] == ROUND[X < 0]).all() and new[X > 0].max() > 2600


def test_a_steep_mountainside_gets_its_gullies_back_and_keeps_its_height():
    h = (1500 + 1.2 * X).astype(np.float32)  # falls to the west
    d = (summits.fluted(h, COARSE, G) - h)[60:-60, 60:-60]
    assert 3 < d.std() < 20 and abs(d.mean()) < 1.5
    across, down = np.abs(np.diff(d, axis=0)).mean(), np.abs(np.diff(d, axis=1)).mean()
    assert across > 2.2 * down  # long down the slope, thin across it, with shelves here and there


def test_a_dry_dome_is_grooved_from_crest_to_foot_and_no_cone_stands_on_the_plain():
    h = np.clip(1.4 * X, 0, 300).astype(np.float32)  # a plain, a side, a top
    wet, dry = (summits.fluted(h, COARSE, G, q) - h for q in (False, True))
    side = (X > 60) & (X < 150)
    assert np.abs(dry[X < -30]).max() < 1 and np.abs(wet[(X > -30) & (X < 5)]).max() < 3
    assert dry.max() < .01 and dry[side].min() < -6 and (dry[side] > -1).mean() > .3  # cut in, and nothing stuck on between
    assert np.abs(np.diff(dry, axis=0))[:, 258:270].mean() > np.abs(np.diff(dry, axis=1))[:, 258:270].mean()  # (long down the slope)


def test_gullies_are_the_same_in_every_ring():
    fine = Grid(500, 500)
    a = summits.fluted((1500 + 1.2 * fine.centres()[0]).astype(np.float32), np.full(fine.centres()[0].shape, 30.0, np.float32), fine)
    b = summits.fluted((1500 + 1.2 * X).astype(np.float32), COARSE, G)
    x, z = fine.centres()
    keep = np.hypot(x, z) < 380
    off = (a - G.sample(b, x, z))[keep]
    assert off.std() < 2


@pytest.mark.parametrize("lean,native", [(.3, 30.0), (1.2, 10.0)])
def test_gentle_or_well_surveyed_ground_gets_none(lean, native):
    h = (1500 + lean * X).astype(np.float32)
    assert (summits.fluted(h, np.full(h.shape, native, np.float32), G) == h).all()


def test_a_far_table_mountain_is_flat_up_to_its_edge_and_a_horn_keeps_its_point():
    g = Grid(2048, 512)
    x, z = g.centres()
    r = np.hypot(x, z)
    table = (400 / (1 + np.exp((r - 700) / 45))).astype(np.float32)  # as a survey from orbit has it: round at the brink and at the foot
    horn = np.maximum(900 - 1.3 * r, 0).astype(np.float32)
    far = np.full_like(table, 30.0)
    new = summits.brinks(table, far, g)
    lean = lambda h: np.degrees(np.arctan(np.hypot(*np.gradient(h, g.cell)))).max()
    assert lean(new) > lean(table) + 6 and abs(new - table).max() < 60
    assert new[r < 500] == pytest.approx(table[r < 500], abs=3) and new[r > 950] == pytest.approx(table[r > 950], abs=3)
    top = r < 200
    assert summits.brinks(horn, far, g)[top] == pytest.approx(horn[top], abs=4)
    assert summits.brinks(table, np.ones_like(table), g) is table or np.array_equal(summits.brinks(table, np.ones_like(table), g), table)


def test_a_wall_askew_to_the_surveys_rows_has_no_row_of_knobs():
    from photocopy import cliffs
    g = Grid(1024, 256)
    x, z = g.centres()
    out, along = (x + .5 * z) / 1.118, (z - .5 * x) / 1.118
    wall = np.clip(out * 1.4, -100, 100)
    knobs = (wall + 10 * np.sin(along * 2 * np.pi / 60) * np.exp(-(out / 50) ** 2)).astype(np.float32)
    face = (np.abs(out) < 40) & (np.abs(x) < 800) & (np.abs(z) < 800)
    even = cliffs.plumb(knobs, g.cell, 24, 12.0)
    assert (even - wall)[face].std() < .45 * (knobs - wall)[face].std()


def test_a_tower_of_rock_has_plane_sides_and_is_pale():
    from types import SimpleNamespace
    from photocopy import cliffs, surface
    from photocopy.raster import Grid
    q = summits.Horn(0, 0, 3100, 500, 300, 7, "Torre Central", 3.6, True)
    falls = summits._block(X, Z, q)
    lean = np.hypot(*np.gradient(falls, G.cell))
    assert (lean > 4).sum() * G.cell**2 > 60 * 60 and falls[np.hypot(X, Z) < 25].max() < 90  # walls, and a roof
    g = Grid(512, 256)
    x, z = g.centres()
    ground = (600 - summits._block(x, z, q)).astype(np.float32)
    colour = np.full((256, 256, 3), .08, np.float32)
    kinds = np.full((256, 256), surface.GRASS, np.uint8)
    w = SimpleNamespace(grids=[g], ground=[ground], origin_elevation=2500., data={"towers_of_rock": [(0., 0., 300., 3100.)], "colours": [colour], "classes": [kinds]})
    cliffs._towers(w)
    assert colour[128, 128].min() > .19 and kinds[128, 128] == surface.ROCK
    assert np.allclose(colour[3, 3], .08) and kinds[3, 3] == surface.GRASS


def test_a_pillar_everybody_knows_stands_where_the_map_has_it():
    g = Grid(256, 512)
    x, z = g.centres()
    slope = (400 + .3 * x).astype(np.float32)
    coarse = np.full(x.shape, 30.0, np.float32)
    q, = summits.missing([peak(40, -20, 137, "The Old Man of Storr")], [(Grid(256, 512), slope, coarse)])
    new = summits.put_back(slope, coarse, g, [q])
    assert 44 < (new - slope).max() < 52 and np.hypot(*(np.argwhere(new - slope > 40).mean(0) - [512 / 2 - 20, 512 / 2 + 40])) < 6
    assert ((new - slope) > 5).sum() < 40 * 40 and np.allclose(new[:60], slope[:60])
    assert summits.missing([peak(40, -20, 137, "Old Man of Storr")], [(g, slope, coarse / 30)]) == []  # a laser saw it
