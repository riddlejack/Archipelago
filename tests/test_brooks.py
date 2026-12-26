"""Water that the map has only as a line."""

import numpy as np
import shapely

from photocopy import brooks


def valley(x, z):
    """A slope down to the south with a bed 6 m to the east of nought, 1 m deep and some 4 m across."""
    x, z = np.broadcast_arrays(np.asarray(x, float), np.asarray(z, float))
    return -.02 * z - np.exp(-((x - 6) / 2) ** 2)


def test_a_brook_lies_in_its_bed_and_not_on_the_maps_line_beside_it():
    line = shapely.LineString([(0, -100), (0, 100)])
    mid, width, there = brooks.bed(line, "stream", valley, True)
    assert np.abs(mid[10:-10, 0] - 6).max() < 1
    assert 1.8 <= width.min() and width.max() < 5
    assert there.all()


def test_a_fine_survey_that_shows_no_bed_says_so():
    line = shapely.LineString([(0, -100), (0, 100)])
    *_, there = brooks.bed(line, "stream", lambda x, z: np.broadcast_arrays(np.asarray(x, float), -.02 * np.asarray(z, float))[1], True)
    assert not there.any()


def test_a_river_runs_on_into_the_lake_the_map_stops_it_short_of():
    lake = shapely.STRtree([shapely.box(-50, 130, 50, 300)])
    line = shapely.LineString([(6, -100), (6, 100)])
    assert brooks._on(line, lake, valley).coords[-1][1] > 130
    assert brooks._on(line, shapely.STRtree([shapely.box(-50, 230, 50, 300)]), valley) is line  # too far off to be sure
    assert brooks._on(shapely.LineString([(6, 100), (6, -100)]), shapely.STRtree([shapely.box(-50, -200, 50, -130)]), valley).coords[-1][1] == -100  # nor does it climb


def test_a_brook_down_a_hillside_runs_though_the_far_land_has_one_cell_of_it():
    """In Zion one hung level in the air, a hundred metres over its bed."""
    from datetime import datetime, timezone
    from types import SimpleNamespace as S

    from photocopy import water
    from photocopy.raster import Grid

    def lie(x, z):
        x, z = np.broadcast_arrays(np.asarray(x, float), np.asarray(z, float))
        return -.1 * z - np.exp(-((x - 16 - .28 * (z - 16)) / 4) ** 2)
    grids = [Grid(256, 256), Grid(2048, 256), Grid(16384, 1024)]
    brook = S(geom=shapely.LineString([(16 - .28 * 156, -140), (16 + .28 * 154, 170)]), name=None, props={"id": "b", "class": "stream"})
    w = S(grids=grids, ground=[lie(*g.centres()).astype(np.float32) for g in grids], origin_elevation=1500., height=lie, frame=S(lat=37.2, lon=-112.9), place={"cc": "US"}, climate=None, date=None,
          when=datetime(2025, 7, 9, 20, tzinfo=timezone.utc), note=lambda *a, **k: None, data=dict(covers=[None] * 3, scans=[None] * 3, near=dict(water=[brook]), mid=dict(water=[brook]), anchor=None))
    water.fill(w)
    wet = w.data["water_wet"][0]
    assert w.data["water"][0]["runs"] and wet.any()
    level = w.data["water_level"][0][wet]
    assert np.ptp(level) > 20 and np.abs(level - w.ground[0][wet]).max() < 3


def test_a_brook_that_dries_up_is_dry_down_in_the_canyon_before_it_is_up_on_the_rim():
    """Below Mather Point blue pools lay on the slope in June: whether the brook ran was asked of the weather on the rim, 350 m over it."""
    from datetime import datetime, timezone
    from types import SimpleNamespace as S

    from photocopy.raster import Grid
    grids = [Grid(256, 256), Grid(2048, 256), Grid(16384, 1024)]
    brook = S(geom=shapely.LineString([(6, -140), (6, 140)]), name=None, props={"id": "b", "class": "stream", "is_intermittent": True})
    for deep, runs in ((0, True), (350, False)):
        w = S(grids=grids, height=lambda x, z, deep=deep: valley(x, z) - deep, origin_elevation=2170., frame=S(lat=36.06, lon=-112.11), when=datetime(2026, 6, 20, 20, tzinfo=timezone.utc), credits={},
              data=dict(scans=[None] * 3, near=dict(water=[brook]), mid=dict(water=[])))
        assert bool(brooks.bodies(w, [], None, lambda f: True, 0.)) is runs
