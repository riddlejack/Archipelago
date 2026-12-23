"""The rock library, and which of its kinds a place is given."""

import json
from types import SimpleNamespace

import numpy as np
from PIL import Image

from photocopy import library, stones


def test_every_kind_is_whole():
    pack = library.surfaces("stone")
    assert [k["id"] for k in pack["kinds"]] and {k["id"] for k in pack["kinds"]} == set(stones.KINDS)
    for k in pack["kinds"]:
        metres = [z["metres"] for z in k["sizes"]]
        assert metres == sorted(metres, reverse=True) and metres[-1] < 1 < metres[0]
        for z in k["sizes"]:
            assert Image.open(library.HOME / "stone" / z["files"]["colour"]).size == (1024, 1024)
            relief = Image.open(library.HOME / "stone" / z["files"]["relief"])
            assert relief.size == (1024, 3072)
            assert 0 < z["level"] < 1 and 0 < z["depth"] < z["metres"] / 4


def test_whoever_scanned_it_is_thanked():
    said = (library.HOME.parents[1] / "CREDITS.md").read_text()
    for k in library.surfaces("stone")["kinds"]:
        for z in k["sizes"]:
            for name in z["of"].removeprefix("Poly Haven, ").split(", "):
                assert f"polyhaven.com/a/{name})" in said, name


def test_a_maps_words_find_their_kind():
    for words, kind in {"Half Dome Granodiorite": "granite", "Port Campbell Limestone": "limestone", "Coconino Sandstone": "sandstone", "Tertiary basic extrusive rocks, basalt": "basalt", "Dachstein limestone": "karst", "mica schist": "slate", "Zumaia flysch": "slate"}.items():
        assert stones.named(words) == kind, words
    assert stones.named("open water") is None


def test_colour_and_beds_tell_the_great_kinds_apart():
    assert stones.likely((.07, .065, .06), .3) == "basalt"
    assert stones.likely((.38, .20, .12), .9) == "sandstone"
    assert stones.likely((.40, .31, .19), .8) == "limestone"
    assert stones.likely((.34, .31, .28), .1) == "granite"


def test_a_world_with_cliffs_is_lent_its_rock(tmp_path):
    notes = []
    w = SimpleNamespace(data=dict(cliffs=[(None, None, np.full((50, 3), (.06, .06, .055), np.float32), None, None)], rock=SimpleNamespace(bedded=.2)), note=lambda *a: notes.append(a))
    doc = dict(cliffs=dict(tiles=[]))
    size = stones.lend(w, doc, tmp_path)
    assert doc["cliffs"]["kind"] == "basalt" == doc["materials"]["list"][0]["id"]
    assert size == sum(f.stat().st_size for f in tmp_path.iterdir()) < 4e6
    assert all((tmp_path / f).exists() for z in doc["materials"]["list"][0]["sizes"] for f in z["files"].values())
    assert notes[0][1] == "inferred" and json.dumps(doc)
    w.fact = lambda q: dict(kind="granite", sure=.95, source="a map") if q == "rock" else None
    doc = dict(cliffs=dict(tiles=[]))
    stones.lend(w, doc, tmp_path)
    assert doc["cliffs"]["kind"] == "granite" and notes[1][1] == "measured"
    assert stones.lend(w, {}, tmp_path) == 0
