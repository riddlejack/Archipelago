"""Geysers and hot springs, on ground made up for the purpose."""
from types import SimpleNamespace

import numpy as np
import pytest
import shapely

from photocopy import geysers, surface
from photocopy.raster import Grid


class Feature:
    def __init__(self, geom, tags=(), **props):
        self.geom, self.props, self.name = geom, dict(props, source_tags=list(dict(tags).items())), props.get("name")


class Place:
    """A meadow that falls gently south, with a geyser at the middle and a hot pool 60 m east of it."""

    def __init__(self, *more, aerial=None):
        g = Grid(128, 256, 0, 0)
        _, z = np.broadcast_arrays(*g.centres())
        self.grids, self.ground = [g, Grid(512, 128, 0, 0)], [(-z * .03).astype(np.float32), np.zeros((128, 128), np.float32)]
        self.pool = shapely.Point(60, 0).buffer(20)
        pool = Feature(self.pool, id="p", name="Rainbow Pool", subtype="spring", **{"class": "hot_spring"})
        jet = Feature(shapely.Point(0, 0), {"geyser:height": "106 - 184 feet", "geyser:interval": "91 minutes"}, id="g", name="Steady Geyser", subtype="spring", **{"class": "geyser"})
        self.data = dict(near=dict(water=[pool, jet, *more]), mid=dict(water=[]), aerial=aerial)
        x, z = g.centres()
        self.data["wet"] = {0: shapely.contains_xy(self.pool, *np.broadcast_arrays(x, z))}
        self.receipt = []

    def note(self, *a):
        self.receipt.append(a)

    def height(self, x, z):
        return self.grids[0].sample(self.ground[0], np.atleast_1d(x), np.atleast_1d(z))


@pytest.mark.parametrize("text,high", [("106 - 184 feet", 44.2), ("15-40 m", 27.5), ("61", 61), ("boil - 10 ft", 1.52), ("", None), ("varies", None)])
def test_heights_as_people_write_them(text, high):
    assert geysers.height(text) == (None if high is None else pytest.approx(high, abs=.1))


@pytest.mark.parametrize("text,wait", [("91 minutes", 5460), ("4-8 min", 360), ("16.5 hours", 59400), ("3 days", 259200), ("2 months", None), ("rare occasions", None)])
def test_how_long_people_wait(text, wait):
    got = geysers.every(text)
    assert got == wait if wait or got is None else got > 1e6


def test_the_great_one_goes_up_as_the_world_opens():
    w = Place(Feature(shapely.Point(30, 30), id="s", subtype="spring", **{"class": "geyser"}),
              Feature(shapely.Point(-30, 30), {"geyser:height": "60 m"}, id="d", name="Seldom Geyser", subtype="spring", **{"class": "geyser"}))
    geysers.find(w)
    doc = geysers.pack(w)
    x, _, z, high, _, wait, lasts, start = doc["vents"][0]
    assert (x, z) == (0, 0) and 43 < high < 46 and start <= 0 and 0 < lasts < wait < 600
    seldom = next(v for v in doc["vents"] if v[0] == -30)
    assert seldom[3] == 0  # nobody can say when it goes up, so it steams
    assert len(doc["pools"]) == 1 and doc["pools"][0][3] == pytest.approx(20, abs=.5)
    assert any("invented" in r for r in w.receipt)  # the real one keeps people waiting for an hour and a half


def test_a_pool_wears_its_rings_from_the_edge_inward():
    w = Place()
    geysers.find(w)
    g, k = w.grids[0], np.full((256, 256), surface.GRASS, np.uint8)
    k = geysers.crusted(w, 0, k)
    c = geysers.paint(w, 0, k, np.full((256, 256, 3), .1, np.float32))
    at = lambda x, z: c[int((z + 128)), int((x + 128))]
    ring = lambda r: np.mean([at(60 + r * np.cos(a), r * np.sin(a)) for a in np.linspace(0, 6.2, 40)], 0)
    edge, midst = ring(19), ring(2)
    assert edge[0] > 2.5 * edge[2] and midst[2] > .7 * midst[0] and midst.mean() > .4  # yellow and orange, then pale
    assert np.isfinite(c).all() and c.min() >= 0 and c.max() < 1


def test_it_is_a_shelf_round_a_throat():
    w = Place()
    geysers.find(w)
    deep = geysers.funnel(w, w.grids[0], w.data["wet"][0], np.where(w.data["wet"][0], 1., 0))
    assert deep[128, 128 + 42] < .4 and deep[128, 128 + 60] > 10 and deep[10, 10] == 0


def test_nothing_grows_on_the_crust_unless_it_is_seen_to():
    w = Place()
    geysers.find(w)
    k = geysers.crusted(w, 0, np.full((256, 256), surface.GRASS, np.uint8))
    assert (k[120:136, 120:136] == geysers.LAID).all() and k[10, 10] == surface.GRASS
    assert geysers.struck(w, np.array([3., 100]), np.array([3., 100])).tolist() == [True, False]
    green = np.zeros((256, 256, 3), np.float32) + [.2, .4, .15]
    w = Place(aerial=green)
    geysers.find(w)
    seen = geysers.crusted(w, 0, np.full((256, 256), surface.GRASS, np.uint8))
    assert (seen == geysers.LAID).sum() < .7 * (k == geysers.LAID).sum()


def test_a_place_without_springs_is_left_alone():
    w = SimpleNamespace(data=dict(near=dict(water=[Feature(shapely.box(0, 0, 50, 50), id="l", name="Hot Dog Lake", subtype="lake", **{"class": "lake"})]), mid=dict(water=[])))
    geysers.find(w)
    k = np.zeros((8, 8), np.uint8)
    assert "springs" not in w.data and geysers.pack(w) is None and geysers.crusted(w, 0, k) is k


def test_nobody_stands_where_it_rains_scalding_water():
    vent = dict(x=0., z=0., high=20., wide=1., geyser=True)
    w = SimpleNamespace(data={"springs": dict(vents=[vent], pools=[dict(poly=shapely.box(40, 0, 60, 10))])})
    hit = geysers.scalding(w, np.array([5., 9., 22., 50., 60.5, 63.]), np.array([0., 0., 0., 5., 5., 5.]))
    assert hit.tolist() == [True, True, False, True, True, False]


def test_steam_is_no_bush():
    w = Place()
    geysers.find(w)
    geysers.crusted(w, 0, np.full((256, 256), surface.GRASS, np.uint8))
    on = geysers.steamed(w, w.grids[0])
    assert on.shape == (256, 256) and on[128, 128] and on[128 + 21, 128 + 60] and not on[5, 5]


def test_mats_that_the_air_shows_get_their_own_colour():
    """Seen from above they are olive; yellow by the pool and brown at their ends is what lives there."""
    olive = np.zeros((256, 256, 3), np.float32) + [.62, .60, .56]
    olive[128 - 4:128 + 4, :100] = [.42, .40, .25]
    w = Place(aerial=olive * surface.FULL)
    geysers.find(w)
    k = geysers.crusted(w, 0, np.full((256, 256), surface.SOIL, np.uint8))
    before = np.zeros((256, 256, 3), np.float32) + [.45, .43, .40]
    before[120:136, 128 + 82:128 + 110] = [.32, .30, .19]
    c = geysers._dyed(w.data["springs"], w.grids[0], k, before, 1., np.zeros((256, 256), np.float32))
    red = lambda a: c[128, 128 + a, 0] / c[128, 128 + a, 1]
    assert np.allclose(c[60, 200], before[60, 200]) and red(95) > 1.35 > 1.1 > before[128, 223, 0] / before[128, 223, 1]


def test_who_climbs_over_a_great_pool_looks_down_into_it():
    from photocopy import views
    w = Place()
    geysers.find(w)
    for q in w.data["springs"]["pools"]:
        q["level"] = 0.
    yaw, pitch = views._aim(w, 60, 25., 90, 10, 3, None)
    assert -8 < yaw % 360 - 360 * (yaw % 360 > 180) < 5 and -13 < pitch < -8
    assert views._aim(w, 60, 25., 900, 0, 3, None) == (0, 3)
