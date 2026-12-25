"""The monasteries of Greece's mainland (cloister.py): one outline round a court becomes wings, each of its own height."""
from types import SimpleNamespace as NS

import numpy as np
import shapely

from photocopy import cloister, facades as fa, landmarks


class W:
    def __init__(self, cc="GR", lat=39.72, lon=21.63):
        self.place, self.frame, self.said = {"cc": cc}, NS(lat=lat, lon=lon), []

    def height(self, x, z, *_):
        x = np.atleast_1d(np.asarray(x, float))
        return np.where(x > 28, 30 - 3 * (x - 28), 30.0)  # a rock, level on top, that breaks off in the east

    def note(self, *a):
        self.said.append(a)


def house():
    court = shapely.box(0, 0, 40, 34).difference(shapely.box(9, 9, 26, 40))
    return [({"id": "m", "class": "monastery", "subtype": "religious"}, court, True), ({"id": "c", "class": "church"}, shapely.box(12, 14, 22, 28), True),
            ({"id": "n", "class": None}, shapely.box(-9, 0, -.5, 8), True), ({"id": "far", "class": "house"}, shapely.box(90, 0, 99, 8), True)]


def test_one_outline_becomes_wings():
    w, raw = W(), house()
    whole = shapely.union_all([raw[0][1], raw[2][1]])
    assert cloister.mark(w, raw) == 2 and w.said
    wings = [r for r in raw if r[0].get("monastic")]
    assert len(wings) >= 5 and sum(r[0]["id"] == "m" for r in wings) == 1 and len({r[0]["id"] for r in raw}) == len(raw)
    assert abs(shapely.union_all([r[1] for r in wings]).symmetric_difference(whole).area) < .03 * whole.area
    assert len({r[0]["height"] for r in wings}) > 2, "no two wings were built at once"
    assert all(r[0]["stands"] >= 22.9 for r in wings), "over the edge there is more wall, not a lower roof"
    assert next(r for r in raw if r[0]["id"] == "c")[0]["cloister"] and next(r for r in raw if r[0]["id"] == "far")[0] == {"id": "far", "class": "house"}
    f = fa.choose(wings[0][0], 7.0, 100.0, "greece", np.random.default_rng(1), .5, True, False, 2026)
    assert f.name == "greek cloister" and f.skin == fa.RUBBLE and f.roof_skin == fa.TILE


def test_only_on_the_mainland():
    for w in (W("IT", 43.7, 11.3), W("GR", 37.0, 25.4), W("GR", 36.4, 25.4)):
        raw = house()
        assert cloister.mark(w, raw) == 0 and len(raw) == 4
