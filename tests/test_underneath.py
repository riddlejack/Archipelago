"""A view is not taken from under a balcony."""
from types import SimpleNamespace

import numpy as np

from photocopy import underneath


def world(*boxes):
    """Houses' parts as the walls are made: x, y and z from and to."""
    P, I = [], []
    for x0, x1, y0, y1, z0, z1 in boxes:
        n = len(P)
        P += [(x, y, z) for x in (x0, x1) for y in (y0, y1) for z in (z0, z1)]
        I += [(n + a, n + b, n + c) for a, b, c in ((0, 1, 3), (0, 3, 2), (4, 6, 7), (4, 7, 5), (0, 4, 5), (0, 5, 1), (2, 3, 7), (2, 7, 6), (0, 2, 6), (0, 6, 4), (1, 5, 7), (1, 7, 3))]
    return SimpleNamespace(data={"buildings": dict(position=np.array(P, np.float32).reshape(-1, 3), index=np.array(I, np.uint32).reshape(-1, 3))}, height=lambda x, z: np.zeros(np.size(x)))


VIEW = dict(name="Over the bay", x=0., z=0., y=1.7, yaw=0., pitch=0., lens=48.)
everywhere = lambda x, z: np.ones(len(x), bool)


def test_one_steps_out_from_under_a_balcony():
    w = world((.5, 6, 2.2, 3.4, -3, 1), (3, 9, 0, 12, -4, 9))  # a balcony over the eye's right, and its house
    assert underneath.shut(VIEW, underneath._triangles(w, 0, 0)) > .1
    q = underneath.out_from(w, VIEW, everywhere)
    assert (q["x"], q["z"]) != (0, 0) and np.hypot(q["x"], q["z"]) <= 4.6 and q["yaw"] == 0
    assert underneath.shut(q, underneath._triangles(w, q["x"], q["z"])) < .05


def test_a_terrace_and_what_lies_far_off_are_no_trouble():
    w = world((-5, 5, -.4, 0, -5, 5), (-5, 5, 0, .9, -2.3, -2), (-30, 30, 0, 20, -60, -40))
    assert underneath.out_from(w, VIEW, everywhere) is VIEW


def test_where_nobody_can_step_aside_the_view_stays():
    w = world((.2, 6, 1.9, 3.4, -3, 1))
    assert underneath.out_from(w, VIEW, lambda x, z: np.zeros(len(x), bool)) is VIEW
    assert underneath.out_from(SimpleNamespace(data={}, height=w.height), VIEW, everywhere) is VIEW
