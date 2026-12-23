"""Mountain roads on a survey too coarse to hold them."""
import numpy as np
import shapely
from scipy import ndimage

from photocopy import shelf
from photocopy.raster import Grid
from photocopy.sources.overture import Feature


def road(xy, cls="primary"):
    return Feature(shapely.LineString(xy), {"class": cls, "subtype": "road"})


def tilt(g, a, at, o=3):
    return np.abs(g.sample(a, at[:, 0] + o, at[:, 1]) - g.sample(a, at[:, 0] - o, at[:, 1]))[8:-8]


def test_a_road_through_a_gorge_lies_on_its_floor():
    g = Grid(384, 384)
    x, z = g.centres()
    bend = lambda v: 20 * np.sin(v / 90)
    sharp = np.clip((np.abs(x - bend(z)) - 20) * 4, 0, 150) + z * .03
    seen = ndimage.gaussian_filter(sharp, 11).astype(np.float32)  # as from orbit
    v = np.linspace(-370, 370, 90)
    at, up, reach = shelf.profile([road(np.column_stack([bend(v) + 8, v]))], lambda a, b: g.sample(seen, a, b))
    out = shelf.lay(seen, g, at, up, reach)
    assert tilt(g, seen, at).mean() > 2 and tilt(g, out, at).max() < .3
    assert (np.abs(np.diff(up)) <= .08 * shelf.STEP + .02).all()
    far = np.abs(x - bend(z)) > 120
    assert np.abs(out - seen)[far].max() < .01 and out.max() > 140  # the walls still stand


def test_a_road_that_fits_is_left_alone():
    g = Grid(256, 256)
    x, z = g.centres()
    plain = (z * .02).astype(np.float32)
    at, up, reach = shelf.profile([road([(0, -240), (0, 240)]), road([(0, 0), (200, 0)], "residential")], lambda a, b: g.sample(plain, a, b))
    assert np.abs(shelf.lay(plain, g, at, up, reach) - plain).max() < .25
