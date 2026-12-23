"""Photographed walls keep the colours of their rock, and lose those of the cameras."""

import numpy as np
from scipy import ndimage

from photocopy import panels


def test_a_wall_of_photos_is_one_rock():
    rng = np.random.default_rng(2)
    noise = lambda s: ndimage.gaussian_filter(rng.normal(size=(300, 400)), s) * s * 3.5
    rust, pink, light = .4 * noise(12), .12 * noise(8), .2 * noise(3)
    tone = np.log(.25) + light[..., None] + np.stack([.45 * rust, 0 * rust, -.9 * rust], -1) + np.stack([.9 * pink, 0 * pink, .45 * pink], -1)
    rgb = np.exp(tone).clip(.004, .95).astype(np.float32)
    rock = np.ones(rgb.shape[:2], bool)
    rock[:40] = False  # bushes along the brink
    out = np.exp(panels.one_rock([np.log(rgb)], [rock], [.05])[0])
    hue = lambda a: np.stack([np.log(a[..., 0] / a[..., 1]), np.log(a[..., 2] / a[..., 1])], -1)[40:]
    across, along = np.array([.9, .45]) / 1.006, np.array([.45, -.9]) / 1.006
    assert (hue(out) @ across).std() < .5 * (hue(rgb) @ across).std()
    assert (hue(out) @ along).std() > .9 * (hue(rgb) @ along).std()
    assert np.allclose(out[:40], rgb[:40], atol=2e-3)
    light = np.array([.2126, .7152, .0722])
    assert np.allclose(out @ light, rgb @ light, atol=2e-3)
