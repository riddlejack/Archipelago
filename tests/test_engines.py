"""A place taken to other programs: each project has all its script asks for, and nobody's secrets."""

import json
import pickle
import re
import struct
from pathlib import Path

import numpy as np
import pytest

from photocopy import engines, export, gltf


def opened(path):
    raw = path.read_bytes()
    n = struct.unpack("<I", raw[12:16])[0]
    return json.loads(raw[20:20 + n]), raw[28 + n:]


def unmeasured(text):
    """Without its lists of plain numbers: among a million corners one may well lie 46.612 m away. Whatever has a name or stands in words is left."""
    return re.sub(r"\[[\d\s(),.e+-]*\]", "[]", text)


@pytest.fixture(scope="module")
def plainly(bundle):
    """The valley without the viewer's look, which needs a browser; made anew for each, since some change it."""
    raw = pickle.dumps(gltf.made(bundle, "coarse", detail=.25, look=False))
    return lambda *a, **k: pickle.loads(raw)


@pytest.fixture(scope="module", params=export.PROJECTS)
def project(request, bundle, plainly, tmp_path_factory):
    out = tmp_path_factory.mktemp("projects") / request.param
    with pytest.MonkeyPatch.context() as m:
        m.setattr(gltf, "made", plainly)
        export.run(bundle, out, request.param)
        (out / "mine.txt").write_text("somebody's own")
        kept = out / "place.tscn"
        if kept.exists():
            kept.write_text(kept.read_text() + "; somebody's own\n")
        export.run(bundle, out, request.param)  # again, over it
    return request.param, out


def test_a_project_has_what_its_script_asks_for(project, bundle):
    which, out = project
    said = "".join(p.read_text(encoding="utf-8") for p in out.rglob("*") if p.suffix in (".gd", ".cs", ".py", ".tscn"))
    for f in ("place.glb", "place.json", "sky.hdr"):
        assert (out / f).is_file() and (f in said or which == "unreal")
    facts = json.loads((out / "place.json").read_text(encoding="utf-8"))
    assert facts["photos"] == len(list(out.glob("photo-*.jpg"))) > 0
    # every number a script reads out of place.json is there
    first = facts["stands"][0]
    assert {"name", "at", "yaw", "pitch", "roll", "vfov", "shift", "width", "height", "photo", "ahead", "above"} <= set(first)
    assert np.dot(first["ahead"], first["above"]) == pytest.approx(0, abs=1e-4)
    readme = (out / "README.md").read_text(encoding="utf-8")
    assert "{" not in readme and "Overture" in readme
    doc, _ = opened(out / "place.glb")
    assert {"Buildings", "Water", "Sun"} <= {n["name"] for n in doc["nodes"]}


def test_a_project_made_again_leaves_what_is_somebodys_own(project):
    which, out = project
    assert (out / "mine.txt").read_text() == "somebody's own"
    assert which != "godot" or "somebody's own" in (out / "place.tscn").read_text()


def test_a_project_keeps_the_same_secrets(project):
    _, out = project
    doc, _ = opened(out / "place.glb")
    text = json.dumps(doc, ensure_ascii=False) + "".join(p.read_text(encoding="utf-8") for p in out.rglob("*") if p.suffix in (".json", ".md", ".tscn", ".godot", ".cs", ".py", ".gd"))
    text = unmeasured(text)
    for gone in ("46.612", "8.413", "anna", "grandma", "Upper End"):
        assert gone not in text


def test_unreal_gets_no_colours_at_corners(project):
    which, out = project
    doc, data = opened(out / "place.glb")
    has = any("COLOR_0" in p["attributes"] for m in doc["meshes"] for p in m["primitives"])
    assert has == (which != "unreal")


def test_colours_at_corners_become_the_same_colours_in_a_picture(plainly):
    from photocopy.engines import plain
    g = gltf.Glb()
    m = g.material("Paint", None)
    rng = np.random.default_rng(0)
    hue = rng.uniform(.02, .9, (40, 3)).astype(np.float32)
    P = rng.normal(0, 1, (120, 3)).astype(np.float32)
    root = g.node("Things")
    f = g.doc["materials"][m]["pbrMetallicRoughness"]
    f["baseColorFactor"] = [1, 1, 1, 1]
    f.pop("baseColorTexture", None)
    g.node("Thing", root, [g.primitive(np.arange(120).reshape(-1, 3), m, POSITION=P, COLOR_0=np.repeat(np.c_[hue, np.ones(40, np.float32)], 3, 0))])
    g = plain.uncolour(g)
    p = g.doc["meshes"][0]["primitives"][0]
    import io

    from PIL import Image
    v = g.doc["bufferViews"][g.doc["images"][0]["bufferView"]]
    im = np.asarray(Image.open(io.BytesIO(g.parts[g.doc["images"][0]["bufferView"]][: v["byteLength"]])).convert("RGB")) / 255
    tri = plain.read(g, p["indices"]).reshape(-1, 3)
    at = (plain.read(g, p["attributes"]["TEXCOORD_0"])[tri].mean(1) * 256).astype(int)
    seen = im[at[:, 1], at[:, 0]]
    where = plain.read(g, p["attributes"]["POSITION"])[tri].mean(1)
    want = {tuple(q.round(3)): c for q, c in zip(P.reshape(-1, 3, 3).mean(1), hue)}
    for q, c in zip(where, seen):
        w = want[tuple(q.round(3))]
        assert np.abs(np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4) - w).max() < .04


def test_usd_opens_and_holds_the_place(bundle, plainly, tmp_path, monkeypatch):
    pytest.importorskip("pxr", reason="needs usd-core")
    from pxr import Usd, UsdGeom
    monkeypatch.setattr(gltf, "made", plainly)
    (out,) = export.run(bundle, tmp_path / "x.usdz")
    s = Usd.Stage.Open(str(out))
    assert UsdGeom.GetStageUpAxis(s) == "Y" and UsdGeom.GetStageMetersPerUnit(s) == 1
    kinds = [p.GetTypeName() for p in s.Traverse()]
    assert {"Mesh", "Camera", "Material", "DistantLight"} <= set(kinds)
    text = s.ExportToString()
    said = unmeasured(text)
    assert len(said) < len(text) / 10 and "8.413" not in said and "46.612" not in said and "grandma" not in text


def test_without_blender_it_says_so_before_the_work(bundle, tmp_path, monkeypatch):
    monkeypatch.setattr(gltf, "made", lambda *a, **k: pytest.fail("it began"))
    monkeypatch.setattr(export, "blender", lambda: (_ for _ in ()).throw(export.CannotExport("Blender is not on this computer")))
    with pytest.raises(export.CannotExport, match="Blender"):
        export.run(bundle, tmp_path / "x.blend")


def test_blender_is_given_the_place_and_told_what_to_make(bundle, tmp_path, monkeypatch, plainly):
    """A stand-in for Blender, which writes down what it was asked."""
    fake = tmp_path / "blender"
    fake.write_text('#!/bin/sh\nfor a; do case "$a" in *.glb) test -s "$a" || exit 1;; esac; last="$a"; done\necho "$@" > "$SAID"\n')
    fake.chmod(0o755)
    monkeypatch.setenv("BLENDER", str(fake))
    monkeypatch.setenv("SAID", str(tmp_path / "said"))
    monkeypatch.setattr(gltf, "made", plainly)
    export.run(bundle, tmp_path / "x.mp4", film=["--seconds", "2"])
    said = (tmp_path / "said").read_text()
    assert re.search(r"-- \S+\.glb --film \S+/x\.mp4 --seconds 2", said) and "--python " in said


def test_all_of_it_is_packed():
    """What setup copies by pattern holds every file the projects need."""
    import tomllib
    from pathlib import Path
    root = Path(engines.__file__).parents[2]
    how = tomllib.loads((root / "pyproject.toml").read_text())["tool"]["setuptools"]
    assert "photocopy.engines" in how["packages"]
    home = Path(engines.__file__).parent
    packed = {f for q in how["package-data"]["photocopy.engines"] for f in home.glob(q if not q.endswith("**") else q + "/*") if f.is_file()}
    assert {f for w in export.PROJECTS for f in (home / w).rglob("*") if f.is_file() and "__pycache__" not in f.parts} <= packed


def test_the_simple_sky_is_brightest_where_the_sun_is(world):
    """Programs read the picture with north in its middle and east to the right of it."""
    import cv2
    g = gltf.Glb()
    for az in (20, 100, 250):
        light = gltf.plain_light(g, dict(sun=dict(alt=30, az=az)))
        v = g.doc["bufferViews"][light["sky"]]
        im = cv2.imdecode(np.frombuffer(g.parts[light["sky"]][: v["byteLength"]], np.uint8), cv2.IMREAD_UNCHANGED)
        r, c = np.unravel_index(np.argmax(im.sum(2)), im.shape[:2])
        assert 90 - r / len(im) * 180 == pytest.approx(30, abs=12)
        assert (c / im.shape[1] * 360 - 180) % 360 == pytest.approx(az, abs=3)
        assert light["way"] == pytest.approx([np.sin(np.radians(az)) * np.cos(np.radians(30)), .5, -np.cos(np.radians(az)) * np.cos(np.radians(30))], abs=1e-3)


def test_a_long_deck_is_painted_by_its_distance_and_a_wall_in_one_piece():
    from photocopy import take
    n = 400  # a deck eight metres wide that runs off at a slant for 800 m, and a wall of two triangles by the eye
    along, side = np.array([.6, 0, -.8]), np.array([.8, 0, .6])
    rim = np.arange(n + 1)[:, None] * 2.0 * along
    deck = np.concatenate([rim, rim + 8 * side])
    i = np.arange(n)
    tri = np.concatenate([np.column_stack([i, i + n + 1, i + 1]), np.column_stack([i + 1, i + n + 1, i + n + 2])])
    wall = np.array([[-20, 0, -9], [20, 0, -9], [20, 12, -9], [-20, 12, -9.0]])
    P = np.concatenate([deck, wall])
    tri = np.concatenate([tri, [[0, 1, 2], [0, 2, 3]] + np.array(len(deck))])
    p = take.Piece("Bridges", "sheet", tri.ravel(), len(P), 1, P, np.zeros_like(P))
    c = take.chart([p], np.array([0, 1.7, 0]))
    on = p.chart[-2:]
    assert on[0] == on[1]
    decks = np.unique(p.chart[:-2])
    assert 8 < len(decks) < 80
    assert c.far[decks].max() > 500 > 5 > c.far[decks].min()
    assert (c.size[decks].min(1) < 9).all()  # laid along its own side, not across the compass
    pages = take.pack(c, 1)
    assert len(pages) == 1 and c.texel[decks[c.far[decks].argmin()]] < c.texel[decks[c.far[decks].argmax()]] / 10


def test_the_stone_laid_over_a_cliff_leans_the_way_its_height_does():
    """A made-up square of stone: a ramp up toward the picture's right, and flat the other way."""
    import io

    from PIL import Image
    n = 64
    h = np.tile(np.r_[np.linspace(0, 1, n // 2), np.linspace(1, 0, n // 2)] * 255, (n, 1)).astype(np.uint8)
    files = {}
    for k, im in dict(colour=np.full((n, n, 3), 128, np.uint8), relief=np.concatenate([h * 0, h * 0, h])).items():
        b = io.BytesIO()
        Image.fromarray(im).save(b, "PNG")
        files[f"{k}.png"] = b.getvalue()
    size = dict(metres=2, depth=.5, files=dict(colour="colour.png", relief="relief.png"))
    doc = dict(cliffs=dict(kind="chalk"), materials=dict(list=[dict(id="chalk", sizes=[size, size])]))
    (q,) = gltf.close_by(gltf.Bundle(doc, files))
    v = np.asarray(q["relief"], float) / 127.5 - 1
    slope = -v[n // 2, n // 4, 0] / v[n // 2, n // 4, 2]
    assert slope == pytest.approx(.5 / 1, rel=.1) and abs(v[n // 2, n // 4, 1]) < .02  # half a metre up over one along
    assert q["metres"] == 2 and q["most"] == pytest.approx(1, abs=.02)
    assert gltf.close_by(gltf.Bundle(dict(cliffs=None), {})) == []


def test_the_stone_of_the_cliffs_comes_along_for_godot(tmp_path):
    class G:
        parts = [b"share...", b"relief.."]
        doc = {"bufferViews": [{"byteLength": 5}, {"byteLength": 6}],
               "materials": [{"name": "Ground"}, {"name": "Rock 1", "extras": {"close": [dict(metres=2.0, most=2.1, share=0, relief=1)]}}]}

    assert engines._stone(G, tmp_path) == [dict(metres=2.0, most=2.1)]
    assert (tmp_path / "rock-share-1.jpg").read_bytes() == b"share" and (tmp_path / "rock-relief-1.jpg").read_bytes() == b"relief"
    assert "mipmaps/generate=true" in (tmp_path / "rock-share-1.jpg.import").read_text()
    G.doc["materials"].pop()
    assert engines._stone(G, tmp_path) == []


def test_every_file_godot_is_told_to_load_is_there(project):
    which, out = project
    if which != "godot":
        return
    asked = set(re.findall(r'res://([\w.-]+)"', "".join(p.read_text(encoding="utf-8") for p in out.rglob("*") if p.suffix in (".gd", ".tscn", ".tres", ".godot"))))
    assert "rock.gdshader" in asked and all((out / f).is_file() for f in asked if "%" not in f)
    assert "make_current" in (out / "place.gd").read_text()  # or one would look through a camera of the place's own file, and never see oneself walk


def test_what_a_material_hides_altogether_is_left_out():
    from photocopy import take

    P = np.array([[0, 0, -4], [2, 0, -4], [2, 2, -4], [0, 2, -4], [5, 0, -4], [7, 0, -4], [7, 2, -4], [5, 2, -4]], np.float32)
    tri = np.array([[0, 1, 2], [0, 2, 3], [4, 5, 6], [4, 6, 7]])  # two walls, side by side
    p = take.Piece("Pavement", "sheet", tri.ravel(), len(P), 1, P, np.zeros_like(P))
    c = take.chart([p], np.array([3, 1, 0.0]))
    t = take.Taken(pieces=[p], charts=c, pages=take.pack(c, 1))
    n = take.PAGE
    way = np.zeros((n, n, 4), np.uint8)
    second = p.chart[2]
    for i in range(len(c.piece)):
        (x, y), (w, h) = c.at[i], c.wide[i]
        way[y:y + h, x:x + w] = (128, 128, 255, 0 if i == second else 255)
    t.sheets = {(0, k): np.full((n, n, 4), 255, np.uint8) for k in ("colour", "stuff", "glow")} | {(0, "way"): way}
    take.finish(t)
    assert p.keep.tolist() == [0, 1] and len(p.chart) == 2


def test_every_shader_leaves_pixels_out_in_the_way_the_exports_can_switch_off():
    src = Path(__file__).parents[1] / "viewer" / "src"
    for f in src.glob("*.ts"):
        said = f.read_text(encoding="utf-8")
        if f.name != "nodes.ts" and re.search(r"\bDiscard\(", said):
            assert re.search(r"import \{[^}]*\bDiscard\b[^}]*\} from './nodes'", said), f"{f.name}: take Discard from nodes.ts, or what it hides lands in the middle of the world in Blender"
