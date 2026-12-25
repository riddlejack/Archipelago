"""The ground between towers where the survey saw roofs and walls and streets together (downtown.py)."""

import numpy as np
import shapely
from types import SimpleNamespace as S

from photocopy import build, downtown, nd as ndimage, surface
from photocopy.raster import Grid


def city(slope):
    """Towers of forty to two hundred metres on ground that climbs by `slope` to the east, a park amid them, and a survey that saw half of each, spread over thirty metres."""
    g, rng = Grid(1024., 256), np.random.default_rng(3)
    x, z = np.broadcast_arrays(*g.centres())
    truth = 4 + slope * (x + 1024)
    homes = [S(geom=shapely.box(a, b, a + 32, b + 32), props={"height": float(rng.uniform(40, 200))}) for a in range(-600, 600, 56) for b in range(-600, 600, 56) if not (abs(a) < 90 and abs(b) < 90)]
    tall = surface.rasterize([(q.geom, round(q.props["height"])) for q in homes], g).astype(np.float32)
    seen = ndimage.gaussian_filter(truth + .5 * tall, 18 / g.cell).astype(np.float32)
    w = S(grids=[g, g], ground=[seen.copy(), seen.copy()], origin_elevation=0.0, note=lambda *a: None,
          data={"tops": {1: seen}, "near": {"building": []}, "mid": {"building": homes}, "sheet": {"grid": g, "ground": seen.copy()}})
    return w, truth - build.geo.drop(x * x + z * z), (abs(x) < 520) & (abs(z) < 520), seen


def test_streets_between_towers_are_no_hills():
    w, truth, inner, seen = city(0.0)
    build._houses_off(w)
    off = (w.ground[1] - truth)[inner]
    assert np.percentile((seen - truth)[inner], 50) > 10 and np.percentile(abs(off), 90) < 4
    assert np.percentile(np.hypot(*np.gradient(w.ground[1], 8.0))[inner], 90) < .05  # as level as streets are


def test_a_downtown_on_a_hill_keeps_the_hill():
    w, truth, inner, _ = city(.08)
    build._houses_off(w)
    assert np.percentile(abs(w.ground[1] - truth)[inner], 90) < 7
    assert abs(np.median(np.gradient(w.ground[1], 8.0, axis=1)[inner]) - .08) < .02


def test_without_anything_dry_nothing_is_said():
    low = np.zeros((64, 64), np.float32)
    assert (downtown.under(low, low, low, 8.0) == low).all()


def test_paving_past_the_near_square_runs_smooth_and_keeps_its_hills_and_banks():
    n = 128
    x = (np.arange(n) - n / 2)[None].repeat(n, 0)
    hill = (.6 * x).astype(np.float32)  # (metres to a square of eight: a steep street of San Francisco)
    rough = hill + np.random.default_rng(1).normal(0, .3, (n, n)).astype(np.float32)
    rough[:, 90:] += 9  # a terrace
    cover, wet = np.full((n, n), 50, np.uint8), np.zeros((n, n), bool)
    cover[:30], wet[:, :10] = 30, True
    w = S(grids=[None, None], ground=[None, rough.copy()], data={"covers": [None, cover], "wet": {1: wet}})
    downtown.calm(w)
    new, bend = w.ground[1], lambda a: np.abs(a[:, :-2] - 2 * a[:, 1:-1] + a[:, 2:])[40:-10, 20:80]
    assert np.median(bend(new)) < np.median(bend(rough)) / 5
    assert np.percentile(np.abs(new - hill)[40:-10, 20:80], 99) < .3
    assert (new[:29] == rough[:29]).all() and (new[:, :12] == rough[:, :12]).all()  # meadows and quays stay
    assert abs((new[40:-10, 92] - new[40:-10, 87]).mean() - 12) < .3  # so does the terrace
