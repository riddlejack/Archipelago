import numpy as np

from photocopy import bigwall


def _wall(smooth):
    rgb = np.full((200, 200, 3), .4, np.float32)
    rgb[:, 98:101] = .08  # a crack
    rgb[60:140, 20:80] = .2  # a stain
    full = np.ones((200, 200), bool)
    return dict(cell=.6, smooth=smooth, rgb=rgb, off=np.zeros((200, 200), np.float32), known=full, full=full, plant=~full)


def test_a_crack_in_the_picture_lies_back_and_a_stain_does_not():
    one = _wall(6.0)
    bigwall._lines(one)
    assert one["off"][100, 99] < -.3
    assert abs(one["off"][100, 50]) < .05


def test_a_wall_measured_as_finely_as_its_picture_is_left_alone():
    one = _wall(.6)
    bigwall._lines(one)
    assert not one["off"].any()


def test_the_lands_own_rock_goes_in_behind_a_wall_where_they_meet():
    class World:
        data = {}
    n = 400
    full = np.zeros((200, n), bool)
    full[60:] = True  # scanned from 36 m up
    x = np.arange(n) * .6
    World.data = dict(bigwalls=[dict(cell=.6, y=0., path=np.stack([x, 0 * x], -1), face=np.stack([0 * x, 0 * x + 1], -1), off=np.full((200, n), 2., np.float32), full=full)])
    P = np.array([[120, 60, 4.], [120, 37, 4.], [120, 20, 4.], [120, 60, 20.], [120, 60, -5.]])  # over it, at its rim, well under it, a pillar before it, already behind
    z = bigwall.tuck(World, P)[:, 2]
    assert z[0] < 1 and z[1] < 1 and z[2] == 4 and z[3] == 20 and z[4] == -5
