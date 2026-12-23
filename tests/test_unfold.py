"""The photo stood up in the place: the network is played by the truth, with its scale taken away."""
from dataclasses import replace

import numpy as np
import pytest

from photocopy import unfold as U

POST = 14.0


@pytest.fixture(scope="module")
def stood(world, camera):
    h, w = 420, 630
    c = camera.scaled(w)
    c.cy, c.height = c.cy * h / c.height, h
    Y, X = np.mgrid[0:h, 0:w] + 0.5
    near = U.ground(world, c, np.column_stack([X.ravel(), Y.ravel()])).reshape(h, w)
    # a post on the ground, 14 m off, thirty centimetres wide and four metres tall
    a, f = np.radians(c.yaw + 6), np.radians(c.yaw)
    x, z = c.x + np.sin(a) * POST, c.z - np.cos(a) * POST
    y = float(world.height(x, z)[0])
    px, d = c.project(np.array([[x, y, z], [x, y + 4, z]]))
    half = 0.15 * c.f / d[0]
    post = (abs(X - px[0, 0]) < half) & (Y < px[0, 1]) & (Y > px[1, 1])
    near[post] = 1 / d[0]
    world = replace(world, data={**world.data, "scans": [object(), None]})  # as if a laser had flown here
    keep, U.nearness = U.nearness, lambda image: (near * 7.3).astype(np.float32)
    try:
        u = U.unfold(world, camera, np.zeros((h, w, 3), np.uint8), log=lambda s: None)
    finally:
        U.nearness = keep
    assert u is not None
    return dict(u=u, post=post, near=near, d=float(d[0]), at=(x, y, z), ahead=(np.sin(f), -np.cos(f)))


def test_a_post_stands_at_its_own_distance(stood):
    q = stood["u"]["near"][stood["post"]]
    assert (q > 0).mean() > 0.6
    assert 1 / np.median(q) == pytest.approx(stood["d"], rel=0.06)


def test_the_ground_is_told_from_what_stands_on_it(stood):
    lies, near = stood["u"]["lies"], stood["near"]
    close = (near > 1 / 60) & (near < 1 / 4) & ~stood["post"]
    assert lies[close].mean() > 0.7
    assert lies[stood["post"]].mean() < 0.3


def test_guessed_trees_give_way_to_what_the_photo_sees(stood, camera):
    x, y, z = stood["at"]
    s, c = stood["ahead"]
    tree = lambda q, side=0.0: [camera.x + s * q - c * side, y, camera.z + c * q + s * side, 9, 2.0, 0, .1, .1, .1]
    T = np.array([tree(18, 1.0), tree(-30), [camera.x + 0.5, y, camera.z, 9, 2.0, 0, .1, .1, .1]], np.float32)
    assert U.gone(stood["u"], T, True).tolist() == [True, False, True]


def test_it_survives_being_written_down(stood, world, tmp_path):
    import gzip
    d = U.write(tmp_path / "u.gzb", stood["u"], world)
    b = np.frombuffer(gzip.decompress((tmp_path / "u.gzb").read_bytes()), np.uint8).reshape(2, d["height"], d["width"]).astype(np.uint16)
    v = np.cumsum((b[0] << 8) + b[1], axis=1, dtype=np.uint16)
    assert np.abs((v >> 1) / 32767 * d["top"] - stood["u"]["near"]).max() < d["top"] / 30000
    assert ((v & 1) == (stood["u"]["lies"] | U.mapped(stood["u"], world))).all()


def test_people_get_their_trousers_back():
    from photocopy import people
    near = np.full((300, 400), 0.2, np.float32)
    near[60:300, 150:210] = 3.0  # somebody, down to the edge of the frame
    near[200:212] = 3.1  # the railing they lean on
    who = np.zeros((600, 800), np.float32)
    who[120:380, 300:420] = 1  # only the coat was found
    m = people.whole(who, near)
    assert m[400:590, 310:410].mean() > 0.95
    assert m[:, :280].max() < 0.1 and m[:, 440:].max() < 0.1


def test_the_ground_takes_the_photos_hue(world, stood):
    from photocopy import dress, surface
    u = stood["u"]
    h, w = u["free"].shape
    image = np.full((h, w, 3), (150, 120, 90), np.uint8)  # a brown day
    seen = dress.learn(world, u, image)
    t = dress.tints({"a": seen})
    assert t and all(v[0] / v[1] > 1.05 and v[2] / v[1] < 1.6 for k, v in t.items() if k != "trees")
    k = next(k for k in t if k != "trees")
    c = np.full((4, 4, 3), 0.1, np.float32)
    kinds = np.full((4, 4), k, np.uint8)
    kinds[0] = surface.SNOW
    out = dress.dress(c, kinds, t)
    assert np.allclose(out[0], 0.1) and not np.allclose(out[1:], 0.1)
