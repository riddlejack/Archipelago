"""Gullies in a mountain wall."""
from types import SimpleNamespace

import numpy as np
from scipy import ndimage

from photocopy import relief
from photocopy.raster import Grid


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


def test_far_mountains_lean_as_the_finer_survey_has_them_and_as_the_sheet_was_changed_since():
    g, asked = Grid(1024, 256), []
    x, z = g.centres()
    a = dict(grid=g, ground=(.5 * x).astype(np.float32), native=np.full((g.n, g.n), 1.0))
    w = SimpleNamespace(data=dict(ahead=a))

    def ask(q):
        asked.append(q)
        return SimpleNamespace(height=.5 * q.centres()[0] + 3 * np.sin(q.centres()[1] / 2.5))  # furrows the sheet has no points for

    relief.crisp(w, ask)
    assert asked[0].n == 512 and asked[0].cell == 4
    a["ground"] = a["ground"] + np.where(x > 0, .5 * x, 0)  # and a slope made steeper afterwards
    leans = relief._leans(a)
    to_x, to_z = (1 - 2 * leans[k * 512:(k + 1) * 512].astype(float) / 255 for k in range(2))
    assert leans.shape == (1024, 512) and to_z.std() > .15
    level = np.abs(to_z) < .02
    assert abs(np.median(to_x[:, 20:230][level[:, 20:230]]) - .447) < .02 and abs(np.median(to_x[:, 280:490][level[:, 280:490]]) - .707) < .02


def test_a_survey_no_finer_than_the_sheet_is_not_asked_twice():
    g = Grid(1024, 256)
    w = SimpleNamespace(data=dict(ahead=dict(grid=g, ground=np.zeros((256, 256), np.float32), native=np.full((256, 256), 30.0))))
    relief.crisp(w, lambda q: 1 / 0)
    assert "crisp" not in w.data["ahead"]


def test_a_cleft_runs_on_down_and_is_no_pit():
    n, cell = 300, 2.0
    x, z = np.meshgrid(np.arange(n) * cell, np.arange(n) * cell)
    wall = (z * 1.4).astype(np.float32)
    long = np.where((np.abs(x - 200) < 6) & (np.abs(z - 300) < 100), 10, 0).astype(np.float32)
    pit = np.where(np.hypot(x - 400, z - 300) < 14, 10, 0).astype(np.float32)
    d = relief.drained(wall, long + pit, cell)
    assert d[:, 170:].max() < 1 and np.median(d[150:195, 100]) > 9
    left = wall - d
    inner = ndimage.minimum_filter(left, 3)[5:-5, 5:-5]
    assert (left[5:-5, 5:-5] > inner).all()  # from every spot there is a way down


def test_a_cleft_high_in_a_wall_has_worn_the_wall_below_it_too():
    n, cell = 300, 2.0
    x, z = np.meshgrid(np.arange(n) * cell, np.arange(n) * cell)
    wall = np.maximum(z - 100, 0).astype(np.float32) * 1.4  # its foot lies at z = 100, and below it is level ground
    high = np.where((np.abs(x - 300) < 6) & (np.abs(z - 380) < 40), 10, 0).astype(np.float32)
    d = relief.drained(wall, relief.run_on(wall, high, cell), cell)
    down = d[:, 148:153].max(1)
    assert down[172:205].min() > 7 and down[130:165].min() > 1.5  # shallower and shallower
    assert down[:45].max() == 0 and d[:, :140].max() == 0 and d[:, 160:].max() == 0
    assert relief.run_on(wall, np.zeros_like(wall), cell).max() == 0
