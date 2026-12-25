"""What houses are faced with: the pack is whole, every wall finds something anywhere, and places get their own."""

import json
import re
from pathlib import Path

import numpy as np
import pytest
from PIL import Image

from photocopy import facades as fa
from photocopy import buildings, facing, houses, library, rooftops

PACK = library.surfaces(facing.PACK)


def test_the_pack_is_whole_and_ours():
    assert PACK["licence"].startswith("CC0") and len(PACK["kinds"]) > 40
    for q in PACK["kinds"]:
        for z in q["sizes"]:
            for part, tall in (("colour", 1), ("relief", 3)):
                im = Image.open(library.HOME / facing.PACK / z["files"][part])
                assert im.size == (1024, 1024 * tall), q["id"]
            assert .1 < z["metres"] < 5 and 0 < z["depth"] < .2 and 0 <= z["level"] <= 1, q["id"]


def test_colours_are_shares_of_the_usual_one():
    for q in ("brick-red-common", "roof-slate", "plaster-lime"):
        a = np.asarray(Image.open(library.HOME / facing.PACK / f"{q}.webp").convert("RGB"), float) / 255
        assert np.allclose((4 * a * a).mean((0, 1)), 1, atol=.06), q


@pytest.mark.parametrize("skin", [*facing.SKINS.values(), *facing.COVERS.values()])
@pytest.mark.parametrize("cc,year", [("", 1900), ("US", 1900), ("NP", 2005), ("FR", 1960), ("BR", 1800)])
def test_every_wall_finds_something_anywhere(skin, cc, year):
    assert facing.suited(skin, "nobody knows", cc, year)


@pytest.mark.parametrize("skin,family,cc,want", [
    ("brick", "london stock", "GB", "brick-london-stock"), ("brick", "tenement", "US", "brick-red-common"), ("brick", "postwar brick", "US", "brick-modern"), ("brick", "canal house", "NL", "brick-dutch"),
    ("ashlar", "haussmann", "FR", "stone-paris-limestone"), ("ashlar", "brownstone", "US", "stone-brownstone"), ("stucco", "italian stucco", "IT", "plaster-lime"), ("stucco", "cycladic", "GR", "plaster-whitewash"),
    ("tile", "italian stucco", "IT", "roof-pantile"), ("shingle", "us house", "US", "roof-asphalt-shingle"), ("shingle", "london stock", "GB", "roof-plain-tile"), ("seam", "tin roof house", "KE", "roof-corrugated")])
def test_places_get_their_own(skin, family, cc, want):
    assert facing.suited(skin, family, cc, fa.SINCE.get(family, facing.OLD))[0] == want


def test_the_viewer_knows_the_length_of_a_record():
    ts = (Path(__file__).parents[1] / "viewer/src/facade.ts").read_text(encoding="utf-8")
    assert int(re.search(r"FACTS = (\d+)", ts)[1]) == facing.BUILT + facing.EACH == buildings.FACTS + facing.EACH


def test_a_world_holds_what_its_houses_wear(tmp_path):
    class W:
        place, said = {"cc": "US"}, []
        data = {"faces": ["tenement", "brownstone", "postwar brick"], "buildings": dict(facts=np.zeros((3, facing.BUILT), np.float32), spans=[[f"b{i}", 0, 0, 20 * i, 0, 0, 20 * i + 15, 18, 12] for i in range(3)])}

        def note(self, *a):
            self.said.append(a)
    w, doc = W(), {}
    F = w.data["buildings"]["facts"]
    F[:, :3] = [(.27, .09, .05), (.2, .1, .07), (.36, .20, .13)]
    F[:, 3], F[:, 7], F[:, 50] = [fa.BRICK, fa.ASHLAR, fa.BRICK], fa.FELT, rooftops.FELT
    size = facing.dress(w, doc, tmp_path)
    ids = [q["id"] for q in doc["facing"]["list"]]
    assert {"brick-red-common", "stone-brownstone", "brick-modern", "roof-felt", "grit-clay", "grit-stone"} == set(ids)
    T = w.data["buildings"]["facts"]
    assert T.shape == (3, facing.BUILT + facing.EACH)
    assert [ids[int(k) - 1] for k in T[:, facing.BUILT]] == ["brick-red-common", "stone-brownstone", "brick-modern"]
    assert size == sum(f.stat().st_size for f in tmp_path.iterdir())
    assert json.dumps(doc) and w.said


def test_a_roof_somebody_has_seen_is_covered_as_they_say(tmp_path):
    told = {"house": "a", "roof": "#8a4a36", "covered": "roof-plain-tile", "laid": "stone-paris-limestone"}
    f = houses.dressed({"told": told}, fa.FAMILIES["civic"])
    assert facing.SKINS[f.roof_skin] == "shingle" and facing.SKINS[f.skin] == "ashlar" and f.roof == ("#8a4a36",) and f.roofed
    bare = houses.dressed({"told": {"covered": "roof-slate"}}, fa.FAMILIES["civic"])
    assert bare.roofed and max(fa.linear(bare.roof[0])) < .3  # no colour said: that of the material

    class W:
        place, note = {"cc": "US"}, lambda self, *a: None
        data = {"faces": ["civic"], "fronts": {"told": {"a": dict(told=told, laid=told["laid"], covered=told["covered"])}}, "buildings": dict(facts=np.zeros((1, facing.BUILT), np.float32), spans=[["a", 0, 0, 0, 0, 0, 15, 18, 12]])}
    w, doc = W(), {}
    w.data["buildings"]["facts"][0, [3, 7]] = f.skin, f.roof_skin
    facing.dress(w, doc, tmp_path)
    assert {"stone-paris-limestone", "roof-plain-tile"} < {q["id"] for q in doc["facing"]["list"]}


def test_a_brick_is_picked_by_its_colour():
    red, buff, white = (.27, .09, .05), (.55, .36, .13), (.45, .41, .35)
    assert [facing.suited("brick", "tenement", "US", 1890, c)[0] for c in (red, buff, white)] == ["brick-red-common", "brick-buff-face", "brick-white-face"]


def test_a_public_plaza_is_no_pub():
    """Prague's Old Town Square hung as a shop sign on the square itself, in four languages."""
    from photocopy.facades import shop_kind
    assert [shop_kind(c) for c in ("public_plaza", "public_fountain", "public_restroom", "arts_and_crafts_space")] == [None] * 4
    assert shop_kind("pub") == shop_kind("irish_pub") == shop_kind("bar") == 2 and shop_kind("day_spa") == 5 and shop_kind("coffee_shop") == 1 and shop_kind("laundromat") == 6


def test_a_gray_roof_is_no_clay():
    """British and alpine roofs all got the picture of red clay tiles, whose many reds became mint and violet on gray."""
    gray, brown = (.074, .076, .079), (.21, .036, .034)
    assert facing._flat(("roof-plain-tile", "roof-slate"), gray, "scots tenement", .5)[0] == "roof-slate"
    assert facing._flat(("roof-plain-tile", "roof-slate"), brown, "british semi", .5) == ("roof-plain-tile",)
    assert facing._flat(("roof-slate",), gray, "alpine timber", .2)[0] == "roof-wood-shingle"
    assert facing._flat(("roof-slate",), gray, "alpine timber", .9)[0] == "roof-slate"
