"""A turret is found where an outline swells into most of a circle, and nowhere else."""
import math

import shapely

from photocopy.buildings import round_corners


def test_a_turret_on_a_corner_and_not_a_cut_corner():
    hall = shapely.box(0, 0, 40, 25)
    turret = shapely.Polygon([(40 + 6 * math.cos(k * math.pi / 4 + .39), 25 + 6 * math.sin(k * math.pi / 4 + .39)) for k in range(8)])
    (c, r, _), = round_corners(hall.union(turret))
    assert math.hypot(c[0] - 40, c[1] - 25) < .3 and 5.5 < r < 6.8
    cut = hall.difference(shapely.Polygon([(36, 25), (40, 25), (40, 21)]))
    assert not round_corners(hall) and not round_corners(cut) and not round_corners(turret)
