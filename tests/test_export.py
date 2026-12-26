"""What leaves the house: pictures without a past, a rounded place, one file that calls nobody."""

import base64
import io
import json
import re
import shutil
import struct

import numpy as np
import pytest
from PIL import ExifTags, Image

import place
from photocopy import export, gltf
from photocopy.camera import Camera

SECRETS = [b"Exif", b"GPS", b"iPhone", b"http://ns.adobe.com", b"ftypqt", b"SN12345"]


def picture(fmt, turned=False):
    rng = np.random.default_rng(0)
    im = Image.fromarray(np.kron(rng.integers(0, 255, (12, 16, 3), np.uint8), np.ones((8, 8, 1), np.uint8)))
    e = Image.Exif()
    e[ExifTags.Base.Make], e[ExifTags.Base.Model] = "Apple", "iPhone SN12345"
    if turned:
        e[ExifTags.Base.Orientation] = 6
    e.get_ifd(ExifTags.IFD.GPSInfo).update({1: "N", 2: (46.0, 36.0, 44.4), 3: "E", 4: (8.0, 24.0, 47.5)})
    b = io.BytesIO()
    xmp = b'<x:xmpmeta xmlns:x="adobe:ns:meta/"><a href="http://ns.adobe.com/xap/1.0/">SN12345</a></x:xmpmeta>'
    if fmt == "PNG":
        from PIL.PngImagePlugin import PngInfo
        t = PngInfo()
        t.add_text("Comment", "iPhone SN12345")
        im.save(b, fmt, exif=e, pnginfo=t)
    else:
        im.save(b, fmt, exif=e, xmp=xmp, quality=90)
    return b.getvalue()


@pytest.mark.parametrize("fmt", ["JPEG", "WEBP", "PNG"])
def test_metadata_goes_and_the_picture_stays(fmt):
    raw = picture(fmt)
    if fmt == "JPEG":
        raw += b"\0\0\0\x18ftypqt  a phone's hidden film, with its own GPS"
    assert any(s in raw for s in SECRETS)
    out = export.strip_image(raw)
    assert not [s for s in SECRETS if s in out]
    a, b = Image.open(io.BytesIO(raw)), Image.open(io.BytesIO(out))
    assert np.array_equal(np.asarray(a.convert("RGB")), np.asarray(b.convert("RGB")))
    assert not dict(b.getexif()) and not b.info.get("xmp")
    assert export.strip_image(out) == out


@pytest.mark.parametrize("fmt", ["JPEG", "WEBP"])
def test_a_photo_on_its_side_is_stood_up_before_the_note_saying_so_goes(fmt):
    b = Image.open(io.BytesIO(export.strip_image(picture(fmt, turned=True))))
    assert b.size == (96, 128) and not dict(b.getexif())


def everything(doc, files):
    return json.dumps(doc, ensure_ascii=False) + " ".join(files)


def test_by_default_the_place_is_rounded(bundle):
    doc, files = export.shareable(bundle)
    text = everything(doc, files)
    assert doc["anchor"]["lat"] == 46.61 and doc["anchor"]["lon"] == 8.41 and doc["anchor"]["precise"] is False
    for gone in ("46.612", "8.413", "Upper End", "anna", "grandma", "13:20:41", "build.pkl", "check-"):
        assert gone not in text, gone
    assert doc["time"]["utc"].startswith("2025-07-15T13:20:00")
    assert doc["photos"][0]["file"] in files and doc["photos"][0]["thumb"] in files
    # the camera must not move: it is what the whole thing is for
    assert doc["photos"][0]["pose"] == json.loads((bundle / "world.json").read_text())["photos"][0]["pose"]


def test_the_sun_does_not_give_the_place_away(bundle):
    """An exact sun at an exact minute is a position. After rounding, spots tens of kilometres apart fit it as well."""
    from datetime import datetime

    from photocopy import geo
    doc, _ = export.shareable(bundle)
    fits = 0
    for dlat, dlon, minutes in ((0.3, 0, 0), (-0.3, 0.2, 1), (0, 0.8, -3), (0, -0.8, 3)):
        t = datetime.fromisoformat(place.WHEN.isoformat()).timestamp() + minutes * 60
        alt, az = geo.sun(place.LAT + dlat, place.LON + dlon, datetime.fromtimestamp(t, tz=place.WHEN.tzinfo))
        fits += abs(alt - doc["sun"]["alt"]) < 0.4 and abs(az - doc["sun"]["az"]) < 0.6
    assert fits >= 3


def test_exact_and_hidden(bundle):
    doc, _ = export.shareable(bundle, "exact")
    assert doc["anchor"]["lat"] == pytest.approx(place.LAT, abs=1e-6)
    doc, files = export.shareable(bundle, "hidden")
    text = everything(doc, files)
    for gone in ("46.6", "Testdorf", "Valley", "Quiet Street", "Mirror Lake", "Mount 3", "Church", "A view"):
        assert gone not in text, gone
    assert doc["anchor"]["lat"] == 47


def test_places_other_code_adds_are_rounded_too():
    v = export._round_places({"new": [{"lat": 46.61234, "Longitude": 8.41321, "note": "taken at 46.61234, 8.41321 by the gate", "x": 46.61234}]}, 2)
    assert v == {"new": [{"lat": 46.61, "Longitude": 8.41, "note": "taken at (place removed) by the gate", "x": 46.61234}]}


def test_one_html_file(bundle, tmp_path):
    dist = tmp_path / "dist"
    (dist / "assets").mkdir(parents=True)
    (dist / "detail").mkdir()
    (dist / "index.html").write_text('<!doctype html><html><head><meta charset="utf-8"><title>Photocopy</title><link rel="stylesheet" href="./assets/a.css">'
                                     '<script type="module" crossorigin src="./assets/index-1.js"></script></head><body><canvas id="view"></canvas></body></html>')
    (dist / "assets" / "index-1.js").write_text('const s="</script><b>";console.log(s)')
    (dist / "assets" / "a.css").write_text("body{margin:0}")
    (dist / "detail" / "albedo.webp").write_bytes(b"RIFFxxxxWEBP")
    out = export.html(bundle, tmp_path / "x.html", dist=dist)
    page = out.read_text()
    files = dict(re.findall(r'data-file="([^"]+)">([^<]*)</script>', page))
    assert {"world.json", "height0.gzb", "detail/albedo.webp", "photo-1.webp", "photo-1-people.webp"} <= set(files)
    assert not any("pkl" in f or "anna" in f for f in files)
    assert base64.b64decode(files["height0.gzb"]) == (bundle / "height0.gzb").read_bytes()
    assert json.loads(base64.b64decode(files["world.json"]))["anchor"]["lat"] == 46.61
    assert page.count("</script>") == page.count("<script") and "body{margin:0}" in page
    assert not re.search(r'(src|href)="(?!data:)', page) and "default-src 'none'" in page
    assert "<title>Testdorf · Photocopy</title>" in page and "three.js authors" in page and "Permission is hereby granted" in page
    (dist / "assets" / "late.js").write_text("")
    with pytest.raises(export.CannotExport, match="pieces"):
        export.html(bundle, tmp_path / "y.html", dist=dist)


def test_robes_go_along_only_where_somebody_wears_them(bundle, dist, tmp_path):
    (dist / "atlas" / "land.json").unlink()
    (dist / "people").mkdir()
    (dist / "people" / "robes.bin").write_bytes(b"cloth")
    world = tmp_path / "mass"
    shutil.copytree(bundle, world)
    doc = json.loads((world / "world.json").read_text())
    for wear, there in ((["formal"], False), (["vestment", "formal"], True)):
        doc["folk"] = {"throngs": [{"stage": {"wear": wear}}]}
        (world / "world.json").write_text(json.dumps(doc))
        assert ('data-file="people/robes.bin"' in export.html(world, tmp_path / "x.html", dist=dist).read_text()) == there



def test_a_modelled_animal_goes_along_only_where_one_lives(bundle, dist, tmp_path):
    (dist / "atlas" / "land.json").unlink()
    (dist / "life").mkdir()
    for n in ("horse", "sheep"):
        (dist / "life" / f"{n}.bin").write_bytes(b"skin")
    world = tmp_path / "farm"
    shutil.copytree(bundle, world)
    doc = json.loads((world / "world.json").read_text())
    doc["life"] = {"seed": 1, "species": [{"form": "sheep"}]}
    (world / "world.json").write_text(json.dumps(doc))
    page = export.html(world, tmp_path / "x.html", dist=dist).read_text()
    assert 'data-file="life/sheep.bin"' in page and 'data-file="life/horse.bin"' not in page


def test_the_masons_go_along_only_where_there_is_a_great_building(bundle, dist, tmp_path):
    (dist / "atlas" / "land.json").unlink()
    (dist / "assets" / "byrule-worker-Ab_1-x.js").write_text("onmessage=()=>{}")
    world = tmp_path / "minster"
    shutil.copytree(bundle, world)
    doc = json.loads((world / "world.json").read_text())
    for great, there in ((None, False), ([{"site": {"id": "a", "kind": "church"}, "x": 0, "y": 0, "z": 0, "fine": 1, "deep": 2}], True)):
        doc["great"] = great
        (world / "world.json").write_text(json.dumps(doc))
        page = export.html(world, tmp_path / "x.html", dist=dist).read_text()
        assert ('data-file="assets/byrule-worker-Ab_1-x.js"' in page) == there
    assert export.MIME[".js"] == "text/javascript"  # a worker's script by any other name is refused
    doc["great"][0]["site"] |= {"name": "Testdorf Minster", "known": {"kind": "church", "name": "Testdorf Minster", "styles": []}}
    (world / "world.json").write_text(json.dumps(doc))
    assert "Minster" not in json.dumps(export.shareable(world, "hidden")[0])


@pytest.fixture
def dist(tmp_path):
    d = tmp_path / "dist"
    (d / "assets").mkdir(parents=True)
    (d / "atlas").mkdir()
    (d / "index.html").write_text('<!doctype html>\n<html><head><title>Photocopy</title><script type="module" src="./assets/i.js"></script></head><body></body></html>')
    (d / "assets" / "i.js").write_text("1")
    (d / "atlas" / "land.json").write_text("{}")
    return d


def inside(folder):
    return {f.relative_to(folder).as_posix(): f for f in folder.rglob("*") if f.is_file()}


def test_a_site_of_one_world(bundle, dist, tmp_path):
    out = tmp_path / "site"
    export.site(bundle, out, url="https://example.org/bend", dist=dist)
    (out / "CNAME").write_text("example.org")
    export.site(bundle, out, url="https://example.org/bend", dist=dist)  # again, over the last
    have = inside(out)
    page = have["index.html"].read_text()
    assert {"world/world.json", "world/photo-1.webp", "world/photo-1-people.webp", "assets/i.js", "preview.jpg", "CNAME"} <= set(have)
    assert not any("pkl" in f or "anna" in f or "grandma" in f or f.startswith("atlas") for f in have)
    assert 'content="https://example.org/bend/preview.jpg"' in page and 'name="photocopy-world" content="world/"' in page and "Permission is hereby granted" in page
    assert Image.open(have["preview.jpg"]).size == (1200, 630)


def test_a_site_of_many_worlds(bundle, dist, tmp_path):
    out = export.site(bundle.parent, tmp_path / "site", dist=dist)
    have = inside(out)
    d = json.loads(have["atlas.json"].read_text())
    assert [w["path"] for w in d["worlds"]] == ["worlds/1/"] and d["worlds"][0]["lat"] == 46.61
    assert f"worlds/1/{d['worlds'][0]['photos'][0]['thumb']}" in have and "atlas/land.json" in have
    assert not any(gone in have["atlas.json"].read_text() + " ".join(have) for gone in ("anna", "grandma", "46.612", "13:20:41", "pkl"))


def test_a_site_does_not_move_in_with_somebody(bundle, dist, tmp_path):
    (tmp_path / "home").mkdir()
    (tmp_path / "home" / "index.html").write_text("my page")
    with pytest.raises(export.CannotExport, match="other things"):
        export.site(bundle, tmp_path / "home", dist=dist)
    assert (tmp_path / "home" / "index.html").read_text() == "my page"


# ------------------------------------------------------------------------------------------------ GLB

@pytest.fixture(scope="module")
def glb(bundle, tmp_path_factory):
    raw = gltf.glb(bundle, tmp_path_factory.mktemp("glb") / "x.glb", look=False).read_bytes()  # the look needs a browser; the robot tries it (visit.mjs)
    magic, version, size, n, kind = struct.unpack("<IIIII", raw[:20])
    assert (magic, version, size, kind) == (0x46546C67, 2, len(raw), 0x4E4F534A)
    return json.loads(raw[20:20 + n]), raw[28 + n:]


def array(glb, i):
    doc, data = glb
    a = doc["accessors"][i]
    v = doc["bufferViews"][a["bufferView"]]
    t = {5126: np.float32, 5125: np.uint32, 5123: np.uint16, 5121: np.uint8}[a["componentType"]]
    k = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[a["type"]]
    return np.frombuffer(data, t, a["count"] * k, v["byteOffset"]).reshape(-1, k)


def nodes(glb, start):
    return [n for n in glb[0]["nodes"] if n["name"].startswith(start)]


def test_every_part_is_there_and_whole(glb):
    doc, data = glb
    names = {n["name"] for n in doc["nodes"]}
    assert {"Ground, at the camera", "Ground, near", "Ground, middle", "Ground, far", "Ground, horizon", "Water", "Buildings", "Trees, near", "Trees, far", "Sun", "Names"} <= names
    for v in doc["bufferViews"]:
        assert v["byteOffset"] % 4 == 0 and v["byteOffset"] + v["byteLength"] <= len(data)
    for m in doc["meshes"]:
        for p in m["primitives"]:
            counts = {doc["accessors"][a]["count"] for a in p["attributes"].values()}
            assert len(counts) == 1 and array(glb, p["indices"]).max() < counts.pop()
            assert np.isfinite(array(glb, p["attributes"]["POSITION"])).all()
    for i in doc["images"]:
        v = doc["bufferViews"][i["bufferView"]]
        im = Image.open(io.BytesIO(data[v["byteOffset"]:v["byteOffset"] + v["byteLength"]]))
        im.load()
        assert not dict(im.getexif())


def test_the_camera_is_the_solved_one(glb, camera):
    """The GLB's own numbers, read the way glTF says to, put the world on the photo's pixels."""
    node = nodes(glb, "Camera")[0]
    lens = glb[0]["cameras"][node["camera"]]["perspective"]
    x, y, z, w = node["rotation"]
    R = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                  [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
    P = camera.position + camera.rays([[5, 5], [1190, 20], [600, 400], [30, 780], [1100, 700.0]]) * 900
    v = (P - node["translation"]) @ R
    t = np.tan(lens["yfov"] / 2)
    px = np.column_stack([(v[:, 0] / -v[:, 2] / (t * lens["aspectRatio"]) + 1) / 2 * camera.width, (1 - v[:, 1] / -v[:, 2] / t) / 2 * camera.height])
    assert np.abs(px - camera.project(P)[0]).max() < 0.05


@pytest.mark.parametrize("yaw,pitch,roll", [(0, 0, 0), (180, 0, 0), (180, 0, 179), (91, 89, 3), (270, -60, -120)])
def test_turns_survive_becoming_quaternions(yaw, pitch, roll):
    x, y, z, w = gltf.turn(yaw, pitch, roll)
    ahead = np.array([-2 * (x * z + y * w), -2 * (y * z - x * w), -(1 - 2 * (x * x + y * y))])
    assert np.allclose(ahead, Camera(10, 10, y=0, yaw=yaw, pitch=pitch, roll=roll).rays([[5, 5]])[0], atol=1e-6)


def test_the_ground_has_no_cracks_and_no_lies():
    rng = np.random.default_rng(0)
    from scipy import ndimage
    H = (ndimage.gaussian_filter(rng.normal(0, 1, (257, 257)), 5) * 40).astype(np.float32)
    T = gltf.triangulate(gltf.carry(gltf.bend(H)), 0.4)
    ids = T[..., 0] * 257 + T[..., 1]
    assert 200 < len(T) < 60000
    e = np.sort(np.concatenate([ids[:, [0, 1]], ids[:, [1, 2]], ids[:, [2, 0]]]), 1)
    u, n = np.unique(e, axis=0, return_counts=True)
    r, c = np.divmod(u, 257)
    rim = ((r == 0).all(1) | (r == 256).all(1) | (c == 0).all(1) | (c == 256).all(1))
    assert (n[~rim] == 2).all() and (n[rim] == 1).all()  # a vertex left on somebody's side would leave an edge used once
    a, b, d = (T[:, i].astype(float) for i in range(3))
    area = np.abs((b - a)[:, 0] * (d - a)[:, 1] - (b - a)[:, 1] * (d - a)[:, 0]) / 2
    assert area.sum() == 256 * 256
    mid = (T[:, 0] + T[:, 1]) // 2
    flat = (H[T[:, 0, 0], T[:, 0, 1]] + H[T[:, 1, 0], T[:, 1, 1]]) / 2
    whole = np.abs(T[:, 0] - T[:, 2]).sum(1) > 1
    assert np.abs(H[mid[:, 0], mid[:, 1]] - flat)[whole].max() <= 0.4


def test_the_ground_in_the_file_is_the_ground(glb, world, camera):
    p = glb[0]["meshes"][nodes(glb, "Ground, at")[0]["mesh"]]["primitives"][0]
    P, T = array(glb, p["attributes"]["POSITION"]), array(glb, p["indices"]).reshape(-1, 3)
    c = P[T].mean(1)
    n = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    top = n[:, 1] > 1e-6
    d = np.hypot(c[:, 0] - camera.x, c[:, 2] - camera.z)
    m = top & (d < 40)  # what does not face up is the skirt
    assert m.sum() > 5 and np.abs(c[m, 1] - world.height(c[m, 0], c[m, 2])).max() < 0.2


def test_the_glb_keeps_the_same_secrets(glb):
    text = json.dumps(glb[0], ensure_ascii=False)
    for gone in ("46.612", "8.413", "anna", "grandma", "Upper End"):
        assert gone not in text
    assert "Overture" in glb[0]["asset"]["copyright"]


def test_people_stand_where_they_stood(glb):
    n = nodes(glb, "People 1")[0]
    p = glb[0]["meshes"][n["mesh"]]["primitives"][0]
    P = array(glb, p["attributes"]["POSITION"])
    assert np.allclose(P[:, 2], -2.4) and np.ptp(P[:, 1]) == pytest.approx(2 * 2.4 * np.tan(np.radians(25)), rel=1e-3)
    assert glb[0]["materials"][p["material"]]["alphaMode"] == "MASK"
