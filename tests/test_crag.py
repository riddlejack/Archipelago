"""Finding the cliffs of a survey, and telling which photos are worth comparing."""

import numpy as np
import pytest

from photocopy import crag, cracks


def coast():
    """A straight cliff 40 m high along z = 0 with the land to the north, and a stack 30 m high out at sea."""
    x = z = np.arange(-150, 151, 1.0)
    X, Z = np.meshgrid(x, z)
    h = 40 * np.clip(-Z / 4, 0, 1)
    h = np.maximum(h, 30 * np.clip((12 - np.hypot(X - 60, Z - 80)) / 3, 0, 1))
    return h, x, z


def test_a_survey_gives_its_cliffs_and_its_stacks():
    got = crag.walls(*coast())
    assert [g[1] for g in got[:2]] == [False, True]
    line, _, low, high = got[0]
    assert np.abs(line[:, 1] + 2).max() < 1 and np.ptp(line[:, 0]) > 280 and (low, high) == pytest.approx((0, 40), abs=1)
    ring = got[1][0]
    assert np.hypot(ring[:, 0] - 60, ring[:, 1] - 80) == pytest.approx(np.full(len(ring), 10.5), abs=1)


def spots(rng, like, at):
    like = like + rng.normal(0, .02, like.shape)
    return cracks.Spots(at.astype(np.float32), (like / np.linalg.norm(like, axis=1, keepdims=True)).astype(np.float32), (1000, 800))


def test_only_photos_of_the_same_rock_are_compared():
    rng = np.random.default_rng(0)
    sp = {}
    for place in "ab":
        P = np.stack([rng.uniform(-20, 20, 300), rng.uniform(-15, 15, 300), rng.uniform(60, 90, 300)], 1)
        like = rng.normal(0, 1, (300, 64))
        for i in range(3):  # the same rock from three places
            q = P - [i * 6.0, 0, 0]
            sp[f"{place}{i}"] = spots(rng, like, q[:, :2] / q[:, 2:] * 1200 + [500, 400])
    got = crag.likely(sp)
    assert len(got) == 6 and all(a[0] == b[0] for a, b in got)


def test_easy_pairs_need_no_network(tmp_path, monkeypatch):
    rng = np.random.default_rng(1)
    P = np.stack([rng.uniform(-20, 20, 400), rng.uniform(-15, 15, 400), rng.uniform(60, 90, 400)], 1)
    like = rng.normal(0, 1, (400, 64))
    sp = {n: spots(rng, like, (P - [x, 0, 0])[:, :2] / P[:, 2:] * 1200 + [500, 400]) for n, x in (("a", 0.0), ("b", 9.0))}
    monkeypatch.setattr(cracks, "match", lambda *a, **k: pytest.fail("asked the network"))
    m = crag.compare(sp, [("a", "b")], tmp_path, log=lambda s: None)["a", "b"]
    assert len(m) > 380 and (m[:, 0] == m[:, 1]).mean() > .99
    monkeypatch.setattr(cracks, "nearest", None)  # and the second time nothing is compared at all
    assert (crag.compare(sp, [("a", "b")], tmp_path)["a", "b"] == m).all()


def test_the_only_photo_of_a_corner_is_taken():
    all_but = np.ones((10, 10), np.float32)
    all_but[8:, 8:] = 0
    corner = np.zeros((10, 10), np.float32)
    corner[8:, 8:] = .5
    got = crag.few([(all_but * .9, f"p{i}") for i in range(9)] + [(corner, "corner")], most=6)
    assert "corner" in got and len(got) == 6
