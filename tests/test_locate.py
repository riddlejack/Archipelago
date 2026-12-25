"""The search for a photo's street (locate/), without its networks: how an index is kept and how finds become spots."""

import json

import numpy as np
import pytest

from locate import index as ix


def _photos(n, seed=0):
    r = np.random.default_rng(seed)
    photos = [dict(id=f"{seed}-{i}", page="https://example.org", author="a", license="CC BY 2.0", lat=41.88 + i * 1e-3, lon=-87.63) for i in range(n)]
    d = r.normal(size=(n, 20, 128)).astype("f4")
    d /= np.linalg.norm(d, axis=2, keepdims=True)
    points = [dict(xy=r.uniform(0, 640, (20, 2)).astype("f4"), d=d[i], size=np.array([640, 480], "f4")) for i in range(n)]
    return photos, r.normal(size=(n, 64)).astype("f4"), points


def test_metres():
    assert ix.metres(np.array([41.88, -87.63]), np.array([41.881, -87.63])) == pytest.approx(111.2, abs=0.1)
    assert ix.metres(np.array([41.88, -87.63]), np.array([41.88, -87.629])) == pytest.approx(82.8, abs=0.1)


def test_kept_and_read_back(tmp_path):
    photos, prints, points = _photos(30)
    assert ix.save(tmp_path / "a", photos, prints, points, 16) == 30
    a = ix.Index(tmp_path / "a")
    p = a.points(3, 99)
    assert len(p["xy"]) == 16  # the best sixteen
    assert np.abs(p["xy"] - points[3]["xy"][:16]).max() < 1 / 32
    assert (p["d"] * points[3]["d"][:16]).sum(1).min() > 0.99
    assert a.like(prints[7]).argmax() == 7


def test_circles_and_left_out(tmp_path):
    photos, prints, points = _photos(30)
    ix.save(tmp_path / "a", photos, prints, points, 16)
    a = ix.Index(tmp_path / "a")
    s = a.like(prints[7], near=[(41.88, -87.63, 250), (41.9, -87.63, 50)])
    assert np.flatnonzero(s > -9).tolist() == [0, 1, 2, 20]
    assert a.like(prints[7], but=np.arange(30) == 7).argmax() != 7


def test_a_source_added(tmp_path):
    ix.save(tmp_path / "a", *_photos(30), 16)
    photos, prints, points = _photos(5, seed=1)
    photos[0]["id"] = "0-4"  # the same photo again, better placed
    assert ix.save(tmp_path / "a", photos, prints, points, 16, onto=tmp_path / "a") == 34
    a = ix.Index(tmp_path / "a")
    assert len(a.photos) == len(a.prints) == len(a.d) == len(a.count) == 34
    assert [p["id"] for p in json.loads((tmp_path / "a/photos.json").read_text())].count("0-4") == 1
    assert a.photos[a.like(prints[2]).argmax()]["id"] == "1-2"


def test_finds_side_by_side_are_one_spot():
    place = np.array([[41.88, -87.63], [41.8802, -87.63], [41.89, -87.63], [41.8801, -87.6301]])
    s = ix.spots(place, np.array([60, 60, 90, 5]), np.ones(4))  # one good find further off does not beat two together
    assert len(s) == 2 and sorted(s[0]["members"]) == [0, 1]
    assert ix.metres(s[0]["at"], np.array([41.8801, -87.63])) < 1
    assert ix.spots(place, np.zeros(4), np.array([0.2, 0.2, 0.3, 0.2]))  # nothing agrees: the most alike still say where
