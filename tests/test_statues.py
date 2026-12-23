from types import SimpleNamespace as NS

import numpy as np
import pytest
import shapely

from photocopy import buildings, towers


@pytest.mark.parametrize("name,who", [("Hachikō", "d"), ("忠犬ハチ公像", "d"), ("Greyfriars Bobby", "d"), ("Landseer Lions", "l"), ("Löwe", "l"), ("Reiterstandbild Friedrichs des Großen", "r"), ("Statue équestre de Louis XIV", "r"),
                                      ("St. Francis", "robed"), ("Statua della Madonna", "robed"), ("Abraham Lincoln", "m"), ("Sir Winston Churchill", "m"), (None, "m")])
def test_a_statue_is_of_whom_its_name_says(name, who):
    assert towers.of_whom({"name": name}) == who


@pytest.mark.parametrize("name", ["Hachikō", "Löwe", "Equestrian statue", "Abraham Lincoln", "St. Peter"])
def test_it_stands_on_its_plinth(name):
    M = buildings.Mesh()
    j = NS(tags={"name": name, "height": 4.0, "direction": 90.0}, poly=shapely.Point(0, 0).buffer(.6), ground=2.0, base=2.0, seed=4, near=True)
    towers.statue(j, M, None, np.random.default_rng(1))
    P = np.asarray(M.P)
    assert P[:, 1].max() == pytest.approx(6.0, abs=.25) and np.abs(P[:, [0, 2]]).max() < 5
    assert np.isfinite(np.asarray(M.N)).all()
