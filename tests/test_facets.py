"""Flat faces and arched scars in a great wall."""
import numpy as np

from photocopy import facets

STEP = 1.0


def wall(high):
    x, y = np.meshgrid(np.arange(0, 160, STEP), np.arange(0, high, STEP))
    n = x.shape[1]
    P = np.stack([x.ravel(), y.ravel(), np.zeros(x.size)], 1).astype(np.float32)
    N = np.tile(np.array([0, 0, 1], np.float32), (len(P), 1))
    i = (np.arange(x.shape[0] - 1)[:, None] * n + np.arange(n - 1)).ravel()
    return P, N, P * 0, P[:, 0], np.stack([i, i + 1, i + 1 + n, i + n], 1)


def test_a_great_wall_gets_corners_and_scars_within_what_a_survey_misses():
    t = wall(120)
    (P, N, *_), = facets.cut([t], lambda x, y, z: np.full(x.shape, 120.0))
    d = P[:, 2].reshape(120, -1)
    assert 1 < np.abs(d).max() < sum(q[1] for q in facets.LONG) + facets.SCAR[2]
    assert np.abs(d[0]).max() < .2 and np.abs(d[:, 0]).max() < .2  # its rim stays where it was measured
    assert (np.abs(np.diff(d, axis=0)).max(0) > .5).any()  # the sharp rim of an arch
    inner = d[60, 15:-15]
    assert (np.abs(np.diff(inner, 2)) < .02).mean() > .5  # flat for the most part
    assert np.allclose(np.linalg.norm(N, axis=1), 1, atol=1e-4) and (N[:, 2] > 0).all()


def test_a_low_step_is_left_alone():
    t = wall(20)
    assert facets.cut([t], lambda x, y, z: np.full(x.shape, 20.0))[0][0] is t[0]


def test_a_corner_that_wanders_on_its_way_up_runs_straight():
    x, y = np.meshgrid(np.arange(0, 80, 2.0), np.arange(0, 150, 2.5))
    at = 40 + 3 * np.sin(y / 9)  # a rib 4 m wide and 3 m deep, that goes to and fro
    P = np.stack([x.ravel(), y.ravel(), 3 * np.exp(-((x - at) / 4) ** 2).ravel()], 1)
    slope = np.gradient(P[:, 2].reshape(x.shape), 2.0, axis=1).ravel()
    N = np.stack([-slope, 0 * slope, 0 * slope + 1], 1)
    N /= np.linalg.norm(N, axis=1, keepdims=True)
    D = np.tile([0., 0, 1], (len(P), 1))
    off, n = facets._plumb(P, N, D, np.ones(len(P)))
    unrest = lambda q: q.reshape(x.shape)[10:-10].std(0).max()
    assert unrest(P[:, 2] + off) < .55 * unrest(P[:, 2]) and unrest(n[:, 0]) < .55 * unrest(N[:, 0])
    assert (P[:, 2] + off).max() > 1.2  # (it is a rib still)
    np.testing.assert_allclose(np.linalg.norm(n, axis=1), 1, atol=.02)
