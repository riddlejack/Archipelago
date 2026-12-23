"""Kits for the website's drafts (photocopy/kits.py)."""
import json

from photocopy import kits, library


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
