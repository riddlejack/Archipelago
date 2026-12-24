"""Bagan's temples: a hall of bare brick, terraces, and a tower or a bell on them."""
from types import SimpleNamespace as NS

import numpy as np
import pytest
import shapely

from photocopy import bagan, landmarks
from photocopy import facades as fa


def _world(lon=94.86):
    return NS(place={"cc": "MM"}, frame=NS(lat=21.172, lon=lon), note=lambda *a, **k: None)


def _raised(p, poly, near=True):
    from photocopy.buildings import Job, build_one
    raw = [(p, poly, near)]
    assert bagan.mark(_world(), raw) == 1
    p = raw[0][0]
    kin, f = landmarks.look("temple", p, "se_asia", poly.area, 7, "MM", 21.0)
    return p, build_one(Job(poly, 0., 0., p["height"], 0, None, None, fa.settle(f, 7), 7, near, {**p, "look": kin}))


@pytest.mark.parametrize("name,side", [("Sulamani Temple", 26.0), ("Stupa 812", 6.0), ("", 9.0)])
def test_a_temple_goes_up_in_steps_to_a_thin_tip(name, side):
    p, made = _raised({"id": "x", "name": name, "class": "temple"}, shapely.box(-side / 2, -side / 2, side / 2, side / 2))
    P = np.asarray(made[0], float)
    top = P[:, 1].max()
    assert abs(top - p["height"]) < .5 and .9 * side < top < 2 * side
    wide = [np.abs(P[(P[:, 1] > a * top) & (P[:, 1] <= (a + .15) * top)][:, [0, 2]]).max() for a in (.0, .5, .84)]
    assert wide[0] > 1.4 * wide[1] and wide[1] > 2.2 * wide[2]
    assert p["eastern"]["bagan"] == ("bell" if "Stupa" in name else p["eastern"]["bagan"] if not name else "bud")


def test_far_ones_cost_little():
    near, far = (len(np.asarray(_raised({"id": "x", "name": "Sulamani Temple", "class": "temple"}, shapely.box(-13, -13, 13, 13), n)[1][0])) for n in (True, False))
    assert far < 900 and far < near / 4


def test_only_there_and_only_holy_ones():
    house, box = {"id": "h", "name": "Bagan Hotel", "class": "hotel"}, shapely.box(0, 0, 12, 12)
    assert bagan.mark(_world(), [(house, box, True)]) == 0
    assert bagan.mark(_world(96.1), [({"id": "x", "class": "temple"}, box, True)]) == 0  # Yangon's are gilded and otherwise built
