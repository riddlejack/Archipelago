"""The finished worlds: which are built again, what is left out of them, and a host made of paper."""
import hashlib
import io
import json
import shutil
from types import SimpleNamespace

import numpy as np
import pytest
from PIL import Image
from test_earth import good

from photocopy import earth, publish, serve, squeeze

BLUE, NEXT = "n35w006/chefchaouen", "n35w006/next-door"


def put(home, i, **more):
    f = home / i / "place.json"
    f.parent.mkdir(parents=True, exist_ok=True)
    f.write_text(earth.write(good(**more)), encoding="utf-8")


def small(q, home, out, patience=0):
    """What `make` leaves behind, as little of it as will do: four by four heights that rise a metre a column."""
    out.mkdir(parents=True)
    n = 4
    step = np.tile(np.array([0, 100, 100, 100]), (n, 1)).ravel()
    (out / "height0.gzb").write_bytes(squeeze.pack(np.concatenate([step >> 8, step & 255]).astype(np.uint8), n))
    Image.new("RGB", (8, 8), (90, 120, 60)).save(out / "colour0.webp")
    for f in ("build.pkl", "left-out.json", "dossier.json", "check-somebody.jpg"):
        (out / f).write_bytes(b"not for others")
    ring = dict(half=512, cx=0, cz=0, cell=256, height=dict(file="height0.gzb", min=10, max=10 + 65535 / 100, n=n), colour="colour0.webp")
    doc = dict(id="raw", title=q["name"], place=dict(country="Morocco"), anchor=dict(lat=q["at"][0], lon=q["at"][1], elevation=560, precise=True), rings=[ring], photos=[], views=[dict(name="Along a street", x=0, y=0, z=0, yaw=0, pitch=0)])
    (out / "world.json").write_text(json.dumps(doc))


@pytest.fixture
def lab(tmp_path, monkeypatch):
    home, out, built = tmp_path / "earth", tmp_path / "site-out", []
    put(home, BLUE)

    def make(q, home, out, patience=0):
        built.append(q["name"])
        small(q, home, out)
    monkeypatch.setattr(publish, "make", make)
    monkeypatch.setattr(publish, "code", lambda: "c" * 64)
    monkeypatch.setattr(publish, "SPARE", 0)

    def go(*names, **k):
        built.clear()
        return publish.publish(list(names), out, home, **{"draw": lambda w, soft: b"\xff\xd8", "say": lambda *_: None, **k})
    return SimpleNamespace(home=home, out=out, built=built, go=go, list=lambda: {q["id"]: q for q in json.loads((out / "worlds/index.json").read_text())})


def test_a_place_becomes_a_world(lab):
    assert lab.go(BLUE) == {}
    q = lab.list()[BLUE]
    w = lab.out / q["path"]
    assert {f.name for f in w.iterdir()} == {"world.json", "height0.gzb", "colour0.webp", "picture.jpg"}  # and nothing its builder kept for itself
    assert q["ground"] == dict(half=512, cx=0, cz=0) and q["at"] == good()["at"] and q["picture"] == q["path"] + "picture.jpg" and q["version"].endswith("+cccccccc")
    a = json.loads((lab.out / "atlas.json").read_text())["worlds"]
    assert [(v["id"], v["path"], v["ground"][0]["half"]) for v in a] == [(BLUE, q["path"], 512)]
    assert json.loads((lab.out / "earth/index.json").read_text())[0]["id"] == BLUE
    assert not list(lab.out.glob(".making*"))


def test_what_worlds_have_in_common_lies_there_once(lab, monkeypatch):
    whole = []

    def make(q, home, out, patience=0):
        small(q, home, out)
        Image.new("RGB", (8, 8), (150, 60, 50)).save(out / "build_brick-red.webp")
        doc = json.loads((out / "world.json").read_text())
        (out / "world.json").write_text(json.dumps(dict(doc, buildings=dict(skins=["build_brick-red.webp"]))))
    monkeypatch.setattr(publish, "make", make)
    put(lab.home, NEXT, name="Next door")
    assert lab.go(all_=True, draw=lambda w, soft: whole.append((w / "build_brick-red.webp").is_file()) or b"\xff\xd8") == {}
    assert whole == [True, True]  # the picture is drawn while everything still lies together
    [one] = (lab.out / "files").iterdir()
    for q in lab.list().values():
        w = lab.out / q["path"]
        at = json.loads((w / "world.json").read_text())["files"]
        assert list(at) == ["build_brick-red.webp"] and (w / at["build_brick-red.webp"]).resolve() == one.resolve() and not (w / "build_brick-red.webp").exists()
        view = serve.Handler.__new__(serve.Handler)  # and `photocopy open` and `still` find it there too, though they are shown the one folder
        view.world = w
        assert view.translate_path(f"/files/{one.name}") == str(one.resolve()) and view.translate_path("/files/../worlds").endswith("missing")


def test_large_pictures_have_a_small_copy_beside_them(tmp_path):
    (tmp_path / "files").mkdir()
    noise = np.random.default_rng(1).integers(0, 255, (512, 256, 3), np.uint8)
    Image.fromarray(noise).save(tmp_path / "files/ab12.webp", quality=95)
    Image.new("RGB", (64, 64)).save(tmp_path / "files/cd34.webp")
    at = {"stone_a.webp": "../../../../files/ab12.webp", "brush_b.webp": "../../../../files/cd34.webp", "tree_c.gzb": "../../../../files/ef56.gzb"}
    assert publish.small(at, tmp_path) == ["stone_a.webp"]
    assert Image.open(tmp_path / "files/ab12.half.webp").size == (128, 256)


def test_a_visitor_lands_where_the_place_says(lab):
    q = good(view={"at": [35.16905, -5.2612 + 200 / 111_320 / .8175], "bearing": 150})
    put(lab.home, BLUE, view=q["view"])
    lab.go(BLUE)
    v = json.loads((lab.out / lab.list()[BLUE]["path"] / "world.json").read_text())["views"]
    assert v[0]["name"] == q["name"] and v[0]["yaw"] == 150 and abs(v[0]["x"] - 200) < 1 and v[0]["y"] == pytest.approx(12 + publish.EYE) and len(v) == 2


def test_a_place_is_built_from_where_one_looks_at_it(lab, monkeypatch):
    monkeypatch.undo()
    asked = []
    monkeypatch.setattr(publish.subprocess, "run", lambda cmd, **k: asked.append(cmd) or SimpleNamespace(stdout="", returncode=0))
    publish.make(good(view=dict(at=[35.1701, -5.2602], bearing=230)), lab.home, lab.out)
    publish.make(good(view={}), lab.home, lab.out)
    assert "--stand=35.1701,-5.2602" in asked[0] and "--bearing=230" in asked[0] and not any(c.startswith(("--stand", "--bearing")) for c in asked[1])


def test_only_what_changed_is_built(lab):
    lab.go(BLUE)
    first = lab.list()[BLUE]
    assert lab.go(BLUE) == {} and lab.built == [] and lab.list()[BLUE] == first
    put(lab.home, BLUE, touches=[*good()["touches"], {"clear": "trees", "at": "35.1690,-5.2612", "why": "none there"}])
    lab.go("n35w006")
    now = lab.list()[BLUE]
    assert lab.built and now["key"] != first["key"] and now["was"] == first["path"] and [p.name for p in (lab.out / "worlds" / BLUE).iterdir()] == [now["key"]]
    lab.go(BLUE, dry=True)
    assert lab.built == []


def test_a_neighbour_is_built_again_only_if_a_touch_reaches_it(lab):
    at = [35.1800, -5.2612]  # 1.2 km north
    put(lab.home, NEXT, name="Next door", at=at, view={"at": at}, touches=[{"clear": "trees", "at": "35.1800,-5.2612", "why": "none there"}])
    assert lab.go(NEXT) == {} and sorted(lab.built) == sorted(["Next door", good()["name"]])  # the first knew nothing of its touch
    assert lab.go(all_=True) == {} and lab.built == []
    put(lab.home, NEXT, name="Next door", at=at, view={"at": at}, touches=[{"fact": "house.wall_colour", "value": "white", "why": "seen"}])
    lab.go(NEXT)
    assert "Next door" in lab.built


def test_a_towns_landmarks_are_seen_in_its_worlds(lab, monkeypatch):
    by, far = "n35w006/town-gate", "n35w006/far-mill"
    lab.go(BLUE)
    put(lab.home, by, name="Town gate", at=[35.1718, -5.2612], view={"at": [35.1718, -5.2612]}, touches=[{"clear": "trees", "at": "35.1718,-5.2612", "why": "none there"}])  # 306 m off
    put(lab.home, far, name="Far mill", at=[35.1750, -5.2612], view={"at": [35.1750, -5.2612]}, touches=[{"clear": "trees", "at": "35.1750,-5.2612", "why": "none there"}])  # 660 m off
    assert lab.go(all_=True) == {} and set(lab.list()) == {BLUE, by, far}  # nothing says that they belong together
    read = publish.places
    monkeypatch.setattr(publish, "places", lambda home: {i: {**q, "world": True} if i == BLUE else q for i, q in read(home).items()})
    assert publish.homes(publish.places(lab.home)) == {BLUE: BLUE, by: BLUE, far: far}
    assert lab.go(by) == {} and set(lab.list()) == {BLUE, far} and not (lab.out / "worlds" / by).exists()
    assert lab.list()[BLUE]["within"] >= 340 and {q["id"] for q in json.loads((lab.out / "earth/index.json").read_text())} == {BLUE, by, far}
    assert lab.go(all_=True) == {} and lab.built == []


def test_one_bad_place_does_not_stop_the_rest(lab, monkeypatch):
    lab.go(BLUE)
    had = lab.list()[BLUE]
    put(lab.home, NEXT, name="Next door")
    put(lab.home, BLUE, within=300, touches=[{"fact": "house.wall_colour", "value": "white", "why": "seen"}])

    def make(q, home, out, patience=0):
        if q["name"] != "Next door":
            raise publish.Cannot("it could not be built:\n    | a source was shut")
        small(q, home, out)
    monkeypatch.setattr(publish, "make", make)
    wrong = lab.go(all_=True, jobs=2)
    assert list(wrong) == [BLUE] and lab.list()[BLUE]["path"] == had["path"] and (lab.out / had["path"] / "world.json").is_file() and NEXT in lab.list()
    assert "not begun" in lab.go(BLUE, minutes=-1)[BLUE]


def test_what_is_taken_out_goes_and_nothing_else(lab):
    put(lab.home, NEXT, name="Next door")
    lab.go(all_=True)
    mine = lab.out / "worlds" / "n35w006" / "my-own"
    mine.mkdir()
    shutil.rmtree(lab.home / NEXT)
    lab.go(NEXT)
    assert list(lab.list()) == [BLUE] and not (lab.out / "worlds" / NEXT).exists() and mine.is_dir()
    (lab.home / BLUE / "place.json").write_text("{}")  # a file that this Photocopy cannot read is no reason to take its world away
    lab.go("n35w006")
    assert BLUE in lab.list()
    shutil.rmtree(lab.home / BLUE)
    with pytest.raises(publish.Cannot, match="wrong folder"):
        lab.go(all_=True)
    assert BLUE in lab.list()


@pytest.mark.parametrize("bad", [dict(id="../../home"), dict(path="worlds/../../x/"), dict(was="/etc/")])
def test_a_list_that_leads_elsewhere_is_not_followed(lab, bad):
    lab.go(BLUE)
    q = lab.list()[BLUE]
    (lab.out / "worlds/index.json").write_text(json.dumps([q | bad]))
    with pytest.raises(publish.Cannot, match="not written by publish"):
        lab.go(BLUE)


def test_the_reviews_pictures_come_along(lab, tmp_path):
    r = tmp_path / "review"
    r.mkdir()
    drawn = dict(id=BLUE, of=hashlib.sha256((lab.home / BLUE / "place.json").read_bytes()).hexdigest())
    (r / "drawn.json").write_text(json.dumps(dict(drawn, of="0" * 64)))  # drawn from words that were turned back
    assert publish.pairs(r, lab.out, publish.places(lab.home), lab.home) is None and not (lab.out / "earth" / BLUE).exists()
    (r / "drawn.json").write_text(json.dumps(drawn))
    for n in (1, 2):
        for side in ("before", "after"):
            Image.new("RGB", (32, 20)).save(r / f"{side}-{n}.jpg")
    lab.go(BLUE, review=r)
    assert lab.list()[BLUE]["pairs"] == 2 and Image.open(io.BytesIO((lab.out / "earth" / BLUE / "after-2.jpg").read_bytes())).size == (32, 20)
    (r / "drawn.json").write_text(json.dumps(dict(id="../../elsewhere")))
    assert publish.pairs(r, lab.out, publish.places(lab.home), lab.home) is None


def test_pages_wants_a_whole_site(lab, tmp_path, monkeypatch):
    lab.go(BLUE)
    with pytest.raises(publish.Cannot, match="--site"):
        publish.pages(lab.out, lab.home)
    built = tmp_path / "built"
    (built / "worlds").mkdir(parents=True)
    (built / "index.html").write_text("hello")
    publish.site(built, lab.out)
    publish.pages(lab.out, lab.home)
    assert BLUE in lab.list()
    monkeypatch.setattr(publish, "PAGES", 100)
    with pytest.raises(publish.Cannot, match="1 GB"):
        publish.pages(lab.out, lab.home)
    shutil.rmtree(lab.out / lab.list()[BLUE]["path"])
    with pytest.raises(publish.Cannot, match="vanish"):
        publish.pages(lab.out, lab.home)


class Paper:
    """An `aws` that knows cp, sync and rm, with its bucket in a dictionary."""

    def __init__(self):
        self.has, self.did, self.shut = {}, [], False

    def __call__(self, cmd, env, **_):
        assert env["AWS_SECRET_ACCESS_KEY"] == "hush" and not any("hush" in c for c in cmd)
        verb, a, *rest = cmd[4:]
        if self.shut:
            return SimpleNamespace(returncode=1, stdout=b"", stderr=b"could not connect")
        cut = lambda s: s.removeprefix("s3://box/")
        if verb == "rm":
            self.did.append(("rm", cut(a)))
            self.has = {k: v for k, v in self.has.items() if not k.startswith(cut(a))}
        elif verb == "sync":
            from pathlib import Path
            self.did.append(("sync", cut(rest[0])))
            self.has |= {cut(rest[0]) + f.name: f.read_bytes() for f in Path(a).iterdir()}
        elif rest[0] == "-":
            if cut(a) not in self.has:
                return SimpleNamespace(returncode=1, stdout=b"", stderr=b"fatal error: An error occurred (404) when calling the HeadObject operation: Not Found")
            return SimpleNamespace(returncode=0, stdout=self.has[cut(a)], stderr=b"")
        else:
            to = cut(rest[0])
            self.did.append(("cp", to))
            from pathlib import Path
            p = Path(a)
            self.has |= {to + f.relative_to(p).as_posix(): f.read_bytes() for f in p.rglob("*") if f.is_file()} if "--recursive" in rest else {to: p.read_bytes()}
        return SimpleNamespace(returncode=0, stdout=b"", stderr=b"")


@pytest.fixture
def box(tmp_path):
    (tmp_path / "bin").mkdir()
    (tmp_path / "bin/aws").touch(0o755)
    paper = Paper()
    env = dict(PATH=str(tmp_path / "bin"), PHOTOCOPY_BUCKET="box", PHOTOCOPY_ENDPOINT="https://x", AWS_ACCESS_KEY_ID="me", AWS_SECRET_ACCESS_KEY="hush")
    return paper, lambda lab: publish.bucket(lab.out, lab.home, lambda *_: None, publish.Bucket(env, paper))


def test_a_host_gets_what_is_new_and_keeps_the_rest(lab, box):
    paper, send = box
    put(lab.home, NEXT, name="Next door")
    lab.go(all_=True)
    send(lab)
    there = lambda: {q["id"]: q for q in json.loads(paper.has["worlds/index.json"])}
    one = there()[BLUE]["path"]
    assert set(there()) == {BLUE, NEXT} and paper.did[-1] == ("cp", "worlds/index.json")  # nobody is sent to a world that is not there yet
    paths = [one]
    for n in (300, 350, 400):  # each time from an empty folder, as on a runner
        shutil.rmtree(lab.out)
        put(lab.home, BLUE, touches=[{"house": "35.1690,-5.2612", "height": n / 100, "why": "seen"}])
        lab.go(BLUE)
        paper.did.clear()
        send(lab)
        paths.append(there()[BLUE]["path"])
        assert set(there()) == {BLUE, NEXT} and len(json.loads(paper.has["atlas.json"])["worlds"]) == 2
    kept = {p for p in paths if p + "world.json" in paper.has}
    assert kept == set(paths[-2:])  # the last one stays for whoever is in it
    shutil.rmtree(lab.home / NEXT)
    send(lab)
    assert set(there()) == {BLUE} and not any(NEXT in k for k in paper.has)


def test_a_host_gets_the_common_files_before_the_worlds_that_name_them(lab, box):
    paper, send = box
    lab.go(BLUE)
    (lab.out / "files").mkdir(exist_ok=True)
    (lab.out / "files/3f2a9c.webp").write_bytes(b"brick")
    send(lab)
    assert paper.has["files/3f2a9c.webp"] == b"brick" and paper.did[0] == ("sync", "files/") and any(k.startswith("worlds/" + BLUE) for k in paper.has)


def test_a_host_that_does_not_answer_is_not_taken_for_an_empty_one(lab, box):
    paper, send = box
    lab.go(BLUE)
    paper.shut = True
    with pytest.raises(publish.Cannot, match="could not be read"):
        send(lab)
    assert not paper.did


def test_nothing_is_sent_without_a_host(lab):
    with pytest.raises(publish.Cannot, match="nothing was sent"):
        publish.Bucket({"PHOTOCOPY_BUCKET": "box"})
    publish.folder(lab.out, lab.home)


def test_the_key_follows_the_program(tmp_path):
    (tmp_path / "web").mkdir()
    (tmp_path / "a.py").write_text("1")
    was = publish.code(tmp_path)
    (tmp_path / "web/page.js").write_text("the viewer decides nothing here")
    assert publish.code(tmp_path) == was
    (tmp_path / "a.py").write_text("2")
    assert publish.code(tmp_path) != was


def test_only_the_one_that_is_named(lab):
    put(lab.home, NEXT, name="Next door")
    assert lab.go(BLUE) == {} and len(lab.built) == 2  # its touches may reach the place beside it
    shutil.rmtree(lab.out)
    assert lab.go(BLUE, only=True) == {} and len(lab.built) == 1 and set(lab.list()) == {BLUE}


def test_what_several_machines_built_is_laid_together(lab, tmp_path):
    put(lab.home, NEXT, name="Next door")
    one, two, whole = tmp_path / "one", tmp_path / "two", tmp_path / "whole"
    for to, i in ((one, BLUE), (two, NEXT)):
        assert publish.publish([i], to, lab.home, only=True, draw=lambda w, soft: b"\xff\xd8", say=lambda *_: None) == {}
        (to / publish.FILES).mkdir(exist_ok=True)
        (to / publish.FILES / f"{to.name}.webp").write_bytes(b"x")
    publish.join([one, two], whole, lab.home, say=lambda *_: None)
    rows = {q["id"]: q for q in json.loads((whole / "worlds/index.json").read_text())}
    assert set(rows) == {BLUE, NEXT} and all((whole / q["path"] / "world.json").is_file() for q in rows.values())
    assert {w["id"] for w in json.loads((whole / "atlas.json").read_text())["worlds"]} == {BLUE, NEXT}
    assert {f.name for f in (whole / publish.FILES).iterdir()} == {"one.webp", "two.webp"}
    publish.join([two], whole, lab.home, say=lambda *_: None)  # again, over what is there
    assert {q["id"] for q in json.loads((whole / "worlds/index.json").read_text())} == {BLUE, NEXT}
