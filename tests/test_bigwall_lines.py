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
