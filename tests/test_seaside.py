"""A photo over the sea finds its own spot by the outline of the land against the water."""

import math
from types import SimpleNamespace

import cv2
import numpy as np
import pytest

from photocopy import seaside
from photocopy.camera import Camera


def cape(x, z, what="ground"):
    """A headland that runs out north-east from a slope 120 m above the sea, with a crag on its left and a knoll at its end."""
    x, z = np.atleast_1d(np.asarray(x, float)), np.atleast_1d(np.asarray(z, float))
    s = math.sqrt(0.5)
    out, side = (x - z) * s, (x + z) * s
    y = 126 - 0.09 * np.maximum(out, -40) - 0.011 * np.abs(side - 12) ** 1.95 + 24 * np.exp(-((out - 330) ** 2 + (side - 25) ** 2) / 55**2) + 17 * np.exp(-((out - 140) ** 2 + (side + 45) ** 2) / 16**2)
    y = np.where((out > 430) | (y < 0), 0, y)
    return y - 120.0


WORLD = SimpleNamespace(height=cape, origin_elevation=120.0, data=dict(ocean=True))


def picture(c: Camera, headlands: bool = True) -> np.ndarray:
    land = seaside.Land(WORLD, (0, 0), 30)
    w, h = int(c.width), int(c.height)
    dip = math.sqrt(2 * (c.y + 120) / (6.371e6 * seaside.AIR))
    far, _ = c.project(np.array([[c.x + 1e5 * math.sin(a), c.y - 1e5 * dip, c.z - 1e5 * math.cos(a)] for a in (math.radians(c.yaw - 5), math.radians(c.yaw + 5))]))
    x = np.arange(w, dtype=float)
    level = np.interp(x, far[:, 0], far[:, 1], left=None) if abs(far[0, 1] - far[1, 1]) < 1e-9 else far[0, 1] + (x - far[0, 0]) * (far[1, 1] - far[0, 1]) / (far[1, 0] - far[0, 0])
    y = seaside.drawn(land, c, SimpleNamespace(height=h), x, level + 60, level) if headlands else np.full(w, h)
    row, rng = np.arange(h)[:, None], np.random.default_rng(1)
    im = np.where((row < level)[..., None], (150, 172, 205), (18, 46, 96)).astype(float) - np.maximum(row - level, 0)[..., None] * 0.02
    rock = np.array((96, 90, 78)) + cv2.GaussianBlur(rng.normal(0, 1, (h, w)), (0, 0), 3)[..., None] * 160
    im = np.where((row >= y)[..., None], rock, im)
    if headlands:
        cv2.line(im, (int(w * .45), int(h * .9)), (int(w * .7), int(h * .75)), (255, 190, 80), 9)  # headlights on the road
    return np.clip(im + rng.normal(0, 3, im.shape), 0, 255).astype(np.uint8)


def test_the_spot_comes_out_of_the_outline():
    x, z = -9.0, 14.0
    true = Camera(800, 533, x, float(cape(x, z)[0]) + 1.6, z, 47.0, -2.0, 0.6, 1000.0)
    s = seaside.shoreline(picture(true))
    assert s is not None and s.tells
    c, px, lead = seaside.find(WORLD, s, 860.0, False, (0.0, 0.0), 10, 1.6, (400, 266.5), 40.0, log=lambda _: None)
    assert seaside.sure(px, lead)
    assert math.hypot(c.x - x, c.z - z) < 6 and abs(c.y - true.y) < 1.5
    assert c.yaw == pytest.approx(47, abs=1) and c.roll == pytest.approx(0.6, abs=0.25) and c.f == pytest.approx(1000, rel=0.06)


def test_an_empty_sea_says_nothing():
    c = Camera(800, 533, 0, 1.6 + float(cape(0, 0)[0]), 0, 225.0, 0.0, 0.0, 900.0)
    s = seaside.shoreline(picture(c, headlands=False))
    assert s is not None and not s.tells
    assert seaside.find(WORLD, s, 900.0, False, (0.0, 0.0), 10, 1.6, (400, 266.5), 225.0) is None
