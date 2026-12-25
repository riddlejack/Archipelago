"""Ripples measured off what the water mirrors."""
from dataclasses import replace

import numpy as np
import pytest
from scipy import ndimage

from photocopy import calm
from photocopy.camera import Camera
from photocopy.unfold import ground

SIZE = (560, 420)


@pytest.fixture(scope="module")
def lake(world):
    """The place's Mirror Lake with its bed below its face."""
    wet = np.asarray(world.data["water_wet"][0]) > 0
    return replace(world, ground=[np.where(wet, np.minimum(world.ground[0], -5.0), world.ground[0]), *world.ground[1:]])


@pytest.fixture(scope="module")
def shore(lake):
    world = lake
    x, z = -150.0, 112.0
    c = Camera(width=SIZE[0], height=SIZE[1], x=x, y=world.footing(x, z) + 1.7, z=z, yaw=180.0, pitch=2.0, f=430.0)
    w, h = SIZE
    px = np.column_stack([v.ravel() + .5 for v in np.meshgrid(np.arange(w), np.arange(h))])
    floor = ground(world, c, px).reshape(h, w)
    rng = np.random.default_rng(4)
    dry = sum(ndimage.gaussian_filter(rng.normal(size=(h, w)), s) * s for s in (2, 5, 12)) * 60 + 120
    return c, floor, floor == 0, dry, rng


def _photo(shore, slope, level=-4.0):
    c, floor, sky, dry, rng = shore
    h, w = dry.shape
    to = calm._mirrored(None, c, floor, sky, level)
    ok = np.isfinite(to[..., 0])
    wet = np.zeros((h, w), bool)
    wet[int(np.nonzero(~sky.all(1))[0].min()) + 8:] = True
    twin = ndimage.map_coordinates(dry, [np.nan_to_num(to[..., 1]) - .5, np.nan_to_num(to[..., 0]) - .5], order=1, mode="nearest")
    twin = ndimage.gaussian_filter(np.where(ok, twin, dry.mean()), (2 * slope * c.f, .5)) * .7 + 20
    image = np.where(wet & ok, twin, dry) + rng.normal(0, 1.5, dry.shape)
    return np.repeat(np.clip(image, 1, 255)[..., None], 3, -1).astype(np.uint8)


def test_ripples_are_as_steep_as_they_blur_the_mirror(lake, shore):
    got = [calm.read(lake, shore[0], _photo(shore, s), shore[2]) for s in (.001, .012)]
    assert all(got) and abs(got[0]["level"] + 4) < .3
    assert got[0]["slope"] <= .0025 and .006 < got[1]["slope"] < .025
    assert calm.air(got[0]["slope"], 3.0) < calm.air(got[1]["slope"], 3.0) / 8


def test_water_that_mirrors_nothing_says_nothing(lake, shore):
    c, floor, sky, dry, rng = shore
    image = np.repeat(np.clip(ndimage.gaussian_filter(rng.normal(size=dry.shape), 3) * 200 + 120, 0, 255)[..., None], 3, -1).astype(np.uint8)
    assert calm.read(lake, c, image, sky) is None


def test_a_still_lake_is_told_to_the_page(world):
    from types import SimpleNamespace
    doc = dict(water=dict(wind=4.0, bodies=[dict(kind="lake", level=-3.9, area=9e5, fetch=.9), dict(kind="lake", level=60, area=9e5, fetch=.9), dict(kind="river", level=-4, area=9e5, fetch=.9)]))
    calm.lay(SimpleNamespace(data=dict(calm=dict(a=dict(level=-4.0, slope=.001, sure=.8)))), doc)
    assert [b["fetch"] < .01 for b in doc["water"]["bodies"]] == [True, False, False]


def test_a_breeze_shows_though_the_record_knows_of_none(lake, shore):
    c, floor, sky, dry, rng = shore
    rows = ndimage.gaussian_filter(rng.normal(size=dry.shape), (.5, 3))  # crests lie across the look
    image = np.repeat(np.clip(90 * np.exp(.16 * rows / rows.std()), 0, 255)[..., None], 3, -1).astype(np.uint8)
    got = calm.read(lake, c, image, sky)
    assert got and got["slope"] is None and got["broken"] > calm.BROKEN
    from types import SimpleNamespace
    doc = dict(water=dict(wind=.3, bodies=[dict(kind="lake", level=-3.9, area=9e5, fetch=0.0)]))
    calm.lay(SimpleNamespace(data=dict(calm=dict(a=got))), doc)
    assert doc["water"]["wind"] == calm.BREEZE and doc["water"]["bodies"][0]["fetch"] > .5
