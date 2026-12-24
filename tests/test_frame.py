"""The world's frame, its rasters, the sun and moon."""

import math
from datetime import datetime, timezone

import numpy as np
import pytest
from pyproj import Geod

from photocopy import geo
from photocopy.raster import Grid, fill

UTC = timezone.utc
CORNERS = [(46.6, 8.4), (-33.86, 151.21), (64.15, -21.94), (0.01, -78.5), (-54.8, -68.3), (21.3, 179.95), (78.22, 15.65)]


@pytest.mark.parametrize("lat,lon", CORNERS)
def test_bearing_and_distance_from_the_photographer_are_true(lat, lon):
    f, g = geo.Frame(lat, lon), Geod(ellps="WGS84")
    for az in (3, 97, 181, 268):
        for d in (12, 900, 70000):
            lo, la, _ = g.fwd(lon, lat, az, d)
            x, z = f.xz(la, lo)
            assert math.hypot(x, z) == pytest.approx(d, rel=2e-6, abs=1e-3)
            assert math.degrees(math.atan2(x, -z)) % 360 == pytest.approx(az, abs=1e-3)
            back = f.latlon(x, z)
            assert back[0] == pytest.approx(la, abs=1e-8) and (back[1] - lo + 180) % 360 - 180 == pytest.approx(0, abs=1e-8)


def test_the_earth_curves_away():
    assert geo.drop(10000.0**2) == pytest.approx(6.83, abs=0.02)


def test_sun_at_known_moments():
    alt, az = geo.sun(51.4779, 0.0, datetime(2025, 6, 21, 12, 1, 50, tzinfo=UTC))
    assert alt == pytest.approx(61.96, abs=0.05) and az == pytest.approx(180, abs=0.2)
    alt, _ = geo.sun(0, 0, datetime(2025, 3, 20, 12, 7, 26, tzinfo=UTC))
    assert alt > 89.7
    alt, az = geo.sun(-33.86, 151.21, datetime(2025, 12, 21, 1, 53, tzinfo=UTC))  # noon in Sydney stands in the north
    assert alt == pytest.approx(79.6, abs=0.2) and min(az, 360 - az) < 3
    assert geo.sun(78.22, 15.65, datetime(2025, 12, 21, 11, 0, tzinfo=UTC))[0] < -10  # polar night


def test_moon_is_full_and_new_when_it_was():
    assert geo.moon(40, -74, datetime(2025, 1, 13, 22, 27, tzinfo=UTC))[2] > 0.99
    assert geo.moon(40, -74, datetime(2025, 3, 29, 10, 58, tzinfo=UTC))[2] < 0.01


def test_direction_is_a_compass():
    assert np.allclose(geo.direction(0, 0), [0, 0, -1], atol=1e-9)
    assert np.allclose(geo.direction(0, 90), [1, 0, 0], atol=1e-9)
    assert np.allclose(geo.direction(90, 45), [0, 1, 0], atol=1e-9)


def test_grid_reads_back_a_plane():
    g = Grid(50, 200, 7, -3)
    x, z = g.centres()
    a = 2 * x - 0.5 * z + 1
    px, pz = np.array([0.0, 31.2, -40.1]), np.array([4.4, -20, 33.3])
    assert np.allclose(g.sample(a, px, pz), 2 * px - 0.5 * pz + 1, atol=1e-6)
    assert g.contains(56.9, 0) and not g.contains(57.1, 0)


def test_fill_keeps_what_was_measured():
    x, _ = Grid(10, 64).centres()
    a = x.astype(np.float32).copy()
    hole = np.zeros(a.shape, bool)
    hole[20:34, 25:40] = True
    b = fill(np.where(hole, np.nan, a))
    assert np.array_equal(b[~hole], a[~hole]) and np.abs(b[hole] - a[hole]).max() < 1.5
    with pytest.raises(ValueError):
        fill(np.full((8, 8), np.nan))
