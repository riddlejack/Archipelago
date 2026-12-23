"""The masonry library: that every surface is whole, joins itself, and is not flat."""

import json
from pathlib import Path

import numpy as np
import pytest
from PIL import Image

from photocopy import library

PACK = library.surfaces("masonry")
HOME = library.HOME / "masonry"
read = lambda f: np.asarray(Image.open(HOME / f).convert("RGB"), np.float32)


def test_what_famous_walls_need_is_there():
    held = {k["id"] for k in PACK["kinds"]}
    assert {"brooklyn-granite", "cornish-granite", "granite-ashlar", "portland-stone", "travertine", "roman-stucco", "dry-stone", "brownstone"} <= held
    assert {p.name for p in HOME.glob("*.webp")} == {f for k in PACK["kinds"] for z in k["sizes"] for f in z["files"].values()}


@pytest.mark.parametrize("kind", PACK["kinds"], ids=lambda k: k["id"])
def test_a_surface_is_whole(kind):
    courses, block = kind["sizes"]
    assert 1.4 < courses["metres"] <= 4 and block["metres"] == 1
    assert sum(z["bytes"] for z in kind["sizes"]) < 1.6e6
    assert kind["for"] and all(.02 < q < .8 for q in kind["colour"])
    for z in kind["sizes"]:
        colour, relief = read(z["files"]["colour"]), read(z["files"]["relief"])
        assert colour.shape == (1024, 1024, 3) and relief.shape == (3072, 1024, 3)
        assert 0 < z["level"] < 1 and 0 < z["depth"] < z["metres"] / 4
        assert sum((HOME / f).stat().st_size for f in z["files"].values()) == z["bytes"]
        # shares of the usual colour are 1 on the whole, so `colour` is the true mean
        assert np.allclose(((colour / 127.5) ** 2).mean((0, 1)), 1, atol=.04)
        # it joins itself: the step over an edge is like the steps beside it, but for what the lossy picture adds there
        for a in (colour.mean(-1), colour.mean(-1).T, relief[2048:, :, 0], relief[2048:, :, 0].T):
            inside = np.abs(np.diff(a, axis=0)).mean(1)
            assert np.abs(a[0] - a[-1]).mean() < max(np.quantile(inside, .99) * 1.6, 4.5)


def test_courses_begin_where_the_joints_are():
    for kind in PACK["kinds"]:
        z = kind["sizes"][0]
        if "beds" not in z:
            continue
        assert z["beds"][0] == 0 and z["beds"] == sorted(z["beds"]) and z["beds"][-1] < z["metres"]
        deep = read(z["files"]["relief"])[2048:, :, 0].mean(1)[::-1]  # up the wall
        for y in z["beds"]:
            i = round(y / z["metres"] * 1024)
            assert np.take(deep, range(i - 4, i + 5), mode="wrap").min() < np.median(deep) - 4, (kind["id"], y)


def test_stones_differ_and_stand_out():
    """The old cut stone had a spread of brightness of 5 where photos have 33: the colour alone must bring a good part of it."""
    for ident, least in {"brooklyn-granite": 14, "cornish-granite": 14, "granite-ashlar": 10, "travertine": 7, "portland-stone": 6, "red-brick": 14}.items():
        z = next(k for k in PACK["kinds"] if k["id"] == ident)["sizes"][0]
        assert read(z["files"]["colour"]).mean(-1).std() > least, ident


def test_every_scan_is_credited_and_a_world_can_be_lent_one(tmp_path):
    credit = (Path(__file__).parents[1] / "CREDITS.md").read_text()
    for z in (z for k in PACK["kinds"] for z in k["sizes"] if "of" in z):
        assert all(f"polyhaven.com/a/{q}" in credit for q in z["of"].removeprefix("Poly Haven, ").split(", ")), z["of"]
    doc, size = library.lend_surfaces("masonry", ["travertine"], tmp_path)
    assert json.dumps(doc) and doc["list"][0]["sizes"][0]["beds"] and size == sum(f.stat().st_size for f in tmp_path.iterdir()) < 2e6
