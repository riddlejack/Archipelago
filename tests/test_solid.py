"""Distances of the built walls as a camera sees them, and the depth network's reading held against them."""

import numpy as np

from photocopy import solid, unfold
from photocopy.camera import Camera


def camera(**k):
    return Camera(320, 200, y=5.0, f=300.0, **k)


def quad(a, b, c, d):
    return np.array([a, b, c, d], float), np.array([[0, 1, 2], [0, 2, 3]])


def test_a_wall_is_as_far_as_it_is():
    P, I = quad((-50, -50, -20), (50, -50, -40), (50, 50, -40), (-50, 50, -20))  # it runs away to the right
    q = solid.draw(P, I, camera())
    assert (q > 0).all()
    ray = camera().rays(np.array([[250.5, 60.5]]))[0]
    n, k = np.array([20, 0, 100.0]), np.array([-50, 0, -20.0])
    t = n @ (k - (0, 5, 0)) / (n @ ray)
    assert abs(1 / q[60, 250] - t * -ray[2]) < 0.01


def test_the_nearer_of_two_shows_and_one_behind_the_lens_does_not():
    far, I = quad((-90, -90, -60), (90, -90, -60), (90, 90, -60), (-90, 90, -60))
    near, _ = quad((-90, -90, -10), (0, -90, -10), (0, 90, -10), (-90, 90, -10))
    behind, _ = quad((-90, -90, 5), (90, -90, 5), (90, 90, 5), (-90, 90, 5))
    q = 1 / solid.draw(np.concatenate([far, near, behind]), np.concatenate([I, I + 4, I + 8]), camera())
    assert np.allclose(q[:, :158], 10, atol=0.01) and np.allclose(q[:, 162:], 60, atol=0.1)


def test_a_floor_that_passes_under_the_camera_is_cut_at_the_lens():
    P, I = quad((-500, 0, 500), (500, 0, 500), (500, 0, -500), (-500, 0, -500))
    q = solid.draw(P, I, camera())
    assert (q[:98] == 0).all()
    assert np.allclose(1 / q[199], 5 * 300 / 99.5, rtol=0.01)  # five metres down, and so many pixels under the horizon


def test_walls_set_a_leaning_reading_right():
    c = camera(yaw=20.0)
    P, I = quad((-60, 0, -25), (60, 0, -45), (60, 60, -45), (-60, 60, -25))
    Q = solid.draw(P, I, c)
    h, w = Q.shape
    Y, X = np.mgrid[0:h, 0:w]
    true = np.where(Q > 0, Q, 0.02)
    true[80:140, 100:130] = 1 / 9  # somebody's van
    d = 40 * true * (1 + 0.3 * (X / w - 0.5) - 0.2 * (Y / w - 0.3)) + 0.1
    d *= 1 + 0.02 * np.sin(X / 9)
    got, share = unfold.by_walls(d.astype(np.float32), Q, np.ones_like(Q, bool))
    assert share > 0.8
    assert abs(np.median(got[90:130, 105:125]) * 9 - 1) < 0.1
    m = (Q > 0) & (true == Q)
    assert np.percentile(np.abs(got[m] / Q[m] - 1), 90) < 0.05


def test_no_walls_no_measure():
    assert unfold.by_walls(np.ones((200, 320), np.float32), np.zeros((200, 320), np.float32), np.ones((200, 320), bool)) is None


def test_a_rock_face_stands_before_the_house_behind_it():
    from types import SimpleNamespace
    face, _ = quad((-50, -50, -30), (0, -50, -30), (0, 50, -30), (-50, 50, -30))
    q = solid.standing(SimpleNamespace(data=dict(cliffs=[(face, None, None, None, np.array([[0, 1, 2, 3]]))])), camera())
    assert np.allclose(1 / q[:, :158], 30, atol=0.01) and (q[:, 162:] == 0).all()
