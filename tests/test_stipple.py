"""Bushes on far open ground, each found by its own dark spot in an old photo."""

from types import SimpleNamespace

import cv2
import numpy as np

from photocopy import stipple
from photocopy.camera import Camera
from photocopy.raster import Grid


def _bar():
    """Pale flat ground seen from a bluff 60 metres up, with bushes at known places on it and a river across the near part."""
    c = Camera(width=1600, height=1000, y=60.0, pitch=-6, f=2200)
    Y, X = np.mgrid[0:1000, 0:1600]
    R = c.rays(np.column_stack([X.ravel() + .5, Y.ravel() + .5]))
    axis = -c.rotation()[:, 2]
    along = np.where(R[:, 1] < -1e-3, 60 / np.maximum(-R[:, 1], 1e-3) * (R @ axis), np.inf).reshape(1000, 1600)
    rng = np.random.default_rng(2)
    image = np.where(np.isfinite(along), 150 + cv2.GaussianBlur(rng.normal(0, 40, along.shape), (0, 0), 14, sigmaY=1.5), 200)  # (ground seen low is all level streaks)
    at = np.array([[-60., 420.], [-20, 450], [10, 400], [40, 520], [70, 470], [-90, 560], [0, 600], [25, 455]])
    for x, z in at:
        (foot, top), d = c.project(np.array([[x, 0, -z], [x, 1.8, -z]]))
        cv2.ellipse(image, (int(foot[0]), int((foot[1] + top[1]) / 2)), (max(2, int(2200 / d[0])), max(2, int((foot[1] - top[1]) / 2))), 0, 0, 360, 45, -1)
    wet = along < 330
    image = np.where(wet, 90 + rng.normal(0, 25, along.shape), image)
    image = np.repeat(np.clip(image, 0, 255).astype(np.uint8)[..., None], 3, 2)
    land = np.where(np.isfinite(along), 1 / along, 0).astype(np.float32)
    return dict(camera=c, land=land, free=land, wet=wet), image, at


def _trees(n=400):
    rng = np.random.default_rng(4)
    return np.column_stack([rng.uniform(-200, 200, n), np.zeros(n), rng.uniform(-700, -300, n), rng.uniform(2, 20, n), rng.uniform(1, 4, n), np.zeros((n, 6)), np.arange(n) % 2]).astype(np.float32)


def _world(**more):
    return SimpleNamespace(data=dict(library=["picea-glauca", "populus-angustifolia"], **more), grids=[Grid(512, 512), Grid(2048, 512)], height=lambda x, z, what="top": np.zeros(np.shape(x)))


def test_each_bush_stands_where_the_photo_has_it():
    u, image, at = _bar()
    new = stipple.grown(u, _world(), _trees(), image)
    apart = np.linalg.norm(new[None, :, [0, 2]] - (at * [1, -1])[:, None], axis=-1)
    assert (apart.min(1) < 12).sum() >= 6  # (seen this low, a pixel is three metres of ground; two that stand close pass for a wood)
    assert np.percentile(apart.min(0), 80) < 12 and len(new) < 12 * len(at) and -new[:, 2].max() > 325  # little where there is nothing, and nothing in the river
    assert .2 < new[:, 3].min() and new[:, 3].max() < 3.6 and (new[:, 11] == 1).all()  # and no spruce for a willow


def test_no_bush_stands_in_the_river():
    u, image, _ = _bar()
    near, wide = (g.centres() for g in _world().grids)
    wet = [z < -480 for _, z in (near, wide)]  # beyond the bar the river comes round again
    before, after = (stipple.grown(u, _world(**more), _trees(), image) for more in ({}, dict(water_wet=wet)))
    assert (before[:, 2] < -484).any() and len(after) and after[:, 2].min() > -484
    assert len(after) == (before[:, 2] > after[:, 2].min() - .01).sum()  # and the rest stay


def test_scrub_stands_in_the_drift_the_photo_has():
    u, image, _ = _bar()
    c = u["camera"]
    drift = np.array([[x, 0, z] for x, z in ((-60, -430), (60, -430), (60, -400), (-60, -400))], float)
    cv2.fillPoly(image, [c.project(drift)[0].astype(np.int32)], (60, 60, 60))
    low = stipple.scrub(u, SimpleNamespace(height=lambda x, z, what="top": np.zeros(np.shape(x))), image)
    inside = (np.abs(low[:, 0]) < 55) & (low[:, 1] < -404) & (low[:, 1] > -426)
    assert inside.sum() > .5 * 110 * 22 / stipple.STEP ** 2  # they touch
    assert (np.abs(low[:, 0]) > 100).mean() < .1


def test_young_trees_are_slender():
    from photocopy.unfold import slim
    assert slim(np.array(1.)) == 1 and slim(np.array(.5)) < .4
