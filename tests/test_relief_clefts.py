"""Gullies in a mountain wall."""
import numpy as np

from photocopy import relief


def test_a_gully_in_a_wall_is_cut_deeper_and_nothing_else_is():
    n, cell = 400, 2.0
    x, z = np.meshgrid(np.arange(n) * cell, np.arange(n) * cell)
    wall = z * 1.4
    gully = wall - 7 * np.exp(-((x - 400) / 4) ** 2)
    d = relief.clefts(gully.astype(np.float32), cell, 2.0)
    assert d[100:300, 198:203].max(1).min() > 2 and d.max() <= 11
    assert d[100:300, :170].max() < .1 and d[100:300, 230:].max() < .1
    ledges = wall + 3 * np.sin(z / 12)  # steps down the slope are no gullies
    assert relief.clefts(ledges.astype(np.float32), cell, 2.0)[60:340, 60:340].max() < .5
    field = z * .2 - 5 * np.exp(-((x - 400) / 4) ** 2)
    assert relief.clefts(field.astype(np.float32), cell, 2.0).max() == 0
