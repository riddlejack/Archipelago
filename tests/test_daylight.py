"""The hour chosen for a place when nobody asked for one (photocopy/daylight.py)."""

from datetime import datetime, timezone

import numpy as np
import pytest

from photocopy import build, daylight, geo, raster


@pytest.fixture
def wall():
    """A plain with a wall 40 m high, 200 m west of whoever looks at it, in the afternoon."""
    g = raster.Grid(1000, 1000)
    X, _ = g.centres()
    w = build.World(frame=geo.Frame(47.5, 10.7), when=datetime(2026, 7, 9, 15, 0, tzinfo=timezone.utc), look=None, grids=[g])
    w.ground = [np.zeros(X.shape, np.float32)]
    w.top = [np.where(X < -200, 40, 0).astype(np.float32)]
    return w


def view(yaw):
    return dict(x=0.0, y=1.65, z=0.0, yaw=yaw, pitch=3.0)


def test_what_stands_in_the_west_is_shown_in_the_morning(wall):
    t = daylight.better(wall, view(270), lambda t: 0)
    alt, az = geo.sun(47.5, 10.7, t)
    assert t.date() == wall.when.date() and 80 < az < 170 and 20 < alt < 60


def test_an_hour_that_shows_it_well_stays(wall):
    wall.when = daylight.better(wall, view(270), lambda t: 0)
    assert daylight.better(wall, view(270), lambda t: 0) is None


def test_no_hour_under_a_lid_of_cloud(wall):
    assert daylight.better(wall, view(270), lambda t: 1) is None


def test_a_wall_in_the_shade_of_another_is_dark(wall):
    v, X = view(270), wall.grids[0].centres()[0]
    east = dict(alt=30, az=90)
    open_ = daylight._lit(wall, *daylight._filled(wall, v), **east)
    wall.top = [np.where((X > 60) & (X < 200), 400, wall.top[0]).astype(np.float32)]
    assert open_ > .5 and daylight._lit(wall, *daylight._filled(wall, v), **east) < .1


def test_the_light_on_the_water_does_not_choose_the_hour(wall):
    wall.data["ocean"], wall.origin_elevation = True, 0.0  # all of the plain is the sea, and the wall a cliff over it
    p, _, much = daylight._filled(wall, dict(view(270), lens=26.0))
    sea = p[:, 1] < .5
    assert much[sea].sum() < .3 * much[~sea].sum()
    assert np.degrees(np.arctan2(np.abs(p[:, 2]), -p[:, 0])).max() < 24  # and only what a long lens shows
