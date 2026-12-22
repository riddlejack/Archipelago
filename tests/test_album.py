"""Many photos, many places: what the command line reads, how an album is sorted, and what the globe is told."""

import argparse
import json
from datetime import datetime, timedelta
from types import SimpleNamespace

import pytest

from photocopy import atlas, photo
from photocopy.__main__ import _place


@pytest.mark.parametrize("text, want", [
    ("37.77602,-122.43385", (37.77602, -122.43385)),
    (" -33.8568 151.2153 ", (-33.8568, 151.2153)),
    ("43.7412° N, 110.8024° W", (43.7412, -110.8024)),
    ("33.8568S 151.2153E", (-33.8568, 151.2153)),
    ("https://www.google.com/maps/@46.5583,7.8921,15z", (46.5583, 7.8921)),
    ("https://www.google.com/maps/place/X/data=!3d46.5583!4d-7.8921", (46.5583, -7.8921)),
    ("0,0", (0, 0)),
])
def test_a_place_however_it_is_written(text, want):
    assert _place(text) == pytest.approx(want)


@pytest.mark.parametrize("text", ["Paris", "91,10", "10,181", "46.5", ""])
def test_what_is_not_a_place_is_said_to_be_none(text):
    with pytest.raises(argparse.ArgumentTypeError):
        _place(text)


def test_the_clock_there_on_that_day():
    assert photo.civil_offset(43.74, -110.56, datetime(2025, 8, 1, 12)) == timedelta(hours=-6)
    assert photo.civil_offset(43.74, -110.56, datetime(2025, 1, 1, 12)) == timedelta(hours=-7)
    assert photo.civil_offset(27.7, 85.3, datetime(2025, 8, 1, 12)) == timedelta(hours=5, minutes=45)


def test_an_album_sorts_into_places():
    at = lambda n, la, lo: SimpleNamespace(name=n, lat=la, lon=lo)
    m = 1 / 111195
    groups = atlas.sort([at("a", 46.0, 8.0), at("x", 60.0, 8.0), at("b", 46.0 + 200 * m, 8.0), at("c", 46.0 - 200 * m, 8.0), at("d", 46.0 + 900 * m, 8.0), at("y", 60.0, 8.0 + 500 * m)])
    assert sorted("".join(sorted(s.name for s in g)) for g in groups) == ["abc", "d", "xy"]  # 500 m of longitude at 60° north is 250 m on the ground
    # a long walk is not one place, however close each step is to the last
    walk = atlas.sort([at(i, 46.0 + i * 100 * m, 8.0) for i in range(30)])
    assert sum(map(len, walk)) == 30
    for g in walk:
        mid = sum(s.lat for s in g) / len(g)
        assert max(abs(s.lat - mid) for s in g) / m <= 331


def test_the_globe_knows_every_world(bundle):
    d = atlas.index(bundle.parent)
    (w,) = d["worlds"]
    assert w["path"] == f"worlds/{bundle.name}/" and w["title"] == "Testdorf" and w["place"] == "Testdorf, Valley, Nowhere"
    assert [r["half"] for r in w["ground"]] == sorted((r["half"] for r in w["ground"]), reverse=True)
    assert all((bundle / r["file"]).is_file() for r in w["ground"]) and (bundle / w["photos"][0]["thumb"]).is_file()
    p = w["photos"][0]
    assert abs(p["lat"] - w["lat"]) * 111195 == pytest.approx(1.8, abs=0.1)
    json.dumps(d)
