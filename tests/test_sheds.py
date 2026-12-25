import numpy as np
from photocopy.build import _sheds


def test_a_lid_over_the_pavement_hides_nothing_but_crowns_and_houses_do():
    z, x = np.mgrid[0:80, 0:80].astype(float)
    rise, known = np.zeros((80, 80)), np.zeros((80, 80), bool)
    known[:, 50:] = True
    rise[known] = 30
    rise[20:60, 38:50] = 7.1 + np.random.default_rng(1).normal(0, .3, (40, 12))  # the shed, right against the front
    crown = 9 - .35 * ((x - 15) ** 2 + (z - 40) ** 2)
    rise = np.maximum(rise, crown.clip(0))
    rise[5:8, 5:8] = 4  # a van
    off = _sheds(rise, known, 1.0)
    assert off[22:58, 39:50].all()
    assert not off[known].any() and not off[30:50, 5:26].any() and not off[5:8, 5:8].any()
    assert not _sheds(np.zeros((40, 40)), np.zeros((40, 40), bool), 1.0).any()
