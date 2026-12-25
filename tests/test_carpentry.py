"""What a carpenter puts on a roof lies on the roof."""

import shapely

from photocopy import carpentry, roofs


class Pen:
    def __init__(self):
        self.at = []

    def face(self, P, *_):
        self.at += [tuple(map(float, p)) for p in P]

    def upright(self, a, b, y0, y1a, y1b, *_, y0b=None, **__):
        self.at += [(a[0], y1a, a[1]), (b[0], y1b, b[1])]


def _capped(*planes):
    b, M = roofs.Block(shapely.box(-10, -5, 10, 5), list(planes), roofs.HIP), Pen()
    carpentry.ridge(M, b, 1)
    return b, M.at


def test_the_cap_of_a_ridge_that_climbs_climbs_with_it():
    for climb in (0, .15, .5):
        b, at = _capped((climb, .6, 10), (climb, -.6, 10))
        assert at and all(-.01 < y - float(b.top(x, z)) < .15 for x, y, z in at)


def test_no_cap_in_a_valley_of_two_roofs():
    b = roofs.Block(shapely.box(-10, -5, 10, 5), [(0, .6, 10), (0, -.6, 10)], roofs.HIP)
    b.top = lambda x, z: 10 + .6 * abs(z)
    M = Pen()
    carpentry.ridge(M, b, 1)
    assert not M.at
