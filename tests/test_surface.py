"""What the ground is made of, told from land cover, the picture from the air and the laser."""

import numpy as np

from photocopy import surface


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


def test_no_dry_land_is_teal():
    c, k = np.full((64, 64, 3), (.14, .11, .07), np.float32), np.full((64, 64), surface.SOIL, np.uint8)
    c[20:30, 20:30] = (.01, .12, .14)
    c[40:50, 40:50] = (.05, .09, .02)  # grass may be green
    got = surface.earthly(c, k)
    assert got[25, 25, 0] > got[25, 25, 2] and np.allclose(got[45, 45], c[45, 45]) and np.allclose(got[0, 0], c[0, 0])
