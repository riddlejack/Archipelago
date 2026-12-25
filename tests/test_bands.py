import numpy as np
from scipy import ndimage

from photocopy import bands
from photocopy.raster import Grid


def needles(seed=2):
    """Gullies cut into beds that dip a little: white between 40 and 52 m, orange elsewhere, as a picture from the air shows them, with brush in it."""
    g = Grid(256, 512)
    x, z = g.centres()
    rng = np.random.default_rng(seed)
    rough = lambda m: (lambda a: a / a.std())(ndimage.gaussian_filter(rng.standard_normal(x.shape), m / g.cell))
    h = (50 + .1 * x + 22 * rough(14)).astype(np.float32)
    y = h + .03 * x - .02 * z
    white = ((y > 40) & (y < 52))[..., None]
    rgb = np.where(white, np.array([.62, .50, .40]), np.array([.60, .38, .22])) * (1 + .12 * rough(3))[..., None]
    rgb = np.where((rough(5) > 1.2)[..., None], np.array([.12, .16, .08]), rgb)
    return g, x, z, h, rgb.astype(np.float32)


def test_a_white_bed_is_found_at_its_height_and_leans_as_the_beds_do():
    g, x, z, h, rgb = needles()
    c = bands.learn(h, x, z, g.cell, rgb, np.ones(h.shape, bool))
    assert c["told"] > .5
    assert abs(c["dip"][0] - .03) < .012 and abs(c["dip"][1] + .02) < .012
    hue = lambda y, x=0., z=0.: (lambda q: q[2] / q[0])(bands.times(c, np.array([x]), np.array([float(y)]), np.array([z]))[0])
    assert hue(46) > 1.5 * hue(20) and hue(46) > 1.5 * hue(80)
    assert hue(46 - .03 * 200, 200.) > 1.5 * hue(80, 200.)  # and where it lies lower


def test_a_slope_of_one_colour_has_no_bands():
    g, x, z, h, rgb = needles()
    rng = np.random.default_rng(1)
    plain = np.array([.6, .4, .25]) * np.exp(.1 * ndimage.gaussian_filter(rng.standard_normal((*h.shape, 3)), (4, 4, 0)) * 8)
    assert bands.learn(h, x, z, g.cell, plain.astype(np.float32), np.ones(h.shape, bool))["told"] < bands.LEAST
