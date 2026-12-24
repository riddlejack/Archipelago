"""What somebody asked for by giving its very spot is what the first look shows (photocopy/views.py)."""

from datetime import datetime, timezone

import numpy as np
import pytest
import shapely

from photocopy import build, geo, raster, views
from photocopy.sources.overture import Feature


def feature(cls, geom, name, **p):
    return Feature(geom, {"class": cls, "names": {"primary": name}, **p})


@pytest.fixture
def square():
    """A square 80 m wide among houses 20 m high, with a fountain against its northern side."""
    g = raster.Grid(400, 800)
    X, Z = g.centres()
    w = build.World(frame=geo.Frame(41.9, 12.48), when=datetime(2026, 7, 9, 15, 0, tzinfo=timezone.utc), look=None, grids=[g])
    w.ground = [np.zeros(X.shape, np.float32)]
    w.top = [np.where((np.abs(X) < 40) & (np.abs(Z - 30) < 40), 0, 20).astype(np.float32)]
    w.data = {"near": {"infrastructure": [feature("fountain", shapely.box(-15, -9, 15, 5), "Fontana"), feature("artwork", shapely.Point(10, 12), "Nereid"), feature("bench", shapely.Point(0, 1), "Bench")]}}
    return w


def test_a_fountain_is_looked_at_from_its_square(square):
    [(_, x, z, yaw, up, _, name)] = views._thing(square, 380)
    assert name == "Fontana" and abs(x) < 40 and 12 < z < 70
    assert abs((yaw - np.degrees(np.arctan2(-x, z + 2)) + 180) % 360 - 180) < 3 and -10 < up < 30


def test_a_street_with_no_such_thing_has_none(square):
    square.data["near"]["infrastructure"] = square.data["near"]["infrastructure"][2:]
    assert views._thing(square, 380) == []


def test_a_palace_that_is_only_an_outline_on_the_map_is_as_high_as_it_stands(square):
    X, Z = square.grids[0].centres()
    square.ground = [np.where(Z < 0, 30, 0).astype(np.float32)]
    square.top = [np.where(np.abs(Z) < 20, 60, square.ground[0]).astype(np.float32)]
    assert views._above(square, shapely.box(-50, -20, 50, 20)) > 55


def test_a_relief_on_a_great_arch_is_part_of_the_arch(square):
    near = square.data["near"]
    near["infrastructure"] = near["infrastructure"][1:]  # the statue alone
    assert views._thing(square, 380)[0][-1] == "Nereid"
    near["building"] = [feature(None, shapely.box(-11, 0, 11, 20), "Arch")]
    assert views._thing(square, 380) == []


def _rim(square, far_wall):
    """A plain cut 120 m deep by a river 80 m wide, 60 m off to the north; without its far wall the water runs on as a sea."""
    square.grids.append(raster.Grid(8000, 1600))
    square.data["wet"], square.ground = {}, []
    for r, g in enumerate(square.grids):
        _, Z = g.centres()
        square.data["wet"][r] = (Z < -60) & ((Z > -140) | (not far_wall))
        square.ground.append(np.where((Z < -20) & ((Z > -180) | (not far_wall)), -120, 0).astype(np.float32))
    square.top = square.ground
    square.data["near"] = {"water": [feature("river", shapely.box(-400, -140, 400, -60), "Colorado River")]}
    at = 0.0, -18.0
    return [(*at, views._score(square, *at)[2])]


def test_from_the_rim_of_a_gorge_one_looks_down_at_its_river(square):
    [(v, _, _, yaw, up, _, name, down)] = views._gorges(square, _rim(square, True), 380)
    assert name == "Colorado River far below" and down and v > 3
    assert min(yaw, 360 - yaw) < 50 and up <= -9


def test_from_a_cliff_by_the_sea_one_looks_out(square):
    assert views._gorges(square, _rim(square, False), 380) == []


def test_a_windmill_is_known_by_its_name():
    from photocopy import landmarks
    assert {landmarks.told(n) for n in ("Nederwaard Molen No.2", "De Adriaan windmolen", "Moulin à vent de Moidrey", "Rose Hill Windmill")} == {"windmill"}
    assert landmarks.told("Museum") == "palace" and landmarks.told("Smolensk") is None and landmarks.told("Restaurant De Molen") is None


def test_a_chapel_inside_the_castle_is_no_reason_to_stand_in_its_yard(square):
    near = square.data["near"]
    chapel = feature("church", shapely.box(-10, -8, 10, 8), "Chapel", height=22)
    near.update(building=[chapel], infrastructure=[], place=[])
    stood = [(x, z, views._score(square, x, z)[2]) for x, z in ((0.0, 55.0), (-30.0, 50.0))]
    assert views._sights(square, stood, 380)[0][-1] == "Chapel"
    near["building"] += [feature("castle", shapely.box(-60, -40, 60, -20), "Castle"), feature("castle", shapely.box(-60, 72, 60, 90), "Castle")]
    assert views._sights(square, stood, 380) == []
