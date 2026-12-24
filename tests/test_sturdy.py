"""One cut that fails does not cost a place."""
import numpy as np
import pytest
import shapely

from photocopy import build  # noqa: F401  (whatever builds a place has the sturdy doors)

BOW, BOX = shapely.Polygon([(0, 0), (4, 4), (4, 0), (0, 4)]), shapely.box(1, -1, 3, 5)


def test_an_outline_that_crosses_itself_is_cut_all_the_same():
    assert shapely.intersection.sturdy
    for cut in (lambda: shapely.intersection(BOW, BOX), lambda: BOW.intersection(BOX), lambda: BOW.difference(BOX), lambda: BOW.union(BOX), lambda: shapely.union_all([BOW, BOX, shapely.Point(9, 9)])):
        assert cut().is_valid and cut().area > 0
    many = shapely.intersection(BOW, np.array([BOX, shapely.box(8, 8, 9, 9), shapely.box(3.1, 1.5, 5, 2.5)]))
    assert many[0].area > 0 and many[1].is_empty and .8 < many[2].area < 1.0


def test_a_sound_cut_is_what_it_was():
    a, b = shapely.box(0, 0, 2, 2), shapely.box(1, 1, 3, 3)
    assert a.intersection(b).equals(shapely.box(1, 1, 2, 2)) and shapely.union_all([a, b]).area == 7
    line = shapely.LineString([(0, 0), (3, 3)])
    assert line.difference(b).length == pytest.approx(2**.5)


def test_only_the_library_s_own_refusal_is_tried_again():
    with pytest.raises(TypeError):
        shapely.intersection(1, 2)
