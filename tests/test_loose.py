"""The pack of loose ground: scree, gravel, river stones, shingle, sand, cracked earth, black sand."""

import numpy as np
import pytest
from PIL import Image

from photocopy import library

PACK = library.surfaces("loose")
SIZES = [(k["id"], i) for k in PACK["kinds"] for i in range(len(k["sizes"]))]
WANTED = {"scree", "gravel", "river-stones", "pebble-beach", "sand", "trodden-sand", "wet-sand", "desert-ground", "lava-gravel"}


def pictures(ident, i):
    z = next(k for k in PACK["kinds"] if k["id"] == ident)["sizes"][i]
    return z, *(Image.open(library.HOME / "loose" / z["files"][f]) for f in ("colour", "relief"))


def test_every_ground_is_whole():
    assert {k["id"] for k in PACK["kinds"]} == WANTED and PACK["licence"] == "CC0 1.0"
    for k in PACK["kinds"]:
        metres = [z["metres"] for z in k["sizes"]]
        assert metres == sorted(metres, reverse=True) and 3.9 < metres[0] <= 6 and metres[-1] <= .7
        assert k["follows"] in ("rock", "own") and k["for"] and all(0 < q < .5 for q in k["colour"])
        assert all(z["of"].startswith("Poly Haven, ") for z in k["sizes"])
    by = {k["id"]: k for k in PACK["kinds"]}
    assert max(by["lava-gravel"]["colour"]) < .06 < by["wet-sand"]["colour"][1] < by["sand"]["colour"][1]
    assert not by["sand"]["turns"] and by["scree"]["follows"] == "rock"


@pytest.mark.parametrize("ident,i", SIZES)
def test_a_square_joins_itself_and_shows_no_stain(ident, i):
    z, colour, relief = pictures(ident, i)
    assert colour.size == (1024, 1024) and relief.size == (1024, 3072)
    assert 0 < z["level"] < 1 and 0 < z["depth"] < z["metres"] / 8
    share = (np.asarray(colour.convert("RGB")).astype(float) / 255) ** 2 * 4
    assert np.allclose(share.mean((0, 1)), 1, atol=.04)  # its usual colour is its mean one
    broad = share.mean(2).reshape(4, 256, 4, 256).mean((1, 3))
    assert broad.std() < (.06, .12, .2)[i]  # or one would see from afar how it repeats; in the finest a sixteenth is hardly more than one stone
    height = np.asarray(relief.convert("L")).reshape(3, 1024, 1024)[2].astype(float)
    for a, bled in ((share.mean(2), .1), (height, 4)):  # the relief's three pictures lie under one another, and webp lets each run a little into the next
        for b in (a, a.T):
            step = np.abs(np.diff(b, axis=0)).mean(1)
            assert np.abs(b[0] - b[-1]).mean() < step.mean() + 6 * step.std() + bled


def test_a_world_is_lent_it_with_whose_colour_it_takes(tmp_path):
    lent, size = library.lend_surfaces("loose", ["sand", "scree"], tmp_path)
    assert {q["id"]: q["follows"] for q in lent["list"]} == {"sand": "own", "scree": "rock"}
    assert size == sum(f.stat().st_size for f in tmp_path.iterdir()) < 9e6
    assert "follows" not in library.lend_surfaces("stone", ["granite"], tmp_path)[0]["list"][0]
