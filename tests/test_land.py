"""Cliffs, beaches, beds and roads, on made-up shores whose answers are known."""

from datetime import datetime, timezone

import numpy as np
import pytest
import shapely
from scipy import ndimage

import place  # noqa: F401  (puts the repository on the path)
from photocopy import build, bundle, cliffs, coast, geo, gltf, relief, surface
from photocopy.raster import Grid
from photocopy.sources import overture

TOP = 45.0  # metres from the beach to the clifftop


def shore(x, z):
    """Land to the east, 45 m up; sea to the west; the face runs along x = -40, in and out by ten metres."""
    return np.where(x > -40 + 10 * np.sin(z / 45), TOP + 1.5 * np.sin(x / 60), -3.0)


def world(native=30.0):
    """What `gather` would hand over: the shore seen by a survey with a point every `native` metres, blurred as such surveys are."""
    w = build.World(geo.Frame(10.0, 20.0), datetime(2025, 6, 1, 12, tzinfo=timezone.utc), None)
    w.grids = [Grid(128, 256), Grid(1024, 256), Grid(4096, 256), Grid(16384, 128)]
    sheet = Grid(512, 512)

    def seen(g):
        s = native / 2.4 / g.cell
        return ndimage.gaussian_filter(shore(*g.centres()), s).astype(np.float32) if s > .3 else shore(*g.centres()).astype(np.float32)
    e0 = float(w.grids[0].sample(seen(w.grids[0]), 0.0, 0.0))
    w.origin_elevation, w.ground = e0, [seen(g) - e0 for g in w.grids]
    ocean = overture.Feature(shapely.box(-9000, -9000, -40, 9000), dict(id="sea", names=None, subtype="ocean", **{"class": "ocean"}))
    w.data = dict(sheet=dict(grid=sheet, ground=seen(sheet) - e0, native=np.full((512, 512), native, np.float32)), native=[np.full((g.n, g.n), native, np.float32) for g in w.grids],
                  covers=[np.full((g.n, g.n), 30, np.uint8) for g in w.grids], canopy=[None] * 3, scans=[None, None], near=dict(water=[ocean]), mid=dict(water=[ocean]))
    w.data["sats"] = [np.full((g.n, g.n, 3), (.25, .2, .14), np.float32) for g in w.grids]
    for g, s in zip(w.grids, w.data["sats"]):
        x, _ = g.centres()
        s[x < -70] = (.02, .05, .07)  # deep water; between that and the map's coast lies sand
    return w


def painted(w):
    w.data["colours"] = [s.copy() for s in w.data["sats"]]
    w.data["classes"] = [np.where(w.data["cliff"].get(r, np.zeros((g.n, g.n), bool)), surface.ROCK, surface.GRASS).astype(np.uint8) for r, g in enumerate(w.grids)]
    return w


def test_a_coarse_survey_gets_its_cliff_back():
    w = world()
    before = w.ground[0].copy()
    coast.shape(w)
    cliffs.sharpen(w)
    g, h = w.grids[0], w.ground[0]
    steep = lambda a: np.hypot(*np.gradient(a, g.cell)).max()
    assert steep(h) > 1.8 * steep(before)
    assert abs(h[128, 128] - before[128, 128]) < .3  # not under the photographer
    x, z = g.centres()
    behind = x > 25
    assert np.abs(h - before)[behind].max() < 1  # nor the land behind
    assert any(r["part"].startswith("cliff") for r in w.receipt)


def test_dry_sand_in_front_of_the_mapped_coast():
    w = world()
    w.ground = [np.where(g.centres()[0] < -40, -3 - w.origin_elevation, a).astype(np.float32) for g, a in zip(w.grids, w.ground)]
    coast.shape(w)
    g = w.grids[0]
    x, z = g.centres()
    level = -w.origin_elevation
    beach = (x > -66) & (x < -46)
    assert w.data["dry"][0][beach].mean() > .9 and w.data["sand"][0][beach].mean() > .9
    up = (w.ground[0] - level)[beach]
    assert up.min() > 0 and np.median(up) < 4
    assert not w.data["dry"][0][x < -85].any()
    assert (w.ground[0] - level)[x < -85].max() <= 0.01


@pytest.fixture(scope="module")
def faced():
    w = world(native=2.0)
    cliffs.find(w)
    painted(w)
    cliffs.skin(w)
    return w


def test_the_face_is_found_and_only_the_face(faced):
    g, m = faced.grids[0], faced.data["cliff"][0]
    x, z = g.centres()
    edge = -40 + 10 * np.sin(z / 45)
    assert m.sum() > 200
    assert np.abs(x - edge)[m].max() < 9


def test_rock_stands_on_the_survey(faced):
    points = np.concatenate([t[0] for t in faced.data["cliffs"]])
    assert len(points) > 5000
    assert points[:, 1].max() < faced.ground[0].max() + .5  # nothing above the brink
    near = points[np.abs(points[:, 2]) < 100]
    edge = -40 + 10 * np.sin(near[:, 2] / 45)
    assert np.abs(near[:, 0] - edge).max() < 11  # a few metres of ledge, and no more
    faces = np.concatenate([t[1] for t in faced.data["cliffs"]])
    assert np.allclose(np.linalg.norm(faces, axis=1), 1, atol=1e-3)
    assert faces[:, 0].mean() < -.3  # they look out to sea


def test_cliffs_survive_being_packed(faced, tmp_path):
    out = bundle.Writer(tmp_path)
    doc = cliffs.pack(faced, out)
    assert sum(t["quads"] for t in doc["tiles"]) == sum(len(t[4]) for t in faced.data["cliffs"])
    g = gltf.Glb()
    b = gltf.Bundle(dict(cliffs=doc), {f.name: f.read_bytes() for f in tmp_path.iterdir()})
    gltf.add_cliffs(g, b, g.node("root"))
    lo = np.min([a["min"] for a in g.doc["accessors"] if "min" in a and a["max"][1] > 2 or "min" in a and a["min"][1] < -5], axis=0)
    want = np.concatenate([t[0] for t in faced.data["cliffs"]]).min(0)
    assert np.allclose(lo, want, atol=.05)


def test_a_ball_is_meshed_round():
    n = 24
    p = np.indices((n, n, n)) - (n - 1) / 2
    at, quads = cliffs._nets((np.sqrt((p**2).sum(0)) - 8).astype(np.float32))
    r = np.linalg.norm(at - (n - 1) / 2, axis=1)
    assert np.abs(r - 8).max() < .3
    _, uses = np.unique(np.sort(np.concatenate([quads[:, [i, (i + 1) % 4]] for i in range(4)]), 1), axis=0, return_counts=True)
    assert (uses == 2).all()  # closed
    a, b, c = (at[quads[:, i]] for i in range(3))
    out = np.einsum("ij,ij->i", np.cross(b - a, c - a), a - (n - 1) / 2)
    assert (out > 0).all() or (out < 0).all()


def test_beds_are_told_from_folds():
    g = Grid(2048, 1024)
    x, z = g.centres()
    rng = np.random.default_rng(3)
    rough = lambda metres: (lambda a: a / a.std())(ndimage.gaussian_filter(rng.standard_normal(x.shape), metres / g.cell))
    smooth = 700 * np.exp(-np.hypot(x, z) / 900) + 60 * rough(220) + 6 * rough(30)
    step = 40.0
    t = (smooth / step) % 1
    benches = (np.floor(smooth / step) + np.clip((t - .5) / .3 + .5, 0, 1)) * step
    assert relief.layered(benches, g.cell) > .8
    assert relief.layered(smooth, g.cell) < .4


def test_a_road_changes_its_surface_where_the_map_says():
    seg = overture.Feature(shapely.LineString([(0, 0), (100, 0)]), {"class": "residential", "subtype": "road", "road_surface": [dict(value="paved", between=[0.0, .6])]})
    (a, first), (b, rest) = surface._surfaces(seg)
    assert (round(a.length), first, round(b.length), rest) == (60, surface.ASPHALT, 40, None)
    g, cover = Grid(64, 256), np.full((256, 256), 30, np.uint8)
    over = dict(segment=[seg])
    surface.country(g, cover, over)
    k = surface.classify(g, cover, np.zeros((256, 256), np.float32), over)
    j = 128
    assert k[j, 128 + 40] == surface.ASPHALT and k[j, 128 + 126] in (surface.GRAVEL, surface.GRASS)
    assert (k == surface.GRAVEL).any() and k[10, 10] == surface.GRASS
