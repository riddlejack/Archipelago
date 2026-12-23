"""Ships the map keeps among its buildings."""
import math

import numpy as np
import shapely

from photocopy import ships

HULL = shapely.Polygon([(0, 0), (12, -7), (60, -8), (96, 0), (60, 8), (12, 7)])


def test_known_by_name_and_shape():
    assert ships.afloat(dict(name="HMS Belfast"), HULL) and ships.afloat(dict(name="USS Midway Museum"), HULL) and ships.afloat(dict(name="S/S Klondike"), HULL)
    for name in ("SS Peter and Paul", "Msida Parish Church", "St Olave's House", "MSC Building"):
        assert not ships.afloat(dict(name=name), shapely.box(0, 0, 60, 14)), name
    assert not ships.afloat(dict(name="SS Peter and Paul", subtype="religious"), HULL)
    assert not ships.afloat(dict(name="HMS Victory House"), shapely.box(0, 0, 30, 20))


def test_stands_whole():
    for parts in ([], [(dict(height=7.0), HULL), (dict(height=14.0), shapely.box(30, -4, 50, 4)), (dict(height=30.0, roof_height=16.0, roof_shape="pyramidal"), shapely.Point(40, 0).buffer(1.6)), (dict(height=12.0, roof_height=3.0, roof_shape="skillion", roof_direction=90.0), shapely.box(70, -1, 72, 1))]):
        M = ships.raise_ship(dict(p=dict(name="USS Example"), g=HULL, parts=parts, at=2.0, colour=None))
        P = np.array(M.P)
        assert np.isfinite(P).all() and P[:, 1].min() < 1.0 and P[:, 1].max() > 12 and len(M.members) > 20
        assert max(m[4 + 1] for m in M.members) > 20 and math.isclose(np.linalg.norm(np.array(M.N), axis=1).max(), 1, abs_tol=1e-6)
