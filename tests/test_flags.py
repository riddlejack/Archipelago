"""Flags: which buildings fly one, whose, and where a told one stands."""
from datetime import datetime, timezone
from types import SimpleNamespace as N

import numpy as np
import pytest
import shapely

from photocopy import earth, flags, kit, things


def town(cc="US", rc="US-IN", year=2026, tall=9.0, **props):
    """A public building 24 m wide whose front is 20 m north of a street that runs east."""
    house = N(geom=shapely.box(-12, -40, 12, -20), name=props.pop("name", None), props=props)
    street = N(geom=shapely.LineString([(-100, 0), (100, 0)]), name="", props={"subtype": "road", "class": "residential"})
    over = lambda x, z: shapely.contains_xy(house.geom, np.atleast_1d(x), np.atleast_1d(z))
    w = N(data={"near": {"building": [house], "segment": [street]}, "touches": []}, place={"cc": cc, "rc": rc}, when=datetime(year, 5, 1, tzinfo=timezone.utc), notes=[],
          grids=[N(contains=lambda x, z, m: True)], height=lambda x, z, what="ground": np.where(over(x, z), tall, 0.) if what == "top" else np.zeros(np.atleast_1d(x).shape))
    w.note = lambda *a: w.notes.append(a)
    return w


def test_a_post_office_has_a_pole_before_its_door_and_the_receipt_says_it_is_made_up():
    w = town(**{"class": "post_office"})
    (x, y, z, dx, dy, dz, tall, wide, whose), = flags.flown(w)
    assert whose == "us" and (dx, dy, dz) == (0, 1, 0) and abs(y - tall) < 1e-6 and -20 < z < -9 and w.notes[0][1] == "invented"


def test_a_hall_flies_its_state_or_the_union_too_and_a_high_one_from_its_roof():
    high = flags.flown(town(tall=20.0, **{"class": "government"}))
    assert [q[8] for q in high] == ["us", "us-in"] and all(q[1] == 27.5 and q[2] < -20 for q in high)
    wall = flags.flown(town("FR", "FR-75", name="Mairie du 5e"))
    assert [q[8] for q in wall] == ["fr", "eu"] and all(q[5] > .5 and q[4] > .5 for q in wall) or [q[4] for q in wall] == [1, 1]


def test_no_flag_on_a_house_nor_in_a_year_whose_flags_are_not_known():
    assert not flags.flown(town(**{"class": "house"})) and not flags.flown(town(year=1920, **{"class": "post_office"})) and not flags.flown(town("GB", "GB-ENG", **{"class": "school"}))


def test_a_told_flag_stands_and_leans_where_its_part_says():
    part = {"is": "flag", "of": "metal", "colour": "#d9d9d4", "whose": "us-ca", "tall": 4, "at": [2, 10, 3], "tilt": 90 - 1}
    w = N(place={"cc": "US", "rc": "US-CA"}, data={"touches": [{"thing": "A hall", "at": "41.0,-87.0", "turn": 90, "why": "", "parts": [part]}]}, frame=N(xz=lambda a, b: (100.0, 50.0)),
          grids=[N(contains=lambda x, z, m: True)], height=lambda x, z: [7.0])
    (x, y, z, dx, dy, dz, tall, wide, whose), = things.flags(w)
    assert np.allclose([dx, dz], [-1, 0], atol=.01) and np.allclose([x, y, z], [100 - 3 - 4, 17, 52], atol=.1) and whose == "us-ca" and wide > .9
    w.place = {"cc": "FR", "rc": "FR-75"}
    assert not things.flags(w)  # another country's: left out, and whoever sent it is told
    w.when, w.frame = datetime(2026, 5, 1, tzinfo=timezone.utc), N(xz=w.frame.xz, lat=48.8, lon=2.3)
    w.grids = w.grids * 2
    things.stand(w, kit.Kit())
    assert len(w.data["touches_wrong"]) == 1 and "does not belong here" in w.data["touches_wrong"][0]
    for wrong in ({"whose": "atlantis"}, {"times": {"n": 2, "step": [1, 0, 0]}}):
        with pytest.raises(earth.No):
            things.check([{**part, **wrong}])
