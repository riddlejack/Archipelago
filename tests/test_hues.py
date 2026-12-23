"""What colours walls have (photocopy/hues.py)."""
import json

import numpy as np

from photocopy import hues


def test_words_for_colours_are_not_a_screens():
    red = hues._tame("#FF0000")
    assert red[0] > red[1] and red[0] < .75  # brick, or old paint
    assert .85 < hues._tame("#ffffff").min() < .95
    assert hues._tame("purple") is None


def test_paint_is_never_as_strong_as_a_screens():
    for h in ("#33FF33", "#DB00DB", "#123456"):
        v = hues._tame(h)
        assert np.abs(v - v.mean()).max() <= .201


def test_a_pot_keeps_what_is_rare_but_common_first():
    C = np.array([[.9, .9, .85]] * 50 + [[.6, .3, .25]] * 5)
    pot = hues._pot(C, np.ones(55))
    assert len(pot) == 2 and pot[0][1] > .9 and pot[1][0] == "#994c40"


def test_what_is_baked():
    got = json.loads(hues.FILE.read_text())
    assert {"JP", "DE", "US", "MA"} <= set(got)
    for n, pot in got.values():
        assert n >= hues.LEAST and len(pot) <= hues.POT and abs(sum(q[1] for q in pot) - 1) < .06
    # Morocco's commonest wall is pink
    c = got["MA"][1][0][0]
    assert int(c[1:3], 16) > int(c[3:5], 16) + 25
