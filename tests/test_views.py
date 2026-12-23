"""The good places to stand."""

import numpy as np

from photocopy import views


def test_views_are_open_dry_and_apart(world):
    V = views.find(world)
    assert V
    x, z = np.array([v["x"] for v in V]), np.array([v["z"] for v in V])
    assert (np.hypot(x, z) < 400).all()
    assert (world.height(x, z, "top") - world.height(x, z) < 0.6).all()  # not in a tree or a house
    for i in range(len(V)):
        for j in range(i):
            assert np.hypot(x[i] - x[j], z[i] - z[j]) >= 25
    assert len({v["name"] for v in V}) == len(V)
    assert [v["score"] for v in V] == sorted((v["score"] for v in V), reverse=True)


def test_a_view_is_not_of_a_wall(world):
    for v in views.find(world, many=3):
        value, _, f = views._score(world, v["x"], v["z"], views._houses(world, 380))
        i = int(np.abs((f.az - v["yaw"] + 180) % 360 - 180).argmin())
        assert value[i] >= np.median(value)


def test_asking_for_a_bearing_turns_the_views(world):
    was, world.look = world.look, 90.0
    try:
        best = views.find(world, many=1)[0]
    finally:
        world.look = was
    assert abs((best["yaw"] - 90 + 180) % 360 - 180) < 75
