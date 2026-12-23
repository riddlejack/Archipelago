"""The lip of a cut bank stands where the photo has it."""
from types import SimpleNamespace

import numpy as np

from photocopy import brink
from photocopy.camera import Camera
from photocopy.raster import Grid


def bank(lip):
    """A flat three metres over a river, with a sheer edge at x = lip, looked along by somebody one metre from it."""
    return lambda x, z: np.where(np.asarray(x, float) < lip, 0.0, -3.0)


def seen(c, height, w=240, h=160):
    """What a photo of that would show: its near ground, with brush as high as it usually is, and how far off it is."""
    r, q = np.mgrid[0:h, 0:w]
    d = c.rays(np.column_stack([q.ravel() + .5, r.ravel() + .5]))
    near = np.zeros(h * w, np.float32)
    for t in np.arange(1.6, 13, .05)[::-1]:
        P = c.position + d * t
        on = (P[:, 1] < height(P[:, 0], P[:, 2]) + brink.BRUSH) & (height(P[:, 0], P[:, 2]) > -1)
        near[on] = 1 / t
    near = near.reshape(h, w)
    return dict(near=near, land=near, wet=near <= 0, leafy=np.ones((h, w), np.float32), camera=c)


def world(lip):
    g = Grid(24, 192)
    return SimpleNamespace(height=lambda x, z, *_: bank(lip)(x, z), data=dict(close=dict(grid=g, bank=np.zeros((g.n, g.n), np.float32))))


def test_a_lip_the_river_has_moved_is_put_where_the_photo_has_it():
    c = Camera(240, 160, x=0.0, y=1.7, z=0.0, yaw=12.0, pitch=-6.0, f=190.0)
    w = world(1.0)
    more, out = brink.jut(w, seen(c, bank(2.0)))
    assert 0.5 <= out <= 1.75
    g = w.data["close"]["grid"]
    at = lambda x, z: float(g.sample(more, np.array([x]), np.array([z]))[0])
    assert at(1.3, -6) > 2 and abs(at(0, -6)) < .1 and abs(at(1.3, 8)) < .1 and abs(at(5, -6)) < .1


def test_a_lip_that_is_right_stays():
    c = Camera(240, 160, x=0.0, y=1.7, z=0.0, yaw=12.0, pitch=-6.0, f=190.0)
    assert brink.jut(world(2.0), seen(c, bank(2.0))) is None
    w = world(2.0)
    w.data["close"]["bank"] = None
    assert brink.jut(w, seen(c, bank(3.5))) is None
