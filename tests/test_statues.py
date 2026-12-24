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


def test_the_arms_of_a_colonnade_carry_its_figures_on():
    from photocopy import landmarks
    posts = [({"height": 14.0}, shapely.Point(x, z).buffer(.8)) for x in range(2, 60, 4) for z in (2, 18)]
    row = ({"name": "Colonnade", "class": "civic", "height": 17.0, "parts": posts}, shapely.box(0, 0, 60, 20))
    arm = ({"height": 17.0}, shapely.box(-110, 4, 0, 16))
    house = ({"height": 17.0, "class": "house"}, shapely.box(0, -12, 12, 0))
    opposite = ({"name": "Colonnade", "class": "civic", "height": 17.0, "parts": posts}, shapely.box(0, 100, 60, 120))
    out = {0: {"what": "palace"}, 3: {"what": "palace"}}
    landmarks._arms([row, arm, house, opposite], [0, 1, 2, 3], out)
    assert sorted(out) == [0, 1, 3] and np.allclose(out[1]["arm"], (0, 1), atol=.01)
    assert landmarks.look("palace", {**arm[0], **out[1]}, "italy", 1900, 3, "IT", 41.9)[0].statues


def test_saints_the_map_knows_stand_on_the_parapet_in_one_stone(monkeypatch):
    from photocopy import landmarks, spans, things
    from photocopy.raster import Grid
    from photocopy.sources.overture import Feature
    for m in ("paifang", "gates"):
        monkeypatch.setattr(getattr(landmarks, m), "find", lambda *a: [])
    for m in (*(getattr(landmarks, m) for m in ("stairs", "quays", "drywall", "fences", "embank")), spans):
        monkeypatch.setattr(m, "things", lambda *a: [])
    monkeypatch.setattr(things, "over", lambda w: [])
    roof = shapely.box(-20, -4, 20, 4)
    saint = lambda x: Feature(shapely.Point(x, 3.9), {"class": "artwork", "id": str(x), "source_tags": {"artwork_type": "statue", "height": "22", "min_height": "17", "direction": "180"}})
    w = NS(place={"cc": "IT"}, grids=[Grid(128., 256)], origin_elevation=0., data=dict(near=dict(infrastructure=[saint(x) for x in (-15, -5, 5, 15)], segment=[], building=[])))
    raw = [({"id": "arm"}, roof, True, None)]
    for _ in range(2):  # and again when the houses are stood up anew
        out = landmarks.things(w, raw)
        assert len(out) == 4 and len(raw[0][0]["saints"]) == 4
        for t in out:
            assert roof.contains(t.poly) and t.props["company"] == 4 and "row" not in t.props and "host" not in t.props
