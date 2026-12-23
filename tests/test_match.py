"""Naming what a photo shows, and finding which way it looked by it. The network itself is not fetched here."""

import numpy as np

from photocopy import match, parts


def shown(world, x, z, yaw, pitch, f=1.0, size=(96, 64)):
    """What a perfect network would say of a photo taken there."""
    pano = match.round_about(world, np.array([x, world.footing(x, z) + 1.6, z]))
    a, e = match._rays(size, f, .5, size[1] / size[0] / 2, pitch)
    k = pano[np.clip(np.rint((match.HIGH - e) / match.STEP).astype(int), 0, len(pano) - 1), np.rint((a + yaw) / match.STEP).astype(int) % pano.shape[1]]
    v = np.zeros((size[1], size[0], len(parts.NAMES)), np.float32)
    v.reshape(-1, len(parts.NAMES))[np.arange(len(k)), np.array(match._AS)[k * 0 + [[0, 1, 2, 3, 5, 6, 7, 8, 9, 10][i] for i in k]]] = 1
    return v


def test_the_map_alone_tells_which_way(world):
    v = shown(world, 0, 0, 130.0, -2.0)
    image = np.zeros((64, 96, 3), np.uint8)
    best = match.search(world, image, [1.0], (0.0, 0.0), [1.6], likely=v)
    assert abs((best[0]["yaw"] - 130 + 180) % 360 - 180) <= 2 and abs(best[0]["pitch"] + 2) <= 2
    assert best[0]["score"] > best[1]["score"]


def test_every_kind_has_its_numbers_once():
    n = [i for v in parts._KINDS.values() for i in v]
    assert len(n) == len(set(n)) and max(n) <= 150
    assert np.allclose(match._LIKE.sum(1), 1, atol=.08)
