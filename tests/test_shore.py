"""The sea's edge as a photo has it (strand.py), and walls that were scanned from the ground (bigwall.py)."""

import json
import math
from types import SimpleNamespace as S

import numpy as np
import pytest
import shapely

from photocopy import bigwall, bundle, cliffs, coast, parts, squeeze, strand, upright
from photocopy.camera import Camera
from photocopy.raster import Grid

from test_land import TOP, world


def beach():
    w = world(2.5)
    for r, g in [*enumerate(w.grids[:2]), (cliffs.WIDE, w.data["sheet"]["grid"])]:
        x, z = g.centres()
        cliffs.put(w, r, (np.where(x > -40, TOP, 1.5 + (x + 40) * .05) - w.origin_elevation).astype(np.float32))  # the survey's sea starts at x = -70
    return w


def shot(w, edge=-85.0):
    """A photo from the brink, looking out to sea: the water starts at x = `edge`, and a rock 6 m high and 8 m wide stands in it."""
    level = -w.origin_elevation
    c = Camera(1200, 900, -30.0, level + TOP + 1.6, 0.0, 270.0, -22.0, 0.0, 900.0)
    v, u = np.mgrid[0:900, 0:1200]
    ray = c.rays(np.column_stack([u.ravel() + .5, v.ravel() + .5]))
    t = np.where(ray[:, 1] < -1e-3, (level + strand.SWASH - c.y) / np.minimum(ray[:, 1], -1e-3), np.inf)
    x = c.x + ray[:, 0] * t
    k = np.where(np.isinf(t), parts.SKY, np.where(x < edge, parts.WATER, parts.SAND))
    s = (-100.0 - c.x) / ray[:, 0]
    y, z = c.y + ray[:, 1] * s - level, ray[:, 2] * s
    k[(y > 0) & (y < 6) & (np.abs(z - 5) < 4)] = parts.ROCK
    return c, (k.reshape(900, 1200).astype(np.uint8), np.ones((900, 1200), np.float32))


def test_the_waters_edge_is_where_the_photo_has_it():
    w = beach()
    coast.shape(w)
    cam, kinds = shot(w)
    told = strand.read(w, cam, kinds)
    assert told and len(told["rocks"]) == 1
    w = beach()
    w.data["strand"] = told
    coast.shape(w)
    x, z = w.grids[0].centres()
    sea = w.data["sea"][0]
    rows = np.flatnonzero(np.abs(z[:, 0] if z.ndim == 2 else z) < 25)
    line = [np.broadcast_to(x, sea.shape)[r][sea[r]].max() for r in rows]
    assert abs(np.median(line) + 85) < 2.5
    up = (w.ground[0] + w.origin_elevation)[rows][:, (np.broadcast_to(x, sea.shape)[0] > -83) & (np.broadcast_to(x, sea.shape)[0] < -72)]
    assert 0 < up.min() and up.max() < 1.5


def test_a_rock_in_the_surf_stands_as_the_photo_has_it():
    w = beach()
    coast.shape(w)
    q = strand.read(w, *shot(w))["rocks"][0]
    assert abs(q["top"] + w.origin_elevation - 6) < 1.3 and abs(q["z"] - 5) < 1
    assert abs(np.median(q["left"] + q["right"]) - 8) < 1.5
    w = beach()
    w.data["strand"] = dict(grid=w.grids[0], wet=np.zeros((256, 256), bool), dry=np.zeros((256, 256), bool), rocks=[q])
    coast.shape(w)
    upright.rounds(w)
    h = w.grids[0].sample(w.ground[0], q["x"], q["z"]) + w.origin_elevation
    assert 4.5 < float(h) < 7.6
    T = np.linspace(0, 2 * np.pi, 129)[:-1]
    R = strand.round_of(q, T)
    across = np.abs(np.sin(T) * q["side"][0] - np.cos(T) * q["side"][1]) > .995
    assert abs(np.median(R[4:8][:, across]) - 4) < .8


def test_nothing_new_is_left_alone():
    w = beach()
    coast.shape(w)
    cam, (k, p) = shot(w, -70.0)
    k[k == parts.ROCK] = parts.WATER
    assert strand.read(w, cam, (k, p)) is None


@pytest.fixture
def wall(tmp_path):
    """300 m of wall 160 m high along z = -200, looking south, with a pillar that stands 12 m out."""
    s, y = np.arange(0, 300, .5), np.arange(0, 160, .5)
    off = np.where(np.abs(s - 150) < 20, 12.0, 0.0)[None] - np.maximum(y - 120, 0)[:, None] * .5
    f = tmp_path / "wall.npz"
    np.savez(f, reflectance=np.full((len(y), len(s), 3), .3, np.float16), sure=np.full((len(y), len(s)), 255, np.uint8), plant=np.zeros((len(y), len(s)), bool), offset=off.astype(np.float32), cell=.5, y0=0.0,
             path_east_m=s - 150, path_south_m=np.full(len(s), -200.0), normal_east=np.zeros(len(s)), normal_south=np.ones(len(s)), origin=np.array([10.0, 20.0, 0]), credit=json.dumps([dict(author="A Surveyor", license="public domain")]))
    return f


def test_a_scanned_wall_is_hung_and_the_land_cut_back(wall, tmp_path):
    w = world(2.0)
    big, rest = bigwall.sort([wall])
    assert big == [wall] and not rest
    e = w.origin_elevation
    for g, h in zip(w.grids, w.ground):  # the survey's slope stands before the wall
        x, z = g.centres()
        h[:] = np.clip((-150 - z) * 1.6, 0, 160) - e
    s = w.data["sheet"]
    s["ground"][:] = np.clip((-150 - s["grid"].centres()[1]) * 1.6, 0, 160) - e
    bigwall.bring(w, big)
    h = lambda x, z: float(s["grid"].sample(s["ground"], x, z)) + e
    assert h(60, -190) < 5 and h(60, -170) < 40  # before the wall
    assert h(60, -290) > 150  # behind it
    assert bigwall.zone(w, np.array([[60.0, 60.0]]), np.array([[-198.0, -100.0]])).tolist() == [[True, False]]
    W = bundle.Writer(tmp_path)
    d = bigwall.pack(w, W)[0]
    assert d["columns"] * d["step"] == pytest.approx(300, abs=2) and (tmp_path / d["colour"]).is_file()
    o = np.frombuffer(squeeze.unpack((tmp_path / d["off"]).read_bytes()), np.uint16).reshape(d["rows"], d["columns"])
    out = d["out"][0] + (o - 1.0) * d["out"][1]
    assert abs(out[50, 150] - 12) < .2 and abs(out[50, 60]) < .2 and o[50, 60] > 0
    assert math.isclose(d["foot"], -e, abs_tol=.01)


def _limestone(beach=False, rock=True):
    g = Grid(128, 256, 0, 0)
    x, z = g.centres()
    f = lambda geom, c: S(geom=geom, props={"class": c})
    land = [f(shapely.box(-100, -40, 100, -5), "bare_rock")] * rock + [f(shapely.box(40, 0, 90, 20), "beach")] * beach
    sand = (z > 0) & (z < 20)
    return S(grids=[g, g], data={"near": {"land": land}, "sand": {0: sand, 1: sand}}), sand


def test_a_strip_before_bare_rock_is_that_rock_unless_the_map_has_a_beach_there():
    w, sand = _limestone()
    assert coast.rocky(w, 0, sand)[sand].mean() > .8 and coast.rocky(w, 1, sand)[sand].mean() > .8
    w, sand = _limestone(beach=True)
    bare = coast.rocky(w, 0, sand)
    g = w.grids[0]
    x, _ = g.centres()
    assert not bare[sand & (x > 40) & (x < 90)].any() and bare[sand & (x < 20) & (x > -100)].all()
    w, sand = _limestone(rock=False)
    assert not coast.rocky(w, 0, sand).any()


def test_limestone_is_not_as_dark_as_the_brush_on_it():
    w = lambda **q: S(fact=lambda k: S(shares=q) if k == "rock" else None)
    assert .24 < cliffs._unsoiled(w(karst=.6, limestone=.38), .15, 0) < .3
    assert cliffs._unsoiled(w(karst=.6, limestone=.38), .34, 0) == pytest.approx(.34)  # what was seen pale stays as it was seen
    assert cliffs._unsoiled(w(granite=.9), .15, 0) == .15 and cliffs._unsoiled(w(karst=1.), .15, 1.) == pytest.approx(.15)



@pytest.mark.parametrize("rock, bare", [("gneiss", True), ("chalk", False)])
def test_turf_ends_some_steps_before_the_waves_of_a_hard_coast(rock, bare):
    """Reine's islets were green down to the water, like pancakes."""
    from photocopy import surface
    g = Grid(512., 128)
    x, z = g.centres()
    sea = (x > 0) & (np.hypot(x - 200, z) > 40)
    house = S(geom=shapely.box(-30, 95, -4, 105), props={})
    w = S(grids=[None, g], data={"sea": {1: sea}, "mid": {"building": [house]}}, fact=lambda k: S(value=rock))
    k = coast.washed(w, 1, np.where(sea, surface.BED, surface.GRASS).astype(np.uint8))
    at = lambda px, pz: k[int((pz + 512) / 8), int((px + 512) / 8)]
    assert (at(-4, -200) == surface.ROCK) == bare and at(-20, -200) == surface.GRASS
    assert at(-4, 100) == surface.GRASS  # somebody's garden
    islet = np.hypot(x - 200, z) < 40
    assert ((k[islet] == surface.ROCK).mean() > .5) == bare and at(200, 0) == surface.GRASS and (k[sea] == surface.BED).all()


def test_a_harbours_streets_and_its_yard_are_no_beach():
    from photocopy.sources.overture import Feature
    g = Grid(60, 120)
    x, z = g.centres()
    way = lambda pts, **p: Feature(shapely.LineString(pts), {"class": "service", "subtype": "road", **p})
    near = {"segment": [way([(-20, a), (20, a)]) for a in (-10, 4)] + [way([(-20, 40), (20, 40)], road_surface=[{"value": "sand", "between": None}])]}
    on = coast._trodden(S(data={"near": near}), g, x > 15)
    at = lambda a, b: on[int(b + 60), int(a + 60)]
    assert at(0, -10) and at(0, 4) and at(0, -3)  # the lanes, and the yard between them
    assert not at(18, 4) and not at(0, 40) and not at(0, -30)  # not the sea, nor a track over the sand, nor the shore beside them
