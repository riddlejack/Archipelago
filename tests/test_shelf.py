"""Mountain roads on a survey too coarse to hold them."""
from types import SimpleNamespace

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


def test_roads_that_cross_lie_level_with_each_other():
    """A lane out of a village below and the main road on its terrace: the map need not say where they meet, nor any point of one lie on the other."""
    high = lambda x, z: np.clip(x, -40, 40) * 1.0
    at, up, reach = shelf.profile([road([(10, -301), (10, 300)]), road([(-120, 2), (120, 2)], "residential")], high)
    near = np.hypot(at[:, 0] - 10, at[:, 1] - 2) < 5
    assert near.sum() >= 3 and np.ptp(up[near]) < 1


def test_a_cliff_does_not_stand_across_a_road():
    g = Grid(256, 256)
    x, z = g.centres()
    hill = (x * .8).astype(np.float32)
    w = SimpleNamespace(grids=[g], ground=[hill], notes=[], data=dict(mid=dict(segment=[road([(-100, 0), (100, 0)])]), native=[np.full((256, 256), 30.)], scans=[None, None],
                                                                     sheet=dict(grid=g, ground=hill.copy(), native=np.full((256, 256), 30.))))
    w.height = lambda a, b: g.sample(w.ground[0], a, b)
    w.note = lambda *q: w.notes.append(q)
    shelf.cut(w)
    for sheet in (w.ground, w.data["sheet"]):
        k = 0 if sheet is w.ground else "ground"
        sheet[k] = np.where(x > 0, sheet[k] + 30, sheet[k]).astype(np.float32)
    shelf.again(w)
    along = np.arange(-90, 90, 2.)
    for h in (w.ground[0], w.data["sheet"]["ground"]):
        assert np.abs(np.diff(g.sample(h, along, along * 0))).max() < .5
    assert "shelf" not in w.data and w.notes


def test_a_mountain_over_a_tunnel_stays_and_so_does_the_town_at_its_mouth():
    """Rio's motorway runs under Corcovado for most of one long piece of road."""
    g = Grid(1024, 256)
    x, z = g.centres()
    hill = (200 * np.clip(1 - np.abs(x) / 400, 0, 1)).astype(np.float32)
    way = Feature(shapely.LineString([(-900, 0), (900, 0)]), {"class": "motorway", "subtype": "road", "road_flags": [dict(values=["is_tunnel"], between=[.2, .8])]})
    w = SimpleNamespace(grids=[g], ground=[hill.copy()], notes=[], data=dict(mid=dict(segment=[way]), native=[np.full((256, 256), 30.)], scans=[None, None],
                                                                              sheet=dict(grid=g, ground=hill.copy(), native=np.full((256, 256), 30.))))
    w.height = lambda a, b: g.sample(w.ground[0], a, b)
    w.note = lambda *q: w.notes.append(q)
    shelf.cut(w)
    assert np.abs(w.ground[0] - hill).max() < 3
    assert len(w.data["mid"]["segment"]) == 3


def test_a_steep_towns_harbour_front_stays_down():
    """Valparaíso: a flat front of eighty metres, and lanes that climb at one in four behind it. All of them held to one in six had lifted the front by thirty metres."""
    g = Grid(512, 512)
    x, z = g.centres()
    hill = (np.clip(x + 100, 0, 320) * .25 + 3).astype(np.float32)
    lanes = [road([(-180, v), (400, v)], "residential") for v in range(-300, 301, 100)] + [road([(u, -300), (u, 300)], "residential") for u in (-170, -110, 100, 300)]
    at, up, reach = shelf.profile(lanes, lambda a, b: g.sample(hill, a, b))
    was = g.sample(hill, *at.T)
    assert np.abs(up - was)[at[:, 0] < -110].max() < 3 and np.abs(up - was).max() < 12


def test_a_rock_whose_top_was_told_stands_sheer_beside_its_road():
    g = Grid(256, 256)
    x, z = g.centres()
    top = shapely.box(12, -20, 60, 20)
    h = np.where((x > 12) & (x < 60) & (np.abs(z) < 20), 70, 0).astype(np.float32)
    w = SimpleNamespace(grids=[g], ground=[h.copy()], data=dict(scans=[None, None], native=[np.full(h.shape, 30.0)], told_level=[top], sheet=dict(grid=g, ground=h.copy(), native=np.full(h.shape, 30.0))))
    at, up, reach = shelf.profile([road([(0, -120), (0, 120)])], lambda a, b: np.zeros(len(np.atleast_1d(a))))
    assert shelf.lay(h, g, at, up, reach)[(np.abs(x - 17) < 2) & (np.abs(z) < 10)].max() < 60  # as any other slope there
    shelf._bring(w, at, up, reach)
    assert np.allclose(w.ground[0][(x > 16) & (x < 56) & (np.abs(z) < 16)], 70)
