"""Needles or leaves, told by how dark a tree is in a photo."""

import cv2
import numpy as np

from photocopy import needles
from photocopy.camera import Camera

HELD = ["picea-glauca", "populus-tremuloides"]


def _wood(rng, dark_left=True):
    """Trees on the slope before a lens: those to the left are dark in the photo, those to the right light, whatever the world made them."""
    c = Camera(width=1200, height=800, x=0, y=30, z=0, yaw=0, pitch=-8, f=1000.0)
    n = 700
    z, x = -rng.uniform(120, 420, n), rng.uniform(-1, 1, n)
    x = x * -z * .5
    T = np.zeros((n, 12), np.float32)
    T[:, 0], T[:, 2], T[:, 3], T[:, 4] = x, z, rng.uniform(8, 14, n), rng.uniform(1.6, 2.6, n)
    T[:, 11] = rng.random(n) < .5
    T[:, 5], T[:, 6:9] = T[:, 11] * 5 + 1, .08
    v = np.full((800, 1200), 120, np.uint8)
    px, d = c.project(T[:, :3] + np.array([[0, 1, 0]]) * .55 * T[:, 3:4])
    for i in np.argsort(-d):
        cv2.ellipse(v, (int(px[i, 0]), int(px[i, 1])), (max(1, int(1000 * T[i, 4] / d[i])), int(500 * T[i, 3] / d[i])), 0, 0, 360, int((40 if (x[i] < 0) == dark_left else 130) * rng.uniform(.9, 1.1)), -1)
    v = np.clip(v + rng.normal(0, 4, v.shape), 0, 255).astype(np.uint8)
    u = dict(camera=c, free=np.full((400, 600), 1e-4, np.float32), wet=None)
    return u, T, np.repeat(v[..., None], 3, 2)


def test_the_dark_ones_have_needles(monkeypatch):
    from photocopy import unfold
    monkeypatch.setattr(unfold, "woods", lambda image, size: np.ones(size, np.float32))
    u, T, image = _wood(np.random.default_rng(1))
    out, new = needles.tell(u, T, image, HELD)
    left = T[:, 0] < -15
    right = T[:, 0] > 15
    assert (out[left, 11] == 0).mean() > .9 and (out[right, 11] == 1).mean() > .9
    assert new.sum() > 200
    assert (out[:, 5] == out[:, 11] * 5 + 1).all()  # all that belongs to a kind comes with it
    assert np.allclose(out[:, :4], T[:, :4])  # where it stands and how tall is the survey's to say


def test_a_wood_all_of_a_tone_stays_as_it_was(monkeypatch):
    from photocopy import unfold
    monkeypatch.setattr(unfold, "woods", lambda image, size: np.ones(size, np.float32))
    u, T, image = _wood(np.random.default_rng(2))
    flat = np.clip(120 + np.random.default_rng(0).normal(0, 6, image.shape), 0, 255).astype(np.uint8)
    out, new = needles.tell(u, T, flat, HELD)
    assert not new.any() and (out == T).all()


def test_only_one_kind_grows_here():
    u, T, image = _wood(np.random.default_rng(3))
    T[:, 11] = 0
    out, new = needles.tell(u, T, image, HELD)
    assert not new.any()


def test_which_have_needles():
    assert needles.of(["picea-abies", "quercus-robur", "juniperus-virginiana"]).tolist() == [True, False, True]


def test_far_needles_behind_haze_are_still_needles(monkeypatch):
    from photocopy import unfold
    monkeypatch.setattr(unfold, "woods", lambda image, size: np.ones(size, np.float32))
    u, T, image = _wood(np.random.default_rng(4))
    # what is far off is drawn high in the frame: air lifts it until the farthest needles are lighter than the nearest leaves
    px, d = u["camera"].project(T[:, :3])
    lift = np.interp(np.arange(800), [px[:, 1].min(), px[:, 1].max()], [1.0, 0.0])[:, None, None]
    near = np.clip(image * (.12 + 1.4 * lift ** 2), 0, 255).astype(np.uint8)
    out, _ = needles.tell(u, T, near, HELD)
    left, right = T[:, 0] < -15, (T[:, 0] > 15) & (d < 170)
    assert (out[left, 11] == 0).mean() > .85 and (out[right, 11] == 1).mean() > .85
