"""A rock over a drop is looked at from beside it."""

import math
from types import SimpleNamespace

import numpy as np

from photocopy import pulpit


def _world(nose=True, deep=600.0):
    """High ground west of a coast that runs north and south, a square rock of thirty metres standing out from it at the middle, and water far below. The land rises a little inland."""
    def height(X, Z, what="ground"):
        X, Z = np.atleast_1d(np.asarray(X, float)), np.atleast_1d(np.asarray(Z, float))
        land = (X < -15 + 40 * np.exp(-((Z - 160) / 60) ** 2)) | (nose & (np.abs(X) < 15) & (np.abs(Z) < 15))
        return np.where(land, np.clip(-X - 40, 0, 60) * .3, -deep)
    return SimpleNamespace(height=height)


def test_the_edge_is_found_and_falls_the_right_way():
    top, which, way = pulpit.rim(_world())
    assert (np.abs(top[:, 1]) < 20).all() and way[:, 0].mean() > .2 and which.max() < len(top)
    assert pulpit.rim(_world(deep=30.0)) is None  # a bank is no edge


def test_one_stands_beside_the_rock_and_sees_its_face():
    w = _world()
    [(v, x, z, yaw, pitch, _, _, down)] = pulpit.views(w, 380)
    assert v > 4 and down
    assert 40 < math.hypot(x, z) < 430 and w.height(x, z)[0] > -10
    a = math.degrees(math.atan2(-x, z))
    assert abs((a - yaw + 180) % 360 - 180) < 32  # the rock is in the picture, and not in its very middle
    assert -18 <= pitch < 2
    eye = np.array([x, w.height(x, z)[0] + pulpit.EYE, z])
    assert pulpit.sees(w, eye, pulpit.face(w, *pulpit.rim(w))).mean() > .1


def test_nothing_is_said_of_level_ground():
    assert pulpit.views(SimpleNamespace(height=lambda x, z, what="ground": np.zeros(np.shape(np.atleast_1d(x)))), 380) == []


def test_a_cliff_a_walk_away_from_the_car_park_is_found():
    w = _world()
    far = SimpleNamespace(height=lambda x, z, what="ground": w.height(np.asarray(x, float) + 260, z))  # the coast lies 260 m to the west of where one starts, and falls to the east
    turned = SimpleNamespace(height=lambda x, z, what="ground": w.height(-np.asarray(x, float) - 260, z))  # and here it falls away from him
    assert pulpit.rim(turned) is None
    [(v, x, z, *_)] = pulpit.views(turned, 460)
    assert v > 3.5 and x < -200
    assert len(pulpit.views(far, 460)) <= 1
