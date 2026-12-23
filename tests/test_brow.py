"""A photo that looks out over the treetops was not taken from behind a brow of earth."""
import numpy as np
from photocopy import match, parts
from photocopy.camera import Camera


class Brink:
    """Level ground that ends at x = 6 and drops forty metres."""
    def height(self, x, z, what="top"):
        return np.where(np.asarray(x) < 6, 0.0, -40.0)


def _look(x, up=1.6):
    return Camera(width=960, height=640, x=x, y=up, z=0.0, yaw=90.0, pitch=-12.0, roll=0.0, f=900.0)


def _all(kind):
    v = np.zeros((64, 96, len(parts.NAMES)), np.float32)
    v[..., kind] = 1
    return v


def test_ground_the_photo_does_not_have_is_held_against_a_spot():
    trees = _all(parts.TREE)
    behind, at, above = (match.brow(Brink(), c, trees) for c in (_look(0), _look(5.5), _look(0, 6.0)))
    assert behind > .2
    assert at < .02 and above < behind / 3


def test_ground_the_photo_does_have_is_not():
    assert match.brow(Brink(), _look(0), _all(parts.GRASS)) == 0
