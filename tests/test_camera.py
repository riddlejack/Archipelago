"""The camera: which way is right, and that a pixel and its ray agree."""

import math

import numpy as np
import pytest

from photocopy.camera import Camera, undistort


def test_directions():
    ahead = lambda **k: Camera(100, 100, y=0, **k).rays([[50, 50]])[0]
    assert np.allclose(ahead(yaw=0), [0, 0, -1], atol=1e-9)
    assert np.allclose(ahead(yaw=90), [1, 0, 0], atol=1e-9)
    assert ahead(pitch=10)[1] > 0
    # a camera turned clockwise sees the world turn the other way: what is level climbs to the right
    uv, _ = Camera(100, 100, y=0, roll=10, f=100).project([[-1, 0, -5], [1, 0, -5]])
    assert uv[1, 1] < uv[0, 1]


@pytest.mark.parametrize("k1", [0.0, -0.08, 0.05])
def test_a_pixel_and_its_ray_agree(k1):
    c = Camera(4000, 3000, 12, 3, -7, 211, 8, -3, 3100, 1890, 1555, k1)
    px = np.array([[10, 10], [3990, 40], [2000, 1500], [500, 2900.0]])
    uv, d = c.project(c.position + c.rays(px) * 730)
    assert np.allclose(uv, px, atol=0.02) and (d > 0).all()


def test_behind_is_behind():
    _, d = Camera(10, 10, y=0).project([[0, 0, 5], [0, 0, -5]])
    assert d[0] < 0 < d[1]


def test_scaling_a_photo_does_not_turn_the_camera():
    c = Camera(4032, 3024, yaw=33, pitch=-4, roll=1, f=2900, cx=2100, cy=1400)
    assert np.allclose(c.rays([[1000, 700]]), c.scaled(1008).rays([[250, 175]]))
    assert c.pose() == c.scaled(1008).pose()


def test_pose_says_where_a_cropped_photos_lens_points():
    assert Camera(1000, 800, f=900, cx=600, cy=300).pose()["shift"] == [0.1, -0.125]


def test_undistorting_puts_dots_where_a_plain_lens_would():
    c = Camera(600, 400, y=0, f=500, k1=-0.12)
    im = np.zeros((400, 600), np.uint8)
    P = np.array([[x, y, -5.0] for x in (-2.2, 0, 2.2) for y in (-1.3, 1.3)])
    uv, _ = c.project(P)
    for u, v in uv:
        im[int(v) - 1:int(v) + 2, int(u) - 1:int(u) + 2] = 255
    out = undistort(im, c)
    from dataclasses import replace
    for u, v in replace(c, k1=0.0).project(P)[0]:
        if 3 < u < 597 and 3 < v < 397:
            assert out[int(v) - 2:int(v) + 3, int(u) - 2:int(u) + 3].max() > 120
    assert math.isclose(c.vfov, 43.6, abs_tol=0.1)
