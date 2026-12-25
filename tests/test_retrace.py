"""The paint on a road, read off a photo of it."""

from types import SimpleNamespace

import numpy as np

from photocopy import parts, retrace
from photocopy.camera import Camera
from photocopy.markings import GROUND, STRIP

BARS = [(-2.4 + .9 * i, -2.4 + .9 * i + .5) for i in range(6)]  # a zebra crossing, its bars along the road, from 5 to 8 m ahead


def _photo(cam: Camera):
    """A road eight metres wide that runs north between lawns: a white line in dashes in its middle, a yellow one at its right, half of it in the shade, and a patch of sun."""
    u, v = np.meshgrid(np.arange(int(cam.width)) + .5, np.arange(int(cam.height)) + .5)
    d = cam.rays(np.column_stack([u.ravel(), v.ravel()]))
    t = np.where(d[:, 1] < -1e-3, cam.y / np.maximum(-d[:, 1], 1e-3), np.inf)
    x, z = cam.x + d[:, 0] * t, cam.z + d[:, 2] * t
    im = np.full((len(t), 3), (120, 165, 225), np.float32)
    land, road = np.isfinite(t), np.isfinite(t) & (np.abs(x) < 4)
    im[land], im[road] = (90, 120, 60), (112, 112, 114)
    zebra = np.any([(x > a) & (x < b) for a, b in BARS], 0) & (z < -5) & (z > -8)
    line = (np.abs(x) < .075) & (z < -9) & (-z % 5 < 3)
    im[road & (zebra | line)] = (232, 232, 230)
    im[road & (np.abs(x - 3.6) < .06)] = (215, 170, 40)
    im[road & (np.hypot(x + 2.6, z + 13) < .8 + .3 * np.sin(7 * np.arctan2(z + 13, x + 2.6)))] = (190, 188, 180)
    im[road & (x < -.6)] *= .6
    kind = np.where(road, parts.ROAD, np.where(land, parts.GRASS, parts.SKY)).reshape(u.shape)
    im = im.reshape(*u.shape, 3) + np.random.default_rng(1).normal(0, 3, (*u.shape, 3))
    return im.clip(0, 255).astype(np.uint8), (kind.astype(np.uint8), np.ones(u.shape, np.float32))


def test_the_road_is_painted_as_the_photo_has_it():
    cam = Camera(1200, 900, 0, 1.6, 0, 0.0, -6.0, 0.5, 900.0)
    image, named = _photo(cam)
    book = np.zeros((3, STRIP), np.float32)
    book[:, 9:11] = GROUND
    book[:, :4] = (1, -10, 1, -12), (0, 20, 0, 24), (9, -10, 9, -12)  # in the picture, behind one's back, and off the road
    w = SimpleNamespace(height=lambda x, z, what="ground": np.zeros(len(np.atleast_1d(x))), data=dict(paint=book.copy()))
    assert retrace.lay(w, "a", cam, image, named, log=lambda *_: None)
    rows = w.data["paint"]
    assert (rows[:2, :4] == book[1:, :4]).all()
    new = rows[2:]
    x, z = (new[:, 0] + new[:, 2]) / 2, (new[:, 1] + new[:, 3]) / 2
    zebra = (new[:, 4] > .3) & (z > -8.2)
    for a, b in BARS:
        mine = zebra & (np.abs(x - (a + b) / 2) < .1)
        assert mine.any() and abs(np.median(new[mine, 4]) - .5) < .12
    dashes = (np.abs(x) < .08) & (new[:, 4] < .3) & (z < -9)
    assert dashes.sum() >= 3 and not (dashes & (-z % 5 > 3.3)).any()
    assert (new[np.abs(x - 3.6) < .1, 6] == 1).all() and (np.abs(x - 3.6) < .1).sum() > 4  # the yellow line
    assert not ((np.hypot(x + 2.6, z + 13) < 1) & (new[:, 4] > .3)).any()  # a patch of sun is no paint
    retrace.undo(w, "a")
    assert sorted(map(tuple, w.data["paint"])) == sorted(map(tuple, book))
