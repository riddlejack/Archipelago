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


def test_a_waterfall_is_what_one_comes_for(world):
    # a fall ten metres high is hung over level open ground, and the world opens before it, looking up at it
    v = views.find(world, many=1)[0]
    x, z, way = v["x"], v["z"], np.radians(v["yaw"])
    foot = [x + 22 * np.sin(way), 0.0, z - 22 * np.cos(way)]
    foot[1] = float(world.height(foot[0], foot[2], "top")[0])
    world.data["falls"] = [dict(foot=foot, top=foot[1] + 14, high=14.0, wide=6.0, way=[-np.sin(way), np.cos(way)], known=True, name="Test Falls", ring=0)]
    try:
        best = views.find(world, many=1)[0]
    finally:
        del world.data["falls"]
    assert best["name"] == "Test Falls" and best["pitch"] > 0
    to = np.degrees(np.arctan2(foot[0] - best["x"], best["z"] - foot[2]))
    assert abs((to - best["yaw"] + 180) % 360 - 180) < 3 and 8 < np.hypot(foot[0] - best["x"], foot[2] - best["z"]) < 60


def test_a_great_bridge_is_what_one_comes_for(world):
    from photocopy.bridges import Bridge
    # nine hundred metres of it, hung forty metres over the valley, to one side of the best view
    v = views.find(world, many=1)[0]
    a = np.radians(v["yaw"])
    n = 200
    s = np.linspace(0, 900, n)
    mid = np.array([v["x"], v["z"]]) + 420 * np.array([np.sin(a), -np.cos(a)])
    way = np.array([np.cos(a + .5), np.sin(a + .5)])
    c = mid + (s[:, None] - 450) * way
    high = np.full(n, float(world.height(v["x"], v["z"])[0]) + 40)
    world.data["bridges"] = [Bridge(s=s, c=c, n=np.tile([-way[1], way[0]], (n, 1)), half=np.full(n, 12.0), y=high, low=high - 40, road=(-10, 10), name="Test Bridge", tags={}, kind="suspension")]
    try:
        best = views.find(world, many=1)[0]
    finally:
        del world.data["bridges"]
    assert best["name"] == "Test Bridge"
    to = np.degrees(np.arctan2(c[:, 0] - best["x"], best["z"] - c[:, 1]))
    assert np.abs((to - best["yaw"] + 180) % 360 - 180).min() < 12
