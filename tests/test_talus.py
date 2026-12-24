"""What falls from a cliff lies at its foot, and not on its top or out on the plain."""

import numpy as np

from photocopy import bigwall, surface, talus
from photocopy.raster import Grid


def test_it_lies_at_the_foot():
    cell = 4.0
    x = (np.arange(256) + .5) * cell
    # a plateau, a wall of two hundred metres, a slope of forty degrees and a plain
    h = np.interp(x, [0, 400, 440, 600, 1024], [400, 400, 200, 70, 60])[None].repeat(200, 0)
    thick = talus.heap(h, cell, np.ones_like(h))[100]
    at = lambda m: thick[int(m / cell)]
    assert at(200) < .01 and at(950) < .05
    assert at(500) > .5
    assert talus.heap(h, cell, np.zeros_like(h)).max() == 0  # a slope of soil sheds nothing


def test_points_too_faint_to_have_a_shade():
    rng = np.random.default_rng(1)
    rgb = np.full((120, 120, 3), .2, np.float32) + rng.normal(0, .004, (120, 120, 1)).astype(np.float32)
    ok = np.ones((120, 120), bool)
    rgb[40:80, 40:80][rng.random((40, 40)) < .5] = .02  # a weave
    rgb[90:118, 5:35] = .02  # and a streak that is dark indeed
    out = bigwall._faint(rgb, ok)
    assert out[45:75, 45:75].std() < .02 and .08 < out[45:75, 45:75].mean() < .2
    assert out[100:108, 15:25].max() < .03
    assert np.allclose(out[5:30, 5:30], rgb[5:30, 5:30])


def test_it_lies_in_fans_under_the_gullies():
    cell = 4.0
    x, z = np.meshgrid(np.arange(200) * cell, np.arange(160) * cell)
    gully = np.cos(x / 80 * 2 * np.pi)  # -1 in the bed of each
    wall = np.clip(320 - z, 0, None) * 1.6
    h = wall * (1 + .10 * gully) + np.clip(640 - z, 0, None) * .5
    thick = talus.heap(h, cell, np.ones_like(h))
    row = thick[int(360 / cell)]
    inner = slice(40, 160)
    assert row[inner][gully[0][inner] < -.8].mean() > 1.8 * row[inner][gully[0][inner] > .8].mean()


def test_the_square_at_a_walls_foot_is_the_slope_that_lies_against_it():
    from types import SimpleNamespace
    ring, fine = Grid(256, 64), Grid(128, 128, 0, 0)
    x, _ = fine.centres()
    h = np.where(x < -3, 80.0, np.where(x < 5, 40.0, 0)) + (10 - x) * .3
    w = SimpleNamespace(data=dict(sheet=dict(grid=fine, ground=h.astype(np.float32)), column={"any": 1}))
    k = np.full((64, 64), surface.ROCK, np.uint8)
    flat = talus._at_walls(w, ring, k)
    at = lambda v: int((v + 256) / 8)
    assert flat[32, at(20)] and flat[32, at(-20)] and not flat[32, at(0)] and not flat[32, at(100)] and not flat[32, at(200)]
    w.data["column"] = None
    assert talus._at_walls(w, ring, k) is None
