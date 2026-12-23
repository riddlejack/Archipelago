"""The snow on a mountain, read off a photo of it."""

from types import SimpleNamespace

import numpy as np
from scipy import ndimage

from photocopy import snowline
from photocopy.build import Grid
from photocopy.camera import Camera
from photocopy.surface import ALBEDO, FOREST, ROCK, SNOW, patchy


def _range():
    """A ridge six kilometres off, white from 500 metres up by the satellite; and the photo of it, with snow from 850."""
    n, cell = 512, 32.0
    grids = [Grid(256, 64), Grid(1024, 64), Grid(n * cell / 2, n)]
    Z, X = np.mgrid[0:n, 0:n]
    X, Z = (X + .5) * cell - n * cell / 2, (Z + .5) * cell - n * cell / 2
    y = np.maximum(1200 - np.abs(Z + 6000) * .55, 0) + ndimage.gaussian_filter(np.random.default_rng(3).normal(0, 1, (n, n)), 3) * 60
    y = np.where(np.hypot(X, Z) < 2500, 0, y).astype(np.float32)
    k = np.where(y > 500, SNOW, FOREST).astype(np.uint8)
    c = np.where((k == SNOW)[..., None], .6, ALBEDO[FOREST]).astype(np.float32)
    k[(y > 420) & (y <= 500)], c[(y > 420) & (y <= 500)] = ROCK, (.13, .13, .12)
    flat = lambda g: np.zeros((g.n, g.n), np.float32)
    w = SimpleNamespace(grids=grids, ground=[flat(grids[0]), flat(grids[1]), y], data=dict(
        classes=[np.zeros((64, 64), np.uint8)] * 2 + [k], colours=[np.full((64, 64, 3), .1, np.float32)] * 2 + [c], sats=[None, None, c]))
    w.height = lambda x, z, what="top": np.where(np.hypot(x, z) > 2500, ndimage.map_coordinates(y, [(z + n * cell / 2) / cell - .5, (x + n * cell / 2) / cell - .5], order=1, mode="nearest"), 0.)
    cam = Camera(900, 600, y=20.0, pitch=4, f=900)
    R = cam.rays(np.column_stack([a.ravel() + .5 for a in np.mgrid[0:600, 0:900][::-1]]))
    # march each ray to the hill
    hit, at = np.zeros(len(R), bool), np.zeros((len(R), 2))
    for t in np.arange(2600, 7000, 40.):
        P = cam.position + R * t
        new = ~hit & (P[:, 1] < w.height(P[:, 0], P[:, 2]))
        at[new], hit[new] = P[new][:, [0, 2]], True
    high = w.height(at[:, 0], at[:, 1])
    v = np.where(~hit, 150, np.where(high > 850, 225, 60))
    return w, cam, np.repeat(v.reshape(600, 900, 1), 3, 2).astype(np.uint8), X, Z, y


def test_snow_lies_where_the_photo_has_it():
    w, cam, image, X, Z, y = _range()
    first = w.data["classes"][2].copy()
    moved, say = snowline.settle(w, "one", 0, cam.scaled(450), image)  # (solved on a smaller copy)
    assert moved and say["cells"] > 1000
    k, face = w.data["classes"][2], (y > 560) & (Z > -5900) & (np.abs(X) < 2200)
    assert (k[face & (y > 900)] == SNOW).mean() > .9 and (k[face & (y < 800)] == SNOW).mean() < .1
    assert (k[y < 200] == first[y < 200]).all()  # the woods below are left alone
    # another photo, of a day further off, changes nothing; and with the photo gone the satellite's comes back
    now = k.copy()
    assert snowline.settle(w, "two", 40, cam, image[:, ::-1]) == (False, None) and (w.data["classes"][2] == now).all()
    assert snowline.settle(w, "one", 0)[0] and (w.data["classes"][2] == first).all() and "snowed" not in w.data


def test_a_mountain_all_of_one_shade_says_nothing():
    w, cam, image, *_ = _range()
    first = w.data["classes"][2].copy()
    dull = np.where(image == 150, 150, 90 + np.random.default_rng(1).integers(0, 12, image.shape)).astype(np.uint8)
    assert snowline.settle(w, "one", 0, cam, dull) == (False, None) and (w.data["classes"][2] == first).all()
