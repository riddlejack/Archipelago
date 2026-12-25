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
