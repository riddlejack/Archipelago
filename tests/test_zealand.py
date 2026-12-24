"""Which of New Zealand's aerial pictures show a spot, told from their names alone."""

import numpy as np

from photocopy.geo import Frame
from photocopy.raster import Grid
from photocopy.sources import zealand

PRE = "otago/"
FLIGHTS = {"otago/town_2021_0.1m/": 1000, "otago/town_2024-2025_0.1m/": 5000, "otago/town_sn8426_1984-1985_0.75m/": 1000, "otago/blurred_2026_10m/": 1000}


def test_a_picture_says_in_its_name_where_it_lies():
    assert zealand.square("x/CC11_1000_0113.tiff") == (1257760.0, 5009280.0, 1258240.0, 5010000.0)
    assert zealand.square("x/BA32_1000_0101.tiff") == (1756000.0, 5945280.0, 1756480.0, 5946000.0)
    assert zealand.square("x/CB08_500_013071.tiff") == (1196800.0, 5041320.0, 1197040.0, 5041680.0)
    assert zealand.square("x/collection.json") is None


def test_the_year_and_the_pixel_of_a_flight():
    assert zealand.flown("auckland/auckland-coast_2022-2023_0.05m/") == (2023, .05)
    assert zealand.flown("otago/queenstown_2021_0.1m/") == (2021, .1)
    assert zealand.flown("auckland/something/") == (0, 99.0)


def _listed(prefix, folders):
    if folders:
        return [f for f in FLIGHTS if f.startswith(prefix)] if prefix else [PRE]
    flight = next(f for f in FLIGHTS if prefix.startswith(f))
    n = 50000 // FLIGHTS[flight]
    return [f"{prefix}_{FLIGHTS[flight]}_{r:02d}{c:02d}.tiff" for r in range(1, n + 1) for c in range(1, n + 1)] if prefix.endswith("CC11") else []


def test_the_newest_flight_comes_first_and_old_or_blurred_ones_not_at_all(monkeypatch):
    monkeypatch.setattr(zealand, "_listed", _listed)
    got = zealand.pictures(Frame(-45.0312, 168.6626), Grid(512, 64))
    assert ["2024-2025" in g[0] for g in got] == [True, False]
    assert len(got[0]) <= 2 and 6 <= len(got[1]) <= 12


def test_what_one_flight_leaves_out_an_older_one_shows(monkeypatch):
    monkeypatch.setattr(zealand, "_listed", _listed)

    def read(urls, frame, grid, bands, coarse):
        a = np.full((3, grid.n, grid.n), 100.0 if "2021" in urls[0] else 200.0, np.float32)
        if "2024" in urls[0]:
            a[:, :, : grid.n // 2] = np.nan
        return a
    monkeypatch.setattr(zealand, "read_cog", read)
    got = zealand.picture(Frame(-45.0312, 168.6626), Grid(512, 64))
    assert got.shape == (64, 64, 3) and np.allclose(got[:, 40:], 200 / 255) and np.allclose(got[:, :30], 100 / 255)
