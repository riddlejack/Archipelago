"""Which lit boards whoever arrives has before the eye (photocopy/screens.py): the viewer lets no two of those show the same."""
import types

import numpy as np
from shapely.geometry import box

from photocopy import screens


def _town(*houses):
    w = types.SimpleNamespace(data={"views": [{"x": 0.0, "z": 0.0, "y": 1.7, "yaw": 0.0}], "footprints": [(p, h, True) for p, h in houses]})
    w.height = lambda x, z: np.zeros(np.shape(np.atleast_1d(x)))
    return w


def _board(x, y, z, turn=(1.0, 0.0)):
    return [x, y, z, *turn, 8.0, 4.0, 1, 0, 5]


def test_a_board_behind_a_house_is_not_before_the_eye():
    house = (box(-10, -60, 10, -50), 30.0)
    boards = [_board(0, 10, -49.2), _board(0, 10, -100), _board(0, 80, -100), _board(0, 10, 40), _board(0, 10, -49.2, (-1.0, 0.0))]
    # on the house itself; low behind it; high over it; behind the back; and with its back to whoever looks
    assert screens.seen(_town(house), boards) == [0, 2]


def test_nothing_to_say_without_a_view():
    w = _town()
    w.data["views"] = []
    assert screens.seen(w, [_board(0, 10, -50)]) == []
