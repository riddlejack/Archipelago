"""The kits behind the website's drafts: where one is made, and which one a spot is given."""
import json

import numpy as np

from photocopy import kits, library


def test_places_have_names_of_their_own():
    p = kits.places()
    assert len({q[0] for q in p}) == len(p) > 300
    assert all(-90 < la < 90 and -180 <= lo <= 180 and k in ("city", "town", "suburb", "country", "wild") for _, la, lo, k in p)


def test_the_cyclades_are_told_from_the_rest_of_greece():
    assert kits._habit("GR", None, 36.46, 25.38)[0] == "cyclades"
    assert kits._habit("GR", None, 35.24, 24.81)[0] == kits._habit("GR", None, 37.98, 23.73)[0] == "greece"


def test_find_reads_a_row_of_runs():
    doc = dict(kits=["a", "b"], cells=dict(step=90, north=90, west=-180, rows=[[0, 1, 1, 3], [1, 4]]))
    assert kits.find(doc, 45, -100) == "a"
    assert kits.find(doc, 45, 10) == "b"
    assert kits.find(doc, -45, -100) == "b"


def test_a_tall_block_does_not_say_how_common_it_is():
    import numpy as np
    q = dict(where="centre", use="house", family="old", roof="flat", area=80)
    few = kits._few([q | dict(tall=False)] * 8 + [q | dict(family="grand", tall=True)] * 5, 4, np.random.default_rng(1))
    share = {f: sum(k["share"] for k in few if k["family"] == f) for f in ("old", "grand")}
    assert abs(share["old"] - 8 / 9) < 1e-6 and abs(share["grand"] - 1 / 9) < 1e-6
    assert "tall" not in few[0]


def test_an_island_of_cubes_has_no_third_floor():
    house = lambda floors, share, use="house": dict(where="street", use=use, family="cyclades", floors=floors, share=share)
    held = [house(1, .1) for _ in range(4)] + [house(2, .1) for _ in range(3)] + [house(3, .1) for _ in range(2)] + [house(3, .1, "church")]
    out = kits._low([dict(q) for q in held])
    assert max(q["floors"] for q in out if q["use"] == "house") == 2 and len(out) == 8
    assert abs(sum(q["share"] for q in out) - 1) < 1e-9
    assert kits._low(held[5:]) == held[5:]  # too few would be left


def _kit(out):
    (out / "kits").mkdir(parents=True)
    (out / "lib").mkdir()
    for f in ("tree_washingtonia-robusta.gzb", "tree_washingtonia-robusta.webp", "build_pave-asphalt.webp"):
        (out / "lib" / f).write_bytes(b"of last week")
    row = {"id": "washingtonia-robusta", "name": "a palm", "sprays": 1, "files": {"shape": "tree_washingtonia-robusta.gzb"}}
    asphalt = {"id": "pave-asphalt", "sizes": [{"metres": 99, "files": {"colour": "build_pave-asphalt.webp"}}]}
    kit = {"id": "somewhere", "doc": {}, "trees": {"library": [row], "kinds": []}, "paving": {"skins": {"list": [asphalt]}}}
    (out / "kits/somewhere.json").write_text(json.dumps(kit))
    (out / "kits/index.json").write_text(json.dumps({"kits": [], "lib": "old"}))


def test_a_kit_gets_the_library_of_today(tmp_path):
    _kit(tmp_path)
    assert kits.main(["renew", "--out", str(tmp_path)]) == 0
    kit, asked = json.loads((tmp_path / "kits/somewhere.json").read_text()), json.loads((tmp_path / "kits/index.json").read_text())
    assert (tmp_path / "lib/tree_washingtonia-robusta.gzb").read_bytes() == library.files("washingtonia-robusta")["shape"].read_bytes()
    assert (tmp_path / "lib/build_pave-asphalt.webp").read_bytes() == (library.HOME / "build/pave-asphalt.webp").read_bytes()
    assert kit["trees"]["library"][0]["sprays"] == library.assets()["washingtonia-robusta"]["sprays"]
    assert kit["paving"]["skins"]["list"][0]["sizes"][0]["metres"] < 99
    assert asked["lib"] == kits.stamp(tmp_path) != "old"


def test_a_city_drives_as_the_city_whose_ward_it_is_named_after():
    from photocopy import traffic_tables
    said = lambda cc, rc: dict(bodies=dict(traffic_tables.traffic(cc, rc).bodies), busy=1)
    london = dict(id="gb-london", kind="city", cc="GB", rc="GB-ENG", doc=dict(traffic=said("GB", "GB-ENG")))
    kits._drive(london)
    assert london["doc"]["traffic"]["busy"] == 1.9 and london["doc"]["traffic"]["bodies"]["bus"] > said("GB", "GB-ENG")["bodies"]["bus"]
    # and a town that has its kit from there, but lies far from it, drives as the country does
    assert london["beyond"]["busy"] == 1 and london["beyond"]["bodies"] == said("GB", "GB-ENG")["bodies"]
    village = dict(london, kind="country", doc=dict(traffic=said("GB", "GB-ENG")))
    kits._drive(village)
    assert village["doc"]["traffic"]["busy"] == 1


def test_old_towns_come_before_the_country_round_them():
    table = dict(step=90, north=90, west=-180, rows=[[0, 4], [0, 4]])
    doc = dict(kits=[dict(id="in-delhi"), dict(id="in-jaipur")], old=[[1, 26.92, 75.82, 3.2]], cells=table, city=table)
    assert kits.find(doc, 26.93, 75.83, "city")["id"] == "in-jaipur"
    assert kits.find(doc, 26.93, 75.83)["id"] == "in-delhi"  # what grows there is the country's
    assert kits.find(doc, 27.2, 75.83, "city")["id"] == "in-delhi"


def test_an_old_town_has_its_houses_and_a_kit():
    from photocopy import facades, oldtowns, vernacular
    made = {q[0] for q in kits.places()} | {q[0] for q in kits.old_towns()}
    for q in oldtowns.TOWNS:
        assert q.kit in made and all(km > 0 for *_, km in q.spots), q.kit
        if q.name:
            la, lo, _ = q.spots[0]
            home = vernacular.local(dict(cc=q.kit[:2].upper()), la, lo)
            assert home.name == q.name and all(n in facades.FAMILIES for n, _ in (*home.low, *home.high)), q.kit
        else:
            assert q.kit in {p[0] for p in kits.places()} or q.kit in ("tz-zanzibar", "it-burano"), q.kit


def test_halves_are_made_once_and_only_of_large_pictures(tmp_path):
    from PIL import Image
    lib = tmp_path / "lib"
    lib.mkdir()
    rng = np.random.default_rng(1)
    Image.fromarray(rng.integers(0, 255, (512, 256, 3), np.uint8)).save(lib / "stone_a.webp", quality=95)
    Image.new("RGB", (64, 64)).save(lib / "brush_b.webp")
    assert kits.halves(tmp_path) == {"whole": ["brush_b.webp"]}
    small = tmp_path / "half" / "stone_a.webp"
    assert Image.open(small).size == (128, 256)
    made = small.stat().st_mtime_ns
    (lib / "brush_b.webp").unlink()
    assert kits.halves(tmp_path) == {"whole": []} and small.stat().st_mtime_ns == made
    (lib / "stone_a.webp").unlink()
    kits.halves(tmp_path)
    assert not small.exists()


def test_pines_and_spruces_stand_in_gardens_and_not_in_a_pavement():
    lib = [{"look": "pine", "latin": "Pinus sylvestris"}, {"look": "lime", "latin": "Tilia cordata"}, {"look": "pine", "latin": "Pinus thunbergii"}]
    kinds = [dict(kind=64 + i, where=w, share=s) for i, w, s in ((0, "street", .2), (1, "street", .7), (2, "street", .1), (0, "garden", 1.0))]
    kit = {"trees": {"library": lib, "kinds": kinds}}
    kits._pits(kit)
    assert [(k["kind"], k["where"]) for k in kit["trees"]["kinds"]] == [(65, "street"), (66, "street"), (64, "garden")]
    # where nothing else is planted they stay
    only = {"trees": {"library": lib, "kinds": [dict(kind=64, where="street", share=1.0)]}}
    kits._pits(only)
    assert len(only["trees"]["kinds"]) == 1


def test_a_street_has_the_trees_that_were_counted_there(tmp_path):
    def kit(*at, kind="city"):
        lib = [dict(library.assets()[i], id=i) for i in ("quercus-ilex", "olea-europaea")]
        kinds = [dict(kind=64, where="street", share=1.0, colour=[70, 80, 50]), dict(kind=65, where="garden", share=1.0)]
        return {"at": list(at), "kind": kind, "trees": {"library": lib, "kinds": kinds}}

    meknes = kit(33.895, -5.544)
    assert kits._counted(meknes, tmp_path)
    own = meknes["trees"]["library"]
    street = {own[k["kind"] - 64]["id"]: k["share"] for k in meknes["trees"]["kinds"] if k["where"] == "street"}
    assert max(street, key=street.get) == "citrus-aurantium" and "quercus-ilex" not in street and abs(sum(street.values()) - 1) < .01
    assert [own[k["kind"] - 64]["id"] for k in meknes["trees"]["kinds"] if k["where"] == "garden"] == ["olea-europaea"]
    assert all((tmp_path / f).is_file() for t in own for f in t["files"].values())
    assert not kits._counted(meknes, tmp_path)  # once is enough
    # nobody has counted there, and the country has no streets of trees
    assert not kits._counted(kit(33.0, -4.0), tmp_path) and not kits._counted(kit(33.895, -5.544, kind="country"), tmp_path)


def test_a_small_american_town_has_a_main_street_of_shops():
    """Wall to wall, of brick; the same village anywhere else has only its houses along the road."""
    shops = lambda main: [f for f in kits.Town("country", np.random.default_rng(3), main).lay()["building"] if f.props["class"] == "retail"]
    assert len(shops(True)) > 8 and not shops(False)


def test_a_fair_day_is_dry_in_the_desert_and_steams_in_the_monsoon():
    from photocopy.kitsky import fair
    phoenix, mumbai, bergen = fair(33.45, -112.07, 340, 7), fair(19.08, 72.88, 10, 7), fair(60.39, 5.32, 10, 7)
    assert phoenix["rh"] < 35 < mumbai["rh"] and phoenix["low"] < mumbai["low"]
    assert phoenix["base"] > 2000 > bergen["base"]
    assert all(k["low"] <= 24 and k["mid"] <= 12 and k["high"] <= 32 for k in (phoenix, mumbai, bergen))


def test_a_church_without_a_row_of_windows_is_still_a_church():
    from shapely.geometry import box

    from photocopy import buildings as B
    f = np.zeros(40, np.float32)
    f[32], f[33] = 2, 20
    row = kits._stood(box(0, 0, 11, 32), f)
    assert row.shape == (1, B.ROW) and row[0, 1] == 32 and row[0, 4] == 9 and row[0, 5] == 1  # one tall storey, no floors
    assert kits._side(row, B.FRONT) == [B.FRONT, -1, 0, 0, 0] and np.allclose(np.hypot(*row[0, 14:16]), 1)
