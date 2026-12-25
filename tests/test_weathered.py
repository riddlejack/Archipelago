"""What decides how bare rock looks anywhere: whether it is seen to be bare, how water stains it, and what each kind is like inside."""

from __future__ import annotations

import numpy as np

from photocopy import knolls, stones, surface, weathered

CELL = 4.0


def _wall(n=240):
    """A plain that ends at a wall 150 m high with a shallow gully in it, and the plain below."""
    z, x = np.mgrid[0:n, 0:n] * CELL
    top = 150 - .02 * z - 12 * np.exp(-((x - 480) / 25) ** 2)
    return np.where(z < 440, top, np.where(z < 520, top * (1 - (z - 440) / 80), 0)).astype(np.float32)


def test_what_the_satellite_sees_bare_is_no_grass():
    said = lambda *c: bool(surface.stony(np.full((16, 16, 3), c, np.float32), CELL)[8, 8])
    assert said(.24, .23, .20) and said(.30, .28, .25) and said(.15, .15, .14)  # granite, pale limestone, gneiss
    assert not said(.05, .08, .03) and not said(.20, .16, .09) and not said(.27, .20, .12)  # a meadow, the same gone to straw, sand


def test_wide_points_leave_no_stripes_down_a_wall():
    h, n = _wall(), 240
    much, _, _ = weathered.lean(h, CELL)
    # each point of the picture, ten metres wide on the plain, is drawn out down the whole wall
    c = np.repeat(np.repeat(np.random.default_rng(1).uniform(.1, .4, (n // 3, n // 3)), 3, 0), 3, 1)[..., None] * np.ones(3)
    c = np.where((np.abs(np.mgrid[0:n, 0:n][0] * CELL - 480) < 44)[..., None], c[111][None], c).astype(np.float32)
    out = weathered.level(c, h, CELL, 10, (much > .5).astype(np.float32))
    across = lambda a: float(np.abs(np.diff(a[120, 20:220, 1])).mean())
    assert across(out) < .35 * across(c)
    assert np.allclose(out[30], c[30])  # and the plain is as it was seen

    sky = weathered.evenly(c[..., 1], h, CELL, 10 / CELL)  # and so with whatever else is told of it from above
    assert sky.shape == h.shape and np.abs(np.diff(sky[120, 20:220])).mean() < .5 * across(c)
    assert np.allclose(sky[30], c[30, :, 1])


def test_water_hangs_its_curtains_where_it_runs():
    h = _wall()
    steep = weathered.lean(h, CELL)[0] > .8
    curtain, thread = weathered.runs(h, CELL, steep)
    row = curtain[120]
    assert row[118:123].mean() > .9  # below the gully in the brink, and nowhere else on the wall so plainly
    how = weathered.look(.3, (.3, .29, .27))
    got = weathered.stain((curtain, thread), steep.astype(np.float32), CELL, how)
    assert np.allclose(got[~steep], 1)
    assert (got[steep][:, 1] < .8).mean() < .5  # most of a wall is the stone as it broke


def test_dark_stone_and_dry_places_are_stained_less():
    pale, dark = weathered.look(.3, (.4, .39, .36)), weathered.look(.3, (.05, .05, .05))
    assert pale["dark"] > 2 * dark["dark"]
    assert weathered.look(.05, (.4, .3, .2))["share"] < weathered.look(.5, (.4, .3, .2))["share"]


def test_no_wet_heath_where_it_was_seen_brown():
    h, soft = np.zeros((64, 64), np.float32), np.ones((64, 64), bool)
    soft[:, :4] = False
    brown = np.full((64, 64, 3), (.20, .16, .10), np.float32)
    assert np.abs(knolls.heath(brown, soft, h, CELL, 3) - brown).max() < .02


def test_every_kind_of_rock_has_an_inside():
    assert set(stones.NATURES) == set(stones.KINDS)
    for kind in stones.KINDS:
        n = stones.nature(kind, seed=5)
        assert abs(np.linalg.norm(n["pole"]) - 1) < 1e-3 and n["pole"][1] > .5 and n["bed"] > 0
    assert stones.nature("slate", lie=(.8, .6, 0))["pole"] == [.8, .6, 0]  # as somebody has seen it
    assert stones.nature("limestone", wet=.05)["gapes"] < stones.nature("limestone", wet=.4)["gapes"]
