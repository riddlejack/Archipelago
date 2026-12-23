"""A whole world built from the made-up valley, and the folder it is written to."""

import ast
import json
import re
import sys
from pathlib import Path

import numpy as np
import pytest

import place
from photocopy import sight, surface
from photocopy.gltf import Bundle

ROOT = Path(__file__).parent.parent


@pytest.fixture(scope="module")
def doc(bundle):
    return json.loads((bundle / "world.json").read_text())


def test_the_ground_is_where_it_should_be(world):
    rng = np.random.default_rng(0)
    base = float(place.elevation(0, 0))
    assert float(world.height(0, 0)[0]) == pytest.approx(0, abs=0.05)
    from photocopy.geo import drop
    for reach, within in ((180, 0.1), (3500, 0.5), (30000, 12)):
        x, z = rng.uniform(-reach, reach, (2, 400))
        dry = (x + 150) ** 2 + (z - 210) ** 2 > 130**2
        want = place.elevation(x, z) - base - drop(x * x + z * z)
        assert np.percentile(np.abs(world.height(x, z) - want)[dry], 95) < within


def test_materials(world):
    k, g = world.data["classes"][0], world.data["fine"]
    at = lambda x, z: k[tuple(int(round(float(v))) for v in g.rc(x, z))]
    assert at(-40, -74) == surface.ASPHALT
    assert at(-60, 20) == surface.GRASS
    assert at(-150, 210) == surface.BED


def test_the_lake_is_level_and_has_depth(world):
    lake = next(q for q in world.data["water"] if q["name"] == "Mirror Lake")
    assert lake["level"] is not None
    assert float(world.height(-150, 210)[0]) < lake["level"] - 1


def test_every_house_stands_at_its_height(world):
    spans = {s[0]: s for s in world.data["buildings"]["spans"]}
    assert len(spans) == 19
    ground = float(world.height(126, -65)[0])
    assert spans["church"][7] - ground == pytest.approx(24, abs=2)
    P, T = world.data["buildings"]["position"], world.data["buildings"]["index"]
    assert np.isfinite(P).all() and T.max() < len(P)


def test_no_tree_grows_in_a_house_a_road_or_the_lake(world):
    T = world.data["trees"]
    assert len(T) > 1000
    x, z = T[:, 0], T[:, 2]
    near = world.grids[0].contains(x, z)
    k, g = world.data["classes"][0], world.data["fine"]
    r, c = (np.clip(np.rint(v).astype(int), 0, g.n - 1) for v in g.rc(x[near], z[near]))
    assert np.isin(k[r, c], (surface.ASPHALT, surface.PAVING, surface.BED)).mean() < 0.02


def test_what_was_made_up_says_so(world):
    how = {r["part"]: r["how"] for r in world.receipt}
    assert how["facades"] == "invented" and how["near terrain"] == "surveyed" and how["building outlines"] == "mapped"
    assert set(how.values()) <= {"surveyed", "mapped", "inferred", "invented"}


def test_the_folder_holds_what_the_document_names(bundle, doc):
    from photocopy.export import files_in
    names = files_in(doc, bundle)
    assert {"height0.gzb", "colour3.webp", "trees.gzb", "b_pos.gzb", "marks.webp"} <= set(names)
    assert not [f.name for f in bundle.iterdir() if f.name not in names and f.name not in ("world.json", "build.pkl", "dossier.json")]
    assert doc["credits"] and doc["streets"] and doc["things"][0][0] == "lamp"
    assert "Mirror Lake" in [b["name"] for b in doc["water"]["bodies"]]


def test_heights_survive_packing(world, bundle, doc):
    b = Bundle(doc, {f.name: f.read_bytes() for f in bundle.glob("height*.gzb")})
    for i, (r, a) in enumerate(zip(doc["rings"], world.ground)):
        a = world.data.get("under", {}).get(i, a)  # behind a cliff's own mesh the ground is sunk out of its way
        step = (r["height"]["max"] - r["height"]["min"]) / 65535
        assert np.abs(b.heights(r["height"]) - a).max() <= step * 0.51 + 1e-3


def test_the_skyline_seen_is_the_skyline_there(world, camera):
    from photocopy.geo import drop
    f = sight.fan(world, camera.position, 0, 359, 1.0, what="ground")
    d, off = np.geomspace(300, 90000, 3000), []
    for i in range(0, 360, 24):
        a = np.radians(f.az[i])
        x, z = camera.x + np.sin(a) * d, camera.z - np.cos(a) * d
        y = place.elevation(x, z) - place.elevation(0, 0) - drop(x * x + z * z) - camera.y
        off.append(abs(f.skyline[i] - np.degrees(np.arctan2(y, d)).max()))
    # a summit sharper than the raster is allowed to lose its very tip
    assert np.percentile(off, 80) < 0.12 and max(off) < 0.6


def test_what_is_hidden_is_not_seen(world, camera):
    f = sight.fan(world, camera.position, 0, 359.5, 0.5)
    house = place.FEATURES["building"][4].geom.centroid
    way = np.array([house.x - camera.x, house.y - camera.z])
    spot = lambda k: [camera.x + way[0] * k, float(world.height(camera.x + way[0] * k, camera.z + way[1] * k)[0]) + 0.3, camera.z + way[1] * k]
    front, behind = f.sees(np.array([spot(0.7), spot(1.25)]))
    assert front and not behind


def test_everything_the_builder_imports_is_asked_for():
    """A missing package shows up here and not two minutes into somebody's first world."""
    wanted = (ROOT / "pyproject.toml").read_text().lower()
    names = dict(cv2="opencv-python-headless", PIL="pillow", pillow_heif="pillow-heif", pxr="usd-core")
    missing = set()
    for f in (ROOT / "photocopy").rglob("*.py"):
        if f.name in ("open_in_blender.py", "open_in_unreal.py"):  # those programs' own Python runs them
            continue
        for n in ast.walk(ast.parse(f.read_text())):
            mods = [a.name for a in n.names] if isinstance(n, ast.Import) else [n.module] if isinstance(n, ast.ImportFrom) and not n.level else []
            for m in (q.split(".")[0] for q in mods if q):
                if m not in sys.stdlib_module_names and not re.search(rf"^\s*\"{names.get(m, m).lower()}\b", wanted, re.M):
                    missing.add(m)
    assert not missing


def test_everybody_is_credited():
    from photocopy.sources import canopy, dem, imagery, lidar, overture, weather
    page = (ROOT / "CREDITS.md").read_text()
    for name, _ in [*dem.CREDIT.values(), *imagery.CREDIT.values(), lidar.CREDIT, canopy.CREDIT, overture.CREDIT, weather.CREDIT, weather.ERA5_CREDIT]:
        assert name.split(" (")[0] in page, name
    baked = set(re.findall(r'scan\("(\w+)"', (ROOT / "viewer/tools/detail.py").read_text()))
    assert baked and all(f"polyhaven.com/a/{n}" in page for n in baked)


def test_tiles_are_found_by_number():
    """The numbers a PMTiles archive files its tiles under, and heights that melt nowhere into the sea."""
    from photocopy.sources import mapterhorn as M
    assert [M._id(*q) for q in ((0, 0, 0), (1, 0, 0), (1, 0, 1), (1, 1, 1), (1, 1, 0), (2, 0, 0))] == [0, 1, 2, 3, 4, 5]
    assert M._id(12, 3423, 1763) == 19078479  # from the format's own test


def test_the_ground_under_treetops():
    from photocopy.raster import Grid
    from photocopy.sources import dem
    g = Grid(128, 256)
    x, z = g.centres()
    leaves = np.where(np.hypot(x, z) < 60, 20.0, 0).astype(np.float32)
    seen = dem.Ground((x * .1 + leaves).astype(np.float32), np.full(x.shape, 2.0), np.ones(x.shape, bool), [])
    assert np.abs(dem.bare(seen, g, leaves, None) - x * .1)[np.hypot(x, z) < 40].max() < 3
    laser = dem.Ground(seen.height, seen.native, np.zeros(x.shape, bool), [])
    assert (dem.bare(laser, g, leaves, None) == seen.height).all()


def test_what_a_coarse_survey_of_a_town_is_off_by_is_carried_on_past_the_fine_one():
    from photocopy.raster import Grid
    from photocopy.sources import dem
    g, wide = Grid(256, 512), Grid(1024, 256)
    x, z = g.centres()
    X, Z = wide.centres()
    kerbs = .1 * (np.random.default_rng(1).random(x.shape) - .5)
    fine = dem.Ground(np.where(x < 100, kerbs, 9).astype(np.float32), np.ones(x.shape, np.float32), np.zeros(x.shape, bool), ["mapterhorn"])
    assert dem.told(fine, g)[:, :300].mean() > .95 and not dem.told(fine, g)[:, 400:].any()  # though it goes by the fine one's name all over
    town = np.ones(X.shape, np.float32)
    off, sure = dem.carried(fine, g, np.full(X.shape, 9, np.float32), wide, town)
    assert abs(wide.sample(off, np.array([0., 200.]), np.array([0., 0.])) - 9).max() < 1.5
    assert sure[256, 100] == 1 and sure[256, 420] == 0
    assert dem.carried(fine, g, np.full(X.shape, 9, np.float32), wide, town * 0) is None  # no town, nothing to say
    assert dem.carried(fine, g, np.zeros(X.shape, np.float32), wide, town) is None  # and here the two agree


def test_a_photo_older_than_the_satellite_still_gets_its_colours(monkeypatch):
    from photocopy.sources import imagery
    asked = []
    monkeypatch.setattr(imagery, "_prefixes", lambda p: asked.append(p) or [])
    imagery.scenes("18TWL", 10, 1995)
    assert any("/2018/10/" in p for p in asked)
