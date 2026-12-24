"""Holes in the map of leaf heights are closed where a wood stands, and nowhere else."""
import numpy as np

from photocopy import woods

N = 300


def _place():
    """A wood with five holes: shade, a meadow, a felled slope, the ground round a pale house, and a track."""
    rng = np.random.default_rng(1)
    top = 18 + 3 * rng.standard_normal((N, N)).astype(np.float32)
    share, cover = np.ones((N, N), np.float32), np.full((N, N), 10, np.uint8)
    sat = np.full((N, N, 3), (.025, .05, .02), np.float32) * rng.uniform(.8, 1.2, (N, N, 1)).astype(np.float32)
    spots = {}
    for name, (r, c), look, cov in (("shade", (60, 60), None, 10), ("meadow", (60, 220), (.06, .12, .04), 10), ("felled", (220, 60), (.09, .08, .05), 10), ("grass", (150, 150), None, 30), ("house", (230, 230), (.05, .066, .045), 10)):
        q = np.s_[r - 20:r + 20, c - 20:c + 20]
        top[q], share[q], cover[q] = 0, 0, cov
        if look:
            sat[q] = look
        spots[name] = q
    top[:, 118:123] = share[:, 118:123] = 0
    walls = np.zeros((N, N), bool)
    walls[222:238, 222:238] = True
    return top, share, cover, sat, walls, spots


def test_a_wood_is_closed_where_the_map_of_leaves_has_a_hole():
    top, share, cover, sat, walls, at = _place()
    t, s, part = woods.mend(top, share, cover, sat, 1.0, walls=walls)
    tall = lambda k: float((t[at[k]] > 6).mean())
    assert tall("shade") > .95 and 10 < np.median(t[at["shade"]]) < 20 and .02 < part < .06
    assert np.ptp(t[at["shade"]]) > 3  # no lawn of leaves
    assert tall("meadow") < .1 and tall("felled") < .1 and tall("grass") == 0
    assert t[200:215, 118:123].max() == 0  # a track stays open
    assert .4 < tall("house") < .85 and t[walls].max() == 0  # up to a few steps from the walls


def test_open_ground_on_the_map_stays_open():
    top, share, cover, sat, walls, at = _place()
    bare = np.zeros((N, N), bool)
    bare[at["shade"]] = True
    t, _, _ = woods.mend(top, share, cover, sat, 1.0, bare)
    assert t[at["shade"]].max() == 0


def test_no_wood_no_change():
    top, share, cover, sat, *_ = _place()
    assert woods.mend(top, share, np.full_like(cover, 30), sat, 1.0)[2] == 0
