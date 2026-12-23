"""The rock library, and which of its kinds a place is given."""

import json
from types import SimpleNamespace

import numpy as np
from PIL import Image

from photocopy import dossier, library, stones
from photocopy.almanac import rock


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


def place(lat, lon, colour, bedded, notes, **told):
    known = rock.at(lat, lon)
    facts = {"rock": dossier.Fact(value=next(iter(known["kinds"])), how="counted", sure=known["sure"], source="GLiM", shares=known["kinds"])} | told
    return SimpleNamespace(note=lambda *a: notes.append(a), fact=facts.get, data=dict(cliffs=[(None, None, np.full((50, 3), colour, np.float32), None, None)], rock=SimpleNamespace(bedded=bedded)))


def test_map_colour_and_beds_together_tell_the_rock(monkeypatch):
    monkeypatch.setattr(rock, "named", lambda *a: [])  # the world map alone
    for kind, *seen in (("granite", 37.7325, -119.6365, (.235, .231, .216), 0), ("limestone", -38.6656, 143.105, (.275, .202, .114), .4), ("karst", 47.56, 13.65, (.30, .30, .28), .2),
                        ("gneiss", 67.9324, 13.088, (.168, .144, .093), 0), ("basalt", 63.529, -19.513, (.133, .162, .133), .7)):
        assert stones.choose(place(*seen, []))[0] == kind


def test_a_wall_hardly_seen_has_its_rocks_colour(monkeypatch):
    monkeypatch.setattr(rock, "named", lambda *a: [])
    assert max(stones.usual(place(63.529, -19.513, (.2, .2, .19), .6, []), (.2, .2, .19), .6)) < .14


def test_a_world_with_cliffs_is_lent_its_rock(tmp_path, monkeypatch):
    monkeypatch.setattr(rock, "named", lambda *a: [])
    notes = []
    w, doc = place(63.529, -19.513, (.06, .06, .055), .2, notes), dict(cliffs=dict(tiles=[]))
    size = stones.lend(w, doc, tmp_path)
    assert doc["cliffs"]["kind"] == "basalt" == doc["materials"]["list"][0]["id"]
    assert size == sum(f.stat().st_size for f in tmp_path.iterdir()) < 4e6
    assert all((tmp_path / f).exists() for z in doc["materials"]["list"][0]["sizes"] for f in z["files"].values())
    assert notes[0][1] == "inferred" and json.dumps(doc)
    w, doc = place(44.1, 9.73, (.14, .14, .14), .2, notes, rock=dossier.Fact(value="slate", how="told", sure=.95, source="a map")), dict(cliffs=dict(tiles=[]))
    stones.lend(w, doc, tmp_path)
    assert doc["cliffs"]["kind"] == "slate" and notes[1][1] == "surveyed"
    assert stones.lend(w, {}, tmp_path) == 0
