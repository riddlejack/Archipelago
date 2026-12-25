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
