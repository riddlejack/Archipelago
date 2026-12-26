"""Cliffs, beaches, beds and roads, on made-up shores whose answers are known."""

from datetime import datetime, timezone
from types import SimpleNamespace

import numpy as np
import pytest
import shapely
from scipy import ndimage

import place  # noqa: F401  (puts the repository on the path)
from photocopy import build, bundle, cliffs, column, coast, geo, gltf, relief, surface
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


def test_the_finest_square_meets_the_sheet_round_it():
    """A coarse survey's wall that crosses the near square's edge was mended there from half of what lies round it, and stood tens of metres off the sheet outside."""
    w = world()
    coast.shape(w)
    cliffs.sharpen(w)
    g, q = w.grids[0], w.data["sheet"]
    x, z = g.centres()
    off = np.abs(w.ground[0] - q["grid"].sample(q["ground"], x, z))
    rim = np.maximum(np.abs(x), np.abs(z)) > g.half * .985
    assert off[rim].max() < 1.5


def test_a_bridge_the_survey_took_for_ground_is_no_rock_in_the_sea():
    # Copenhagen: a survey nobody had cleared of houses, with the harbour bridge in it as a ridge three metres high: a cliff from quay to quay
    w = world()
    for g, h in zip(w.grids, w.ground):
        x, z = g.centres()
        h[:] = np.maximum(h, np.where(x < -52, 7 * np.exp(-(z / 16) ** 2) - 2 + -w.origin_elevation, -99))
    line = shapely.LineString([(-900, 0), (-30, 0)])
    bridge = overture.Feature(line, dict(id="b", names=None, subtype="road", road_flags=[dict(values=["is_bridge"])], **{"class": "cycleway"}))
    bare = [h.copy() for h in w.ground]
    g = w.grids[0]
    x, z = g.centres()
    out = (x < -75) & (np.abs(z) < 12)
    coast.shape(w)
    assert w.data["skerry"][out].mean() > .3  # with no bridge there it is a rock, as good as any
    w.ground = bare
    w.data["near"]["segment"] = w.data["mid"]["segment"] = [bridge]
    coast.shape(w)
    assert not w.data["skerry"][out].any() and (w.ground[0] + w.origin_elevation)[out].max() < .2


def test_ground_told_level_keeps_its_height_beside_a_cliff():
    w = world()
    shelf = shapely.box(-50, 30, -25, 60)  # someone looked, and laid a ledge half way up the face
    coast.shape(w)
    for grid, h in ((w.grids[0], w.ground[0]), (w.data["sheet"]["grid"], w.data["sheet"]["ground"])):
        h[surface.rasterize([(shelf, 1)], grid) > 0] = -20
    w.data["told_level"] = [shelf]
    cliffs.sharpen(w)
    x, z = w.grids[0].centres()
    on = (x > -48) & (x < -27) & (z > 32) & (z < 58)
    assert np.abs(w.ground[0][on] + 20).max() < 1  # (it was lifted by 17 m)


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


def test_a_rock_in_the_harbour_of_a_town_is_rock():
    w = world(native=1.0)
    g = w.grids[0]
    x, z = g.centres()
    stack = np.hypot(x + 85, z)
    w.ground[0] = np.maximum(w.ground[0], np.clip((9 - stack) * 2.2, -3, 9) - w.origin_elevation).astype(np.float32)
    w.data["covers"][0][:] = 50  # the town's own cover, up to the water and beyond
    w.data["sats"][0][stack < 14] = (.03, .09, .05)  # weed and shallows, green from above
    cliffs.find(w)
    assert not w.data["cliff"][0][stack < 9].any()  # (a map that knows no sea can't tell)
    w.data["ocean"] = True
    cliffs.find(w)
    m = w.data["cliff"][0]
    assert m[stack < 9].mean() > .4 and not m[x > -22].any()  # (the face itself is forty-five metres high: rock too, whoever lives on it)


def test_a_gorge_through_a_town_is_rock_and_a_step_in_its_streets_is_a_wall():
    w = world(native=1.0)
    g = w.grids[0]
    x, _ = g.centres()
    w.data["covers"][0][:] = 50
    w.ground[0] = np.where(x > 20, 0, np.where(x > -20, -60, -12)).astype(np.float32)  # sixty metres deep, and further off a step of
    w.ground[0][:, :40] = -20  # eight
    cliffs.find(w)
    m = w.data["cliff"][0]
    assert m[:, np.abs(x[0] - 20) < 2].any(1).mean() > .9 and m[:, np.abs(x[0] + 20) < 2].any(1).mean() > .9
    assert not m[:, 34:46].any()


def test_a_slope_of_known_beds_is_a_cliff_though_it_leans_back_but_no_path_across_it():
    w = world(native=1.0)
    g = w.grids[0]
    x, z = g.centres()
    w.ground[0] = (np.clip(x - 40, 0, 30) * 1.27 + .9 * np.sin(np.clip(x - 40, 0, 30)) + w.ground[0] * 0).astype(np.float32)  # as steep as 52 degrees, thirty metres of it, in small steps
    on = (x > 46) & (x < 64) & (np.abs(z) < 60)
    cliffs.find(w)
    assert not w.data["cliff"][0][on].any()  # a survey this fine has it as ground
    w.data["told"] = {"beds": (76., 315.)}
    cliffs.find(w)
    assert w.data["cliff"][0][on].mean() > .55
    w.data["near"]["segment"] = [overture.Feature(shapely.LineString([(55, -100), (55, 100)]), {"id": "lane", "subtype": "road", "class": "footway"})]
    cliffs.find(w)
    assert not w.data["cliff"][0][(np.abs(x - 55) < 1) & (np.abs(z) < 60)].any()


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


def test_an_export_wears_the_photographed_stone(faced, tmp_path):
    from photocopy import strata
    H, W = 96, 256
    rows = np.linspace(.1, .5, H)[:, None, None] * np.ones((1, W, 3))  # light at the foot
    rock = faced.data["rock"]
    faced.data["stone"] = rock.stone = dict(rgb=rows.astype(np.float32), out=np.zeros((H, W), np.float32), top=60.0, px=1.0, slide=[7.0 * k for k in range(strata.WAYS)], true=True, mean=np.full(3, .3))
    try:
        doc = cliffs.pack(faced, bundle.Writer(tmp_path))
    finally:
        faced.data["stone"] = rock.stone = None
    g = gltf.Glb()
    gltf.add_cliffs(g, gltf.Bundle(dict(cliffs=doc), {f.name: f.read_bytes() for f in tmp_path.iterdir()}), g.node("root"))
    d = g.doc
    worn = [q for q in d["meshes"][0]["primitives"] if "TEXCOORD_0" in q["attributes"]]
    assert worn and d["samplers"][d["textures"][0]["sampler"]] == dict(magFilter=9729, minFilter=9987, wrapS=10497, wrapT=33648)
    read = lambda i: np.frombuffer(g.parts[d["accessors"][i]["bufferView"]], np.float32)[:d["accessors"][i]["count"] * int(d["accessors"][i]["type"][3:])].reshape(d["accessors"][i]["count"], -1)
    for q in worn:
        at, uv = read(q["attributes"]["POSITION"]), read(q["attributes"]["TEXCOORD_0"])
        assert np.allclose(uv[:, 1], (60 - at[:, 1]) / H, atol=1e-3)
    assert sum(d["accessors"][q["indices"]]["count"] for q in d["meshes"][0]["primitives"]) == 6 * sum(t["quads"] for t in doc["tiles"])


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


def test_the_pile_of_beds_is_read_off_the_land():
    """Benches that dip to the east, red where they stand as cliffs and pale where they lie as slopes, seen by a satellite ten metres to a pixel."""
    g = Grid(2048, 512)
    x, z = g.centres()
    rng = np.random.default_rng(5)
    rough = lambda metres: (lambda a: a / a.std())(ndimage.gaussian_filter(rng.standard_normal(x.shape), metres / g.cell))
    smooth = 900 * np.exp(-np.hypot(x, z) / 1100) + 70 * rough(260)
    step, dip = 80.0, .02
    t = ((smooth + dip * x) / step) % 1
    h = ((np.floor((smooth + dip * x) / step) + np.clip((t - .5) / .3 + .5, 0, 1)) * step - dip * x + 3 * rough(60)).astype(np.float32)
    c = column.learn(h, x, z, g.cell)
    assert c["told"] > .5 and c["dip"][0] == pytest.approx(dip, abs=.004) and abs(c["dip"][1]) < .004
    s = c["low"] + (np.arange(len(c["hard"])) + .5) * column.BIN
    at = np.abs((s / step) % 1 - .5)
    known = c["much"] > 100
    assert c["hard"][known & (at < .1)].mean() > .15 > 0 > c["hard"][known & (at > .35)].mean()
    red, pale = np.array([.40, .16, .10]), np.array([.36, .33, .27])
    kind = column._kind(h, g.cell)[..., None]
    light, _ = column._light(h, g.cell, 60, 2.2)
    sat = np.stack([ndimage.gaussian_filter((red * kind + pale * (1 - kind))[..., b], 5.5 / g.cell) for b in range(3)], -1) * light[..., None]
    cliff, slope = column.colours(c, h, g.cell, sat.astype(np.float32), 60, 2.2)
    ratio = lambda q, m: float(np.median((q[:, 0] / q[:, 2])[m]))
    assert ratio(cliff, known & (at < .08)) > 2.4 and ratio(slope, known & (at > .4)) < 1.6


def test_a_red_wall_without_beds_is_no_gray_basement():
    """Horseshoe Bend: three hundred metres of dune sand have no beds that a height would tell, and came out gray below a line."""
    g = Grid(1024, 256)
    x, z = g.centres()
    h = (np.clip(np.hypot(x, z) - 200, 0, 350) * 1.).astype(np.float32)
    n = int(h.max() / column.BIN) + 2
    s = (np.arange(n) + .5) * column.BIN
    old = (s < 180).astype(np.float32)
    light = column._light(h, g.cell, 60, 2.2)[0][..., None]
    for low, gray in (([.31, .19, .13], 0), ([.24, .19, .15], 1)):
        c = dict(hard=np.zeros(n, np.float32), low=0., on=(h > 2) & (h < 345), y=h, old=old.copy(), told=1.)
        sat = np.where((h < 180)[..., None], np.array(low), np.array([.36, .19, .11])) * light
        out = column.colours(c, h, g.cell, sat.astype(np.float32), 60, 2.2)
        foot, top = (out[0][(s > a) & (s < b)].mean(0) for a, b in ((40, 140), (220, 320)))
        assert c["gay"] > .3 and c["grey"].max() == gray
        assert (foot[0] / foot[1] > 1.6) == (gray == 0) and top[0] / top[1] > 1.8
    # in a desert the slopes are as red as the sand on them, and where it rains they are what was seen
    seen = np.tile(np.array([.31, .19, .13], np.float32), (2, 5, 1))
    red = column._ruddy(seen)
    assert np.allclose(column._of_iron(red, seen, 0.), red, atol=1e-5)
    dry = column._of_iron(np.stack([red[0] * [1.8, 1, .8], red[1]]).astype(np.float32), seen, 1.)
    assert (dry[1][:, 0] / dry[1][:, 1] > 2.1).all() and (dry[0][:, 0] / dry[0][:, 1] < 3.05).all()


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


def close_by(monkeypatch, dense=8.0):
    """A plain with a kerb 15 cm high, seen by a laser good to 2 cm."""
    from photocopy import close
    from photocopy.sources import lidar
    kerb = lambda x, z: 2 + .02 * x + .15 * (x > 3.4)
    w = world(1.0)
    w.grids[0] = Grid(512, 1024)
    w.origin_elevation = 0.0
    w.ground[0] = np.mean([kerb(w.grids[0].centres()[0] + d, 0) for d in (-.4, -.2, 0, .2, .4)], 0).astype(np.float32)
    w.data["survey"], w.data["scans"], w.data["lidar"] = w.ground[0].copy(), [True, None], "made up"
    rng = np.random.default_rng(1)

    def fetch(survey, frame, half, spacing, cx, cz):
        n = int(dense * (2 * half) ** 2)
        x, z = rng.uniform(-half, half, (2, n)) + [[cx], [cz]]
        y = kerb(x, z) + rng.normal(0, .02, n) + geo.drop(x * x + z * z)
        return lidar.Points(x, y, z, np.full(n, 2), *np.ones((3, n)))
    monkeypatch.setattr(lidar, "surveys", lambda f: [lidar.Survey("made up", "", 2024, dense)])
    monkeypatch.setattr(lidar, "fetch", fetch)
    return w, kerb, close


def test_a_dense_laser_shows_a_kerb_close_by(monkeypatch):
    w, kerb, close = close_by(monkeypatch)
    x, z = np.meshgrid(np.r_[2:2.9:.1, 4:4.8:.1], np.arange(-40, 40, .5))
    before = np.abs(w.height(x.ravel(), z.ravel()) - kerb(x, z).ravel()).mean()
    assert close.lay(w)
    after = np.abs(w.height(x.ravel(), z.ravel()) - kerb(x, z).ravel())
    assert after.mean() < .02 and after.mean() < before
    x = np.linspace(127.2, 128, 9)  # and it runs into the near ring without a step
    assert np.abs(close.more(w, x, x * 0)).max() < 1e-3
    assert w.receipt[-1]["how"] == "surveyed"


def test_what_is_done_to_the_near_ring_is_done_close_by(monkeypatch):
    w, kerb, close = close_by(monkeypatch)
    close.lay(w)
    w.ground[0][500:524, 500:530] -= 1.5  # a ditch is dug through the kerb
    x, z = np.linspace(-5, 8, 40), np.zeros(40)
    assert np.allclose(w.height(x, z), w.grids[0].sample(w.ground[0], x, z), atol=1e-6)


def test_a_thin_laser_is_left_at_a_metre(monkeypatch):
    w, _, close = close_by(monkeypatch, 1.5)
    assert not close.lay(w) and "close" not in w.data


def test_the_fine_square_follows_a_second_photographer(monkeypatch):
    w, _, close = close_by(monkeypatch)
    close.lay(w)
    assert not close.follow(w, 12, 5)
    assert close.follow(w, 80, 0) and w.data["close"]["grid"].cx == 40
    assert close.follow(w, 300, 0) and w.data["close"]["grid"].cx > 250
    assert not close.follow(w, 505, 0)  # there the near ring already turns into the next


def test_a_survey_of_your_own_goes_first(tmp_path, monkeypatch):
    import rasterio
    from rasterio.transform import from_origin
    from photocopy.sources import dem, mapterhorn
    f, g = geo.Frame(41.9, 12.45), Grid(64, 128)
    hill = lambda x: 30 + .1 * x
    with rasterio.open(tmp_path / "mine.tif", "w", driver="GTiff", width=100, height=256, count=1, dtype="float32", crs=f.crs, transform=from_origin(-64, 64, .5, .5), nodata=-9999) as t:
        t.write(np.tile(hill(-64 + (np.arange(100) + .5) * .5), (256, 1)).astype(np.float32), 1)  # it ends 14 m west of the middle
    coarse = lambda frame, grid: (hill(grid.centres()[0]).astype(np.float32) + 3, np.full((grid.n, grid.n), 10, np.float32))  # and the other lies 3 m too high
    monkeypatch.setattr(mapterhorn, "elevation", coarse)
    d = dem.ground(f, g, None, [tmp_path / "mine.tif"])
    x, _ = g.centres()
    assert "own" in d.used and set(np.unique(d.native)) == {.5, 10}
    assert np.abs(d.height - hill(x))[(x < -30) & (x > -60)].max() < .05
    assert np.abs(np.diff(d.height, axis=1)).max() < .3  # no step where it ends


def test_a_survey_that_goes_under_the_water_says_where_it_starts():
    w = world(2.5)
    for r, g in [*enumerate(w.grids[:2]), (cliffs.WIDE, w.data["sheet"]["grid"])]:
        x, z = g.centres()
        h = np.where(x > -40, TOP, 1.5 + (x + 40) * .05)  # a beach that meets the sea at x = -70
        h = np.maximum(h, np.where(np.hypot(x + 110, z) < 8, 12, -99))  # and a rock standing off it
        cliffs.put(w, r, (h - w.origin_elevation).astype(np.float32))
    coast.shape(w)
    x, z = w.grids[0].centres()
    sea, sand = w.data["sea"][0], w.data["sand"][0]
    line = [x[r][sea[r]].max() for r in range(20, 60)]
    assert abs(np.median(line) + 71) < 4
    rock = np.hypot(x + 110, z) < 5
    assert not sea[rock].any() and not sand[rock].any()
    assert (w.ground[0] + w.origin_elevation)[20, 10] < -2  # the bed is the survey's


def _feature(geom, **props):
    return SimpleNamespace(geom=geom, props=props)


def test_a_rivers_cut_is_earth_and_a_crag_is_rock():
    g = Grid(512, 1024)
    x, z = g.centres()
    river = {"water": [_feature(shapely.LineString([(-40, -500), (-40, 500)]), subtype="river")]}
    for far, slope, earth in ((0, 1.2, True), (300, 1.2, False), (0, 4.0, False)):  # beside the water; far from it; too steep for earth
        h = np.clip((x - far) * slope, 0, 16).astype(np.float32)
        s = np.hypot(*np.gradient(h, g.cell))
        assert cliffs._cuts(s > 1, h, s, river, g).any() == earth


def test_a_cliffs_shadow_is_taken_out_of_the_satellites_colour():
    g = Grid(512, 512)
    x, z = g.centres()
    h = np.where(x > 0, 60.0, 0.0).astype(np.float32)  # a wall that faces west, with the morning sun behind it
    shade = (x <= 0) & (x > -60)
    sat = np.where(shade[..., None], [.02, .025, .03], [.30, .24, .16]).astype(np.float32)
    cover = np.where(shade, 10, 60).astype(np.uint8)
    out, c = surface.unshade(sat, cover, h, g.cell, 45, np.pi / 2)
    mid = (x < -15) & (x > -45) & (abs(z) < 300)
    assert np.allclose(out[mid].mean(0), [.30, .24, .16], rtol=.12)
    assert (c[mid] == 60).all()  # and no wood where it was only dark
    assert np.array_equal(out[x < -100], sat[x < -100])
    dark, _ = surface.unshade(sat, cover, h, g.cell, 45, -np.pi / 2)  # with the sun on the wall, what is dark there is dark by itself
    assert np.allclose(dark[mid], sat[mid])


def test_walls_stand_plumb_and_stay_in_place():
    g = Grid(1024, 256)
    x, z = g.centres()
    h = (np.where(x + .4 * z > 0, 900.0, 0.0)).astype(np.float32)  # drawn in steps, since the cells lie square
    out = cliffs.plumb(h, g.cell)
    along = lambda q: np.abs(np.diff(q[100:150], axis=0)).max()
    assert along(out) < .8 * along(h)
    assert np.array_equal(out[np.abs(x + .4 * z) > 80], h[np.abs(x + .4 * z) > 80])
    low = np.hypot(x, z).astype(np.float32) * .3
    assert np.array_equal(cliffs.plumb(low, g.cell), low)


def test_the_fine_sheet_goes_where_the_great_walls_are():
    near = Grid(512, 1024, 256, 0)
    n = Grid(4096, 256)
    x, z = n.centres()
    wall = np.where((x > 3400) & (abs(z) < 900), 900.0, 0.0)
    usual = relief.stage(None, near, 4096, 90)
    cx, cz = relief.stage(wall, near, 4096, 90)
    assert usual[0] + 2048 < 3450 < cx + 2048 and abs(cz) < 600
    assert cx - 2048 <= near.cx - near.half  # and the near ring still lies on it
    assert np.allclose(relief.stage(np.zeros_like(wall), near, 4096, 90), usual, atol=32)


def test_green_slopes_keep_their_soil():
    g = Grid(128, 256)
    slope = np.full((256, 256), np.tan(np.radians(49)), np.float32)
    green, bare = (np.tile(np.array(c, np.float32), (256, 256, 1)) for c in ([.05, .08, .03], [.2, .18, .15]))
    assert (surface.classify(g, None, slope, {}, green) == surface.ROCK).mean() < .2
    assert (surface.classify(g, None, slope, {}, bare) == surface.ROCK).mean() > .8


def test_terraces_are_told_from_a_plain_slope():
    g = Grid(128, 256)
    x, z = g.centres()
    even = (x * .7).astype(np.float32)
    steps = (np.floor(x / 5) * 3.5 + np.clip((x % 5) - 3.4, 0, 1.6) / 1.6 * 3.5).astype(np.float32)  # as steep on the whole, in walls and level ground
    rough = even + ndimage.gaussian_filter(np.random.default_rng(1).standard_normal(even.shape), 1.5).astype(np.float32) * 2
    walls, land = surface.terraces(steps, g.cell)
    inner = (abs(x) < 90) & (abs(z) < 90)
    assert land[inner].mean() > .9 and .15 < walls[inner].mean() < .6
    assert not surface.terraces(even, g.cell)[0].any()
    assert surface.terraces(rough, g.cell)[1][inner].mean() < .1


def test_a_town_seen_from_orbit_gives_its_roofs_back():
    w = world()
    g = w.grids[0]
    x, z = g.centres()
    homes = [_feature(shapely.box(a, b, a + 14, b + 14), height=12.0) for a in range(-120, 110, 20) for b in range(-120, 110, 20)]
    ground = 1.5
    seen = ndimage.gaussian_filter(ground + 12 * (surface.rasterize([(q.geom, 1) for q in homes], g) > 0), 14).astype(np.float32)
    w.ground[0], w.data["tops"], w.data["near"] = seen.copy(), {0: seen}, {"building": homes}
    w.origin_elevation = 0.0
    build._houses_off(w)
    inner = (abs(x) < 60) & (abs(z) < 60)
    assert abs(np.median(w.ground[0][inner]) - ground) < 1 < np.median(seen[inner]) - ground


def test_a_terrace_wall_stands_where_the_survey_has_its_step():
    from photocopy import drywall
    z, x = np.mgrid[0:200, 0:200].astype(float)
    way = z + 6 * np.sin(x / 40)  # downhill, in long curves
    k, f = np.divmod(way, 8)
    h = 120 - 2.4 * (k + np.clip((f - 3.2) / 1.6, 0, 1))  # a step of 2.4 m every eight, blurred over a metre and a half
    wall, land = surface.terraces(h, 1.0)
    p = drywall.crests(h, 1.0, wall, land)
    lines = [q for q in drywall.chains(p, 1.0) if len(q) > 60]
    assert len(lines) > 10
    at = np.vstack([p["at"][q] for q in lines])
    assert np.median(np.abs(((at[:, 0] + 6 * np.sin(at[:, 1] / 40)) % 8) - 4)) < .2  # in the middle of the step
    high = np.concatenate([p["top"][q] - p["foot"][q] for q in lines])
    assert 1.7 < np.median(high) < 2.7
    assert all((p["d"][q][:, 0] > .5).all() for q in lines)  # and they all look downhill


def test_a_wall_that_noise_breaks_up_is_one_wall():
    from photocopy import drywall
    z, x = np.mgrid[0:200, 0:200].astype(float)
    k, f = np.divmod(z + 6 * np.sin(x / 40), 8)
    rough = ndimage.gaussian_filter(np.random.default_rng(1).normal(0, 1, z.shape), 1.2)
    h = 120 - 2.4 * (k + np.clip((f - 3.2) / 1.6, 0, 1)) + rough * .6 / rough.std()
    wall, land = surface.terraces(h, 1.0)
    long = lambda g: sum(len(q) > 90 for q in drywall.chains(drywall.crests(g, 1.0, wall, land), 1.0))
    even = surface.combed(h, 1.0)
    assert long(even) > 20 > long(h)
    assert np.abs(even - h).mean() < .4 and np.abs((even - h).mean()) < .02


def test_ledges_lie_back_where_the_photo_is_dark():
    from photocopy import strata
    y = np.arange(400)[:, None] * np.ones((1, 600))
    out = np.where((y > 200) & (y < 212), -.05, 0.) + np.random.default_rng(2).normal(0, .003, y.shape)  # one dark band, half a metre high
    a = strata.ledges(dict(out=out, px=.05, rgb=np.full((*y.shape, 3), .3)), True)
    assert a.shape == (160, 240)
    assert a[82].mean() < 128 - 50 and abs(a[20].mean() - 128) < 12  # and with a lip, not a swelling: down to its depth in a quarter of a metre
    assert a[78].mean() - a[80].mean() > 80


def test_steep_earth_is_no_cliff():
    s = np.full((90, 90), 1.07)  # forty-seven degrees all the way
    assert not cliffs._sheer(s, 1.0).any()
    s[40:46] = 2.5
    assert cliffs._sheer(s, 1.0)[43].all() and not cliffs._sheer(s, 1.0)[:25].any()


def test_snow_lies_where_the_weather_record_says_so():
    from datetime import datetime
    from types import SimpleNamespace

    from photocopy import build
    up = np.array([380.0, 1200.0])
    at = lambda lat, month, here, **h: build._lying(SimpleNamespace(data=dict(weather=h), origin_elevation=here, frame=SimpleNamespace(lat=lat), when=datetime(2025, month, 24)), up).tolist()
    assert at(68.35, 3, 380.0, snow_depth=0.6, temperature_2m=-6.0) == [True, True]
    assert at(68.35, 3, 380.0, snow_depth=0.0, temperature_2m=-6.0) == [False, False]
    assert at(47.6, 4, 380.0, snow_depth=0.4, temperature_2m=7.0) == [False, True]  # spring by the lake, winter above it
    assert at(47.6, 7, 380.0, snow_depth=0.4, temperature_2m=7.0) == [False, False]


def test_the_newest_american_survey_lies_on_top(monkeypatch):
    from photocopy.sources import dem, national
    held = {"AZ_Rim_2019_B19": ["USGS_1M_12_x40y400_AZ_Rim_2019_B19.tif", "USGS_1M_12_x40y410_AZ_Rim_2019_B19.tif"], "AZ_NWRim_D25": ["USGS_1M_12_x40y400_AZ_NWRim_D25.tif"],
            "OR_Coast_2020_D20": ["USGS_1M_12_x40y400_OR_Coast_2020_D20.tif"]}
    asked = []

    def listed(prefix, folders=False):
        if folders:
            return [f"{national.PROJECTS}{p}/" for p in held]
        return [k for p, l in held.items() for k in (f"{national.PROJECTS}{p}/TIFF/{t}" for t in l) if k.startswith(prefix)]

    def read(urls, frame, grid):
        asked.append(urls[0].rsplit("/", 1)[1])
        a = np.full((1, grid.n, grid.n), 2025.0 if "D25" in urls[0] else 2019.0)
        a[0, :, : grid.n // 2] = np.nan if "D25" in urls[0] else 2019
        return a
    monkeypatch.setattr(national, "_listed", listed)
    monkeypatch.setattr(dem, "read_cog", read)
    a = national.america(geo.Frame(36.0591, -112.0593), Grid(512, 64))  # in the tile whose corner is 400, 4000 km
    assert asked == ["USGS_1M_12_x40y400_AZ_NWRim_D25.tif", "USGS_1M_12_x40y400_AZ_Rim_2019_B19.tif"]
    assert (a[:, :32] == 2019).all() and (a[:, 32:] == 2025).all()
    assert national.america(geo.Frame(47, 8), Grid(512, 64)) is None


def test_the_far_sheet_goes_to_where_the_peaks_are():
    x, z = Grid(32768, 256).centres()
    flat = np.zeros((256, 256))
    peak = 2000 * np.exp(-((x + 19000) ** 2 + (z - 3000) ** 2) / 2e7)  # nineteen kilometres west
    usual, there = relief.ahead(4096, 270), relief.ahead(4096, 270, peak, 32768)
    assert there.contains(np.array([-19000.]), np.array([3000.]), 0).all() and not usual.contains(np.array([-19000.]), np.array([3000.]), 0).any()
    bare = relief.ahead(4096, 270, flat, 32768)
    assert abs(bare.cx - usual.cx) < 300 and abs(bare.cz - usual.cz) < 300
    behind = relief.ahead(4096, 90, peak, 32768)  # nobody looks there
    assert behind.cx > 0

    # from the rim of a canyon the buttes lie below the eye, and a far rim stands above it
    rim = np.where(np.hypot(x, z) < 1500, 0., -1200.) + 2200 / (1 + np.exp((z + 25000) / 1200))
    butte = rim + 700 * np.exp(-((x + 1000) ** 2 + (z + 8000) ** 2) / 1.2e6)
    assert relief.ahead(4096, 0, butte, 32768).contains(np.array([-1000.]), np.array([-8000.]), 0).all()


def test_pale_rock_on_a_warm_day_is_not_snow():
    up = np.array([2100., 4800.])
    at = lambda **h: build._thawed(SimpleNamespace(data=dict(weather=h), origin_elevation=2100.), up).tolist()
    assert at(temperature_2m=20., snow_depth=0.) == [True, False]
    assert at(temperature_2m=20., snow_depth=.3) == [False, False]
    assert at() == [False, False]


def test_the_floor_of_a_great_square_reaches_its_walls():
    """A terrace that nobody drew, between St Peter's Square and the church, is paved; a garden drawn there stays one, and so does what lies further off."""
    g = Grid(128, 256)
    cover = np.full((256, 256), 50, np.uint8)
    square, garden = shapely.box(-60, -40, 0, 40), shapely.box(4, -40, 30, -20)
    over = {"land_use": [overture.Feature(square, {"class": "pedestrian"}), overture.Feature(garden, {"class": "garden"})]}
    k = surface.classify(g, cover, np.zeros((256, 256), np.float32), over)
    assert (k[120:136, 130:164] == surface.PAVING).all()
    assert (k[92:104, 134:154] == surface.GRASS).all()
    assert (k[100:150, 186:] != surface.PAVING).all()


def test_a_bright_beach_keeps_its_hue_where_the_satellite_runs_out_of_numbers():
    rng = np.random.default_rng(3)
    true = np.array([.42, .32, .17]) * rng.uniform(.25, 1, (80, 80, 1))
    foam = rng.random((80, 80, 1)) ** 4 * .4
    seen = np.minimum(true * (1 - foam) + .3 * foam, surface.FULL).astype(np.float32)
    got = np.median(surface.beach(seen, np.ones((80, 80), bool)).reshape(-1, 3), 0)
    assert abs(got[1] / got[0] - .32 / .42) < .05 and got[0] / got[2] > 2.2


def _pile():
    """A pile 600 m thick: slopes, a wall 120 m tall and grey under red beds, and a ledge of 20 m."""
    n = 300
    hard = np.full(n, -.1, np.float32)
    hard[60:120], hard[180:190] = .4, .3
    col = np.zeros((2, n, 3), np.float32) + np.array([.30, .20, .13], np.float32)
    col[:, 60:120], col[:, 120:220] = (.30, .25, .20), (.36, .17, .10)
    return dict(hard=hard, colours=col, much=np.full(n, 500.), low=0., gay=1.)


def test_each_layer_has_its_own_beds():
    c = _pile()
    tall = column.walls(c["hard"])
    assert 110 < tall[90] < 135 and 12 < tall[185] < 30 and tall[30] == tall[150] == tall[250] == 0
    line = column.strip(c)[0, :, 0].astype(int)
    lines = lambda a, b: (np.abs(np.diff(line[int(a / 600 * 4096):int(b / 600 * 4096)])) > 3).sum() / (b - a)
    assert lines(140, 220) < .5 * lines(20, 100)


def test_a_wall_is_washed_with_what_lies_above():
    c = _pile()
    out = column._washed(c, c["colours"])
    red = lambda q: q[0] / q[1]
    assert red(out[0, 90]) > 1.25 * red(c["colours"][0, 90])
    np.testing.assert_allclose(out[0, 250], c["colours"][0, 250], rtol=.05)
    np.testing.assert_allclose(out[1], c["colours"][1])


def test_under_the_layers_lies_rock_without_beds():
    rng = np.random.default_rng(3)
    y = rng.uniform(0, 600, 120000)
    d = np.where(y > 260, .3 * np.sign(np.sin(y / 9)), .3 * rng.standard_normal(len(y))) + .05 * rng.standard_normal(len(y))
    old = column._bedless(y, d, 0., 300)
    assert old[:110].min() > .8 and old[150:].max() < .2
    c = {**_pile(), "old": old}
    s = column.strip(c)
    at = lambda m: int(m / 600 * 4096)
    assert s[2, at(100), 3] > 240 and s[2, at(400), 3] < 135
    assert np.ptp(s[0, at(20):at(85), 3].astype(int)) < 4 < np.ptp(s[0, at(330):at(420), 3].astype(int))


def test_paving_ends_where_the_shore_gets_rough_and_the_tide_line_is_dark():
    w = world(native=1.0)
    g = w.grids[0]
    x, z = g.centres()
    w.data["ocean"], w.data["fine"] = True, Grid(g.half, 2 * g.n, g.cx, g.cz)
    w.data["sea"] = {0: x < -20}
    ground = np.where(x < -20, -2, np.where(x < 0, (x + 20) * .8, 16)) + .2
    w.ground[0] = (ground - w.origin_elevation).astype(np.float32)
    w.data["covers"][0][:] = 50
    street = overture.Feature(shapely.LineString([(-19, 30), (40, 30)]), dict(id="s", names=None, subtype="road", **{"class": "service"}))
    w.data["near"]["segment"] = [street]
    fx, fz = w.data["fine"].centres()
    k = np.where(fx < -20, surface.BED, surface.PAVING).astype(np.uint8)
    k[(np.abs(fz + 40) < 20) & (fx > -18) & (fx < -2)] = surface.ROCK
    k[(np.abs(fz - 30) < 2) & (fx > -20)] = surface.ASPHALT
    slope = np.where((fx > -20) & (fx < 0), .8, 0).astype(np.float32)
    scrap = (np.abs(fz + 40) < 3) & (np.abs(fx + 10) < 3)  # level ground on top of the rock, and no way to it
    k[scrap], slope[scrap] = surface.PAVING, 0
    k = build._scraps(w, build._rough_shore(w, k, slope))
    assert (k[scrap] == surface.ROCK).all()
    bank, town, road = (fx > -17) & (fx < -3), fx > 4, np.abs(fz - 30) < 1.5
    assert (k[bank & ~(np.abs(fz - 30) < 5)] == surface.ROCK).mean() > .95 and (k[town & (np.abs(fz - 30) > 3)] == surface.PAVING).all()
    assert (k[bank & road] == surface.PAVING).all() and (k[road & (fx > 5)] == surface.ASPHALT).all()  # (a slipway of stone, and a street farther up)
    w.data["classes"] = [k] + [np.full((q.n, q.n), surface.GRASS, np.uint8) for q in w.grids[1:]]
    w.data["colours"] = [np.full((*q.shape, 3), .3, np.float32) for q in w.data["classes"]]
    coast.tideline(w)
    c = w.data["colours"][0][..., 0]
    foot = (fx > -19.8) & (fx < -19.7) & (fz < -40)
    assert c[foot].mean() < .15 and (c[(fx > -14) & (fx < -3) & (fz < -40) & (k == surface.ROCK)] > .29).all()


def test_grass_in_a_cliffs_shade_is_not_emerald():
    g = Grid(128, 256)
    k = np.full((256, 256), surface.GRASS, np.uint8)
    seen = np.full((256, 256, 3), (.25, .5, .25), np.float32)
    seen[100:140, 100:140] = .08, .5, .3
    c = surface.colour(g, k, None, None, seen)
    assert (c[..., 0] >= .519 * c[..., 1]).all()


def test_steps_in_a_wild_american_hillside_are_no_terraces():
    g, N = Grid(512, 256), SimpleNamespace
    vines = N(geom=shapely.box(-40, -40, 40, 40), props={"class": "vineyard"})
    world = lambda cc, *f: N(place={"cc": cc}, data={"near": {"land_use": list(f)}})
    assert cliffs._tilled(world("IT"), g) is None
    assert not cliffs._tilled(world("US"), g).any()
    assert 0 < cliffs._tilled(world("US", vines), g).mean() < .5


def test_no_terrace_wall_is_laid_on_the_brink_of_a_cliff():
    g = Grid(128, 256)
    x, _ = g.centres()
    steps = np.floor(x / 5) * 3.5 + np.clip((x % 5) - 3.4, 0, 1.6) / 1.6 * 3.5  # a hillside in walls of 3.5 m, steep as they come
    assert not cliffs._brinks(steps, g.cell).any()
    coast = np.where(x < 0, -60, steps)
    near = cliffs._brinks(coast, g.cell)
    assert near[(x > 0) & (x < 6)].all() and not near[x > 25].any()


def test_nobody_has_made_fields_at_the_height_of_seceda():
    assert surface.tillage(46.6) < 2100 < 2480
    assert surface.tillage(-13.2) > 3800  # and the Inca have, over the Sacred Valley
    assert surface.tillage(44.1) > 1500


def test_terraces_that_only_the_map_knows_are_cut_into_a_smooth_slope():
    from photocopy import drywall
    from photocopy.sources.overture import Feature
    g = Grid(64, 256)
    x, z = g.centres()
    rough = np.sin(z / 5) * .8  # a coarse survey's noise along the slope
    line = lambda *q, kind="retaining_wall": Feature(shapely.LineString(q), {"class": kind})
    walls = [line((-6, -30), (-6, 30)), line((0, -30), (0, 30)), line((6, 30), (6, -30)), line((-20, 40), (20, 40))]
    w = SimpleNamespace(grids=[g], ground=[(-.4 * x + rough).astype(np.float32)], data={"near": {"infrastructure": walls}}, note=lambda *a: None)
    assert drywall.mapped(w) == 3  # the fourth runs straight down the hill
    assert [f.props["class"] for f in walls] == ["terraced"] * 3 + ["retaining_wall"]
    h = lambda a, b: float(w.ground[0][np.unravel_index(np.argmin((x - a) ** 2 + (z - b) ** 2), x.shape)])
    for b in (-15, 0, 12):
        assert h(-1.2, b) - h(1.2, b) > 1.2  # a step at the wall
        assert abs(h(1.4, b) - h(4.6, b)) < .7  # and a field between two of them that is nearly level (it was 1.3 m)
    on = [h(1.5, b) for b in range(-20, 21, 2)]
    assert np.ptp(on) < 1.0  # along the wall too, where the survey went up and down by 1.6
    v = w.data["drywalls"][0]
    assert v.shape[1] == 7 and (v[:, 5] > v[:, 4]).all() and v[:, 2].mean() > .99  # the way down
    street = Feature(shapely.LineString([(8, -40), (8, 40)]), {"class": "residential", "subtype": "road"})
    w = SimpleNamespace(grids=[g], ground=[(-.4 * x).astype(np.float32)], data={"near": {"infrastructure": [line((6, 30), (6, -30))], "segment": [street]}}, note=lambda *a: None)
    assert drywall.mapped(w) == 0  # a street's own wall is not the hill's
    wall = line((6, 30), (6, -30))
    w = SimpleNamespace(grids=[g], ground=[(-.4 * x).astype(np.float32)], data={"near": {"infrastructure": [wall]}, "told_land": [shapely.box(-20, -40, 20, 40)]}, note=lambda *a: None)
    assert drywall.mapped(w) == 0 and wall.props["class"] == "terraced"  # nor is one built twice where a place file tells the terrace itself


def test_a_terrace_wall_whose_step_was_levelled_since_does_not_stay_as_a_lid_on_the_paving():
    from photocopy import drywall
    g = Grid(64, 256)
    x, z = g.centres()
    n = 41
    v = np.column_stack([np.zeros(n), np.linspace(-30, 30, n), np.ones(n), np.zeros(n), np.zeros(n), np.full(n, 1.4), np.ones(n)])  # it holds up the west, 1.4 m over the east
    h = np.where((x < 0) & (z < 5), 1.4, 0.) + np.where((x < 0) & (z < -15), -.2, 0.)  # a street went level through the south of it, and in the north the bank came out lower
    w = SimpleNamespace(grids=[g], ground=[h.astype(np.float32)], data={"drywalls": [v]})
    w.height = lambda a, b: g.sample(w.ground[0], a, b)
    assert 22 < drywall.settled(w) < 29
    q, = w.data["drywalls"]
    assert q[-1, 1] < 6 and q[-1, 6] == 0 and q[0, 1] == -30  # it ends where the step does, and dies into the hill there
    assert abs(q[:6, 5] - 1.26).max() < .02  # and is no higher than what it holds
    assert drywall.settled(w) == 0 and len(w.data["drywalls"]) == 1


def test_a_wall_between_two_paved_levels_holds_the_whole_step():
    from photocopy import apron, drywall
    g = Grid(64, 128)
    x, z = g.centres()
    n = 41
    v = np.column_stack([np.zeros(n), np.linspace(-30, 30, n), np.ones(n), np.zeros(n), np.full(n, .2), np.full(n, 1.2), np.ones(n)])
    h = np.interp(x, [-3.2, -.2, .5, 2.2, 3.4, 5.5], [2.2, .8, .2, .2, .5, .2])  # behind the wall a bank goes on up to the square, and before it the survey smeared a swell over the paving

    def world(back):
        k = np.full((g.n * 2, g.n * 2), surface.PAVING, np.uint8)
        k[:, :g.n] = back
        k[:, g.n - 6:g.n] = surface.GRASS  # painted so because it was steep
        w = SimpleNamespace(grids=[g], ground=[h.astype(np.float32)], data={"drywalls": [v.copy()], "classes": {0: k}, "near": {}}, note=lambda *a: None)
        w.height = lambda a, b: g.sample(w.ground[0], a, b)
        return w

    w = world(surface.COBBLE)
    assert drywall.squared(w) == 1
    a = np.linspace(-20, 20, 30)
    back = np.array([w.height(np.full(30, -t), a) for t in (1.5, 2, 3, 4)])
    assert np.ptp(back) < .12 and abs(back - 2.2).max() < .12  # level right up to the wall, which had a bank behind it
    assert w.data["drywalls"][0][5:-5, 5].min() > 2.1
    assert (w.data["classes"][0][80:-80, g.n - 6:g.n - 1] == surface.COBBLE).mean() > .9
    apron.even(w)  # evens paving elsewhere, and leaves a wall its step
    assert abs(np.array([w.height(np.full(30, -t), a) for t in (1.5, 2, 3)]) - 2.2).max() < .12 and w.height(np.full(30, 1.3), a).max() < .35
    assert max(w.height(np.full(30, t), a).max() for t in (2.5, 3.4, 4.5)) < .3
    assert drywall.settled(w) == 0
    w = world(surface.GRASS)
    assert drywall.squared(w) == 0 and (w.ground[0] == h.astype(np.float32)).all()  # a hillside's terraces keep their earth
    # and where the lower paving ran in under a high bank, the wall takes the whole of it, and leaves alone a stretch with a garden above
    w = world(surface.COBBLE)
    w.ground[0] = np.where(z < 0, np.interp(x, [-4.6, -3], [5, .2]), h).astype(np.float32)
    w.data["classes"][0][148:, :g.n] = surface.GRASS
    was = w.ground[0].copy()
    assert drywall.squared(w) == 1
    top = w.data["drywalls"][0][:, 5]
    assert abs(top[4:16] - 5).max() < .2 and abs(top[-4:] - 1.2).max() < .01
    assert w.height(np.full(20, -1.5), np.linspace(-24, -6, 20)).min() > 4.6
    assert (w.ground[0][82:] == was[82:]).all()
    apron.even(w)
    assert w.height(np.full(20, -1.5), np.linspace(-24, -6, 20)).min() > 4.6
    slant = w.height(np.full(20, drywall.OUT), np.linspace(-24, -6, 20))
    assert slant.max() < .3  # and nothing of the ground stands out through its face


def test_a_walls_flagstones_end_over_the_square_behind_it_on_uneven_ground():
    from photocopy import drywall
    n = 21
    v = np.column_stack([np.zeros(n), np.linspace(-15, 15, n), np.ones(n), np.zeros(n), np.zeros(n), np.full(n, 2.), np.ones(n)])
    ground = lambda x, z: np.where(np.asarray(x) < 0, 2 + .08 * np.sin(np.asarray(z) * 2.1), 0.)  # with humps between the wall's own points
    faces = []
    M = SimpleNamespace(face=lambda q, *more: faces.append(np.array(q)))
    j = SimpleNamespace(tags={"line": v, "paved": True, "behind": drywall._behind(SimpleNamespace(height=ground), v)})
    drywall.raise_wall(j, M, None, np.random.default_rng(1))
    edge = np.array([p for q in faces for p in q if abs(p[0] + 1.7) < .01])
    edge = edge[np.argsort(edge[:, 2])]
    z = np.linspace(-14, 14, 200)
    assert (np.interp(z, edge[:, 2], edge[:, 1]) > ground(np.full(200, -1.7), z) + .012).all() and edge[:, 1].max() < 2.2


def test_a_squares_paving_goes_on_over_ground_that_was_laid_anew():
    from photocopy import squares
    u = lambda p: p @ np.array([[.8, -.6], [.6, .8]])  # courses on the slant
    v = np.array([[0., 0], [8, 0], [8, 8], [0, 8]])
    P = np.column_stack([v, np.full(4, .012), u(v), np.full(4, 3), np.tile([.1, .1, .1], (4, 1))]).astype(np.float32)
    w = SimpleNamespace(data={"squares": (P, np.array([0, 2, 1, 0, 3, 2], np.uint32))})
    assert squares.mend(w, shapely.box(7, 1, 11, 7)) == pytest.approx(18, abs=.6)  # what lay there already stays
    Q, I = w.data["squares"]
    t = Q[I.reshape(-1, 3)][2:]
    assert np.allclose(t[..., 3:5], u(t[..., :2].astype(float)), atol=.01) and (t[..., 5] == 3).all()
    a, b = (t[:, i, :2] - t[:, 0, :2] for i in (1, 2))
    assert (a[:, 0] * b[:, 1] <= a[:, 1] * b[:, 0]).all()  # the right way up
    assert squares.mend(w, shapely.box(40, 1, 44, 7)) == 0


def test_granite_with_shoulders_at_one_height_is_no_stair_of_beds(monkeypatch):
    from types import SimpleNamespace as S
    from photocopy import column
    monkeypatch.setattr(column.relief, "layered", lambda h, cell: .45)
    monkeypatch.setattr(column.surface, "passing", lambda *a: None)
    sheet = dict(native=np.ones(4), ground=np.zeros((2, 2)), grid=S(cell=2.))

    def of(shares):
        w = S(data=dict(sheet=sheet), frame=S(lat=0, lon=0), fact=lambda n: S(shares=shares))
        column.find(w)
        return w.data["layered"]
    assert of(dict(granite=.64, gneiss=.25, slate=.11)) == 0 and of(dict(sandstone=.7, limestone=.3)) == .45


def test_the_fine_sheet_prefers_named_towers_in_view_to_a_longer_wall_behind_a_hill():
    from photocopy.raster import Grid

    near, g = Grid(512, 1024), Grid(4096, 256)
    x, z = g.centres()
    h = np.zeros((256, 256), np.float32)
    h[(np.abs(z - 3000) < 300) & (np.abs(x) < 1800)] = 300  # a long mesa to the south
    h[(np.abs(z - 1500) < 200) & (np.abs(x) < 2500)] = 260  # with a hill of soft slopes before it
    h = np.where(np.abs(z - 1500) < 700, np.maximum(h, 260 * np.clip(1 - np.abs(z - 1500) / 700, 0, 1) * (np.abs(x) < 2500)), h).astype(np.float32)
    towers = [(1500.0, -1400.0), (2300.0, -900.0)]
    for a, b in towers:
        h[np.hypot(x - a, z - b) < 160] = 300
    cx, cz = relief.stage(h, near, 4096, None, towers)
    assert all(abs(a - cx) < 1800 and abs(b - cz) < 1800 for a, b in towers)
    seen = relief._seen(h, g.cell)
    assert seen[np.hypot(x - 1500, z + 1400) < 160].max() == 1 and seen[(np.abs(z - 3000) < 250) & (np.abs(x) < 1000)].mean() < .2


def test_one_sandstone_at_two_heights_is_one_wall_in_the_pile():
    g = Grid(4096, 1024)
    x, z = g.centres()
    h = np.zeros((1024, 1024), np.float32) + 3 * np.sin(x / 90) * np.sin(z / 70)
    for a, b, foot, wide in ((-2600, -1800, 260, 700), (-2500, 1500, 260, 800), (-100, 3300, 260, 600), (-300, -3300, 260, 600), (3300, -3000, 40, 400), (1500, -1000, 40, 260), (2300, 600, 40, 300), (1700, 2400, 40, 280)):
        d = np.hypot(x - a, z - b)
        h = np.maximum(h, np.where(d < wide, foot + 110 * np.clip((wide - d) / 40, 0, 1), foot * np.clip(1 - (d - wide) / (foot * 1.7), 0, 1)))
    c = column.learn(h.astype(np.float32), x, z, g.cell)
    tall = column.walls(c["hard"])
    assert (np.diff(np.concatenate([[0], tall > 50])) > 0).sum() == 1
    on = lambda a, b, y: column.stands(dict(c, grid=g), np.array([a]), np.array([y]), np.array([b]))[0]
    assert on(1500, -1000 + 240, 100) > 80 and on(-2600, -1800 + 680, 320) > 80


def test_two_surveys_meet_along_the_edge_of_the_finer():
    g, q = Grid(4096, 256), Grid(1024, 256, 512, 0)
    wall = lambda gr, off: np.where(gr.centres()[1] < off, 600.0, 0.0).astype(np.float32)
    h, inner = wall(g, 40), wall(q, 0)
    out = relief.joined(h, g, inner, q)
    z = np.arange(-300, 300, 32.0) + 16
    x = np.full(len(z), q.cx + q.half - q.cell / 2)
    assert np.abs(g.sample(out, x, z) - q.sample(inner, x, z)).max() < .5 * np.abs(g.sample(h, x, z) - q.sample(inner, x, z)).max()
    x, z = g.centres()
    away = np.maximum(abs(x - q.cx), abs(z - q.cz)) > q.half + 140
    assert (out[away] == h[away]).all()


def test_rust_in_a_pale_stone_is_ochre_and_never_pink():
    pale, red = cliffs._stain(np.array([.65]), 0.)[0], cliffs._stain(np.array([.65]), 1.)[0]
    shade = np.array([.9, 1, 1.25])  # the light of a blue sky
    q = pale * shade
    assert q[1] > .93 * q[0] and q[2] < 1.05 * q[1]
    assert red[0] / red[1] > 1.1


def test_the_two_rings_about_the_middle_meet_and_no_quay_runs_out_into_the_water():
    from types import SimpleNamespace

    from photocopy import relief
    from photocopy.raster import Grid

    near, mid = Grid(64, 128), Grid(256, 256)
    x, z = mid.centres()
    wet = x < -40
    w = SimpleNamespace(grids=[near, mid], ground=[np.full((128, 128), 5., np.float32), np.where(wet, -4, 0).astype(np.float32)],
                        data={"wet": {0: None, 1: wet}, "water_level": {0: None, 1: np.where(wet, -1., 0.)}})
    relief.meet(w)
    at = lambda a, b: float(mid.sample(w.ground[1], np.array([a]), np.array([b]))[0])
    assert at(66., 0.) > 4.5  # just past the near ground's edge
    assert at(150., 0.) == 0  # and well past it nothing has moved
    assert w.ground[1][wet].max() <= -1.5  # under water it stays there


def test_the_ground_is_kept_behind_a_wall_that_stands_back_from_it():
    from types import SimpleNamespace

    from photocopy import cliffs
    from photocopy.raster import Grid

    g = Grid(32, 64)
    x, z = g.centres()
    ground = np.interp(x, [-8, 8], [60, 0]).astype(np.float32)  # a slope, and the wall that was made of it lies in four metres deeper
    u, y = np.meshgrid(np.arange(-31, 32.), np.arange(0, 61, 2.))
    at = np.column_stack([np.interp(y.ravel(), [0, 60], [4, -12]), y.ravel(), u.ravel()])
    n = u.shape[1]
    first = (np.arange(u.shape[0] - 1)[:, None] * n + np.arange(n - 1)).ravel()
    quads = np.column_stack([first, first + 1, first + n + 1, first + n])
    w = SimpleNamespace(grids=[g, Grid(128, 64)], ground=[ground], data={"cliffs": [(at, at, at, at[:, :2], quads)], "under": {0: ground.copy()}})
    cliffs._drawn_back(w)
    wall = np.interp(x, [-12, 4], [60, 0])
    under, mid = w.data["under"][0], np.abs(z) < 28
    assert (under < wall)[mid & (x > -8) & (x < 0)].all()
    assert (under == ground)[(x < -14) | (x > 6)].all()  # the brink and the foot stay
    w.data |= {"under": {0: ground.copy()}, "cliff_steep": {0: (np.abs(x) < 3).astype(np.float32)}}
    cliffs._drawn_back(w)
    lowered = w.data["under"][0] < ground
    assert lowered[mid & (np.abs(x) < 2)].all() and not lowered[(x < -6)].any()  # nor on the earth above the wall, where it was a trench behind the brink


def test_a_clifftop_lies_as_high_as_it_was_measured_behind_its_brink():
    """The skin runs out half a metre under the turf, with a gap in it, and the ground there was drawn back with the wall."""
    from types import SimpleNamespace

    from photocopy import cliffs
    from photocopy.raster import Grid

    g = Grid(32, 64)
    x, z = (np.broadcast_to(v, (64, 64)) for v in g.centres())
    ground = np.where(x < 0, 20, 0).astype(np.float32)
    a, b = np.meshgrid(np.arange(-12, 0.1, .5), np.arange(-20, 20.1, .5))
    at = np.column_stack([a.ravel(), np.full(a.size, 19.4), b.ravel()])
    n = a.shape[1]
    first = (np.arange(a.shape[0] - 1)[:, None] * n + np.arange(n - 1)).ravel()
    quads = np.column_stack([first, first + 1, first + n + 1, first + n])
    middle = at[quads].mean(1)
    quads = quads[~((np.abs(middle[:, 0] + 7) < 1.2) & (np.abs(middle[:, 2]) < 1.2))]
    up = np.broadcast_to([0., 1., 0.], at.shape)
    w = SimpleNamespace(grids=[g, Grid(128, 64)], ground=[ground], data={"cliffs": [(at, up, at, at[:, :2], quads)], "under": {0: np.where((x < 0) & (x > -10), 14, ground).astype(np.float32)},
                                                                       "cliff_steep": {0: np.where(np.abs(x) < 2, 1, 0).astype(np.float32), cliffs.WIDE: np.zeros((64, 64), np.float32)}, "sheet": {"grid": g}})
    cliffs._drawn_back(w)
    cliffs._shelved(w)
    under, skin = w.data["under"][0], w.data["cliffs"][0][0]
    assert (under[(np.abs(x + 7) < 1) & (np.abs(z) < 1)] == 20).all()  # through the gap one sees the turf
    assert (under[(x > -3) & (x < -1) & (np.abs(z) < 18)] < 19).all()  # behind the brink itself the ground stays away
    here = lambda lo, hi: skin[(skin[:, 0] > lo) & (skin[:, 0] < hi) & (np.abs(np.abs(skin[:, 2]) - 11) < 6), 1]
    assert (here(-9, -4) > 19.9).all() and np.allclose(here(-11.9, -11), 19.4)  # it lies where the ground did, and under it where the ground shows


def test_the_near_squares_colours_go_over_into_the_ring_round_it():
    g, o = Grid(512, 1024, 20.0, -36.0), Grid(4096, 1024)
    rng = np.random.default_rng(2)
    fine = np.exp(rng.normal(0, .2, (1024, 1024, 1))).astype(np.float32)
    near, ring = np.float32([.06, .13, .04]) * fine, np.broadcast_to(np.float32([.11, .10, .05]), (1024, 1024, 3))
    k = np.full((2048, 2048), surface.GRASS, np.uint8)
    k[:, :300] = surface.BED
    c = relief.hued(near, k, g, [(ring, o)])
    rim = c[-6:, 200:].mean((0, 1)) / ring[0, 0]
    assert np.abs(rim - 1).max() < .06, "no ruled edge from the air"
    assert np.array_equal(c[200:800, 200:800], near[200:800, 200:800]), "the middle keeps its own"
    assert np.array_equal(c[:, :150], near[:, :150]), "and so does the water"
    grain = lambda a: np.std(np.log(a[-40:, 200:, 1]))
    assert abs(grain(c) / grain(near) - 1) < .1, "what is fine stays as it was seen"
    sheet = Grid(1024, 1024, 700.0, 0.0)  # a finer sheet lies over the ring east of -324 and is what one sees there
    c = relief.hued(near, k, g, [(np.broadcast_to(np.float32([.05, .05, .03]), (1024, 1024, 3)), sheet), (ring, o)])
    assert np.abs(c[300:700, -6:].mean((0, 1)) / [.05, .05, .03] - 1).max() < .06


def test_a_finer_sheet_meets_the_near_square_too():
    near, mid, sheet = Grid(64, 128), Grid(256, 64), Grid(128, 128)
    x, z = mid.centres()
    wet = z > 100
    w = SimpleNamespace(grids=[near, mid], ground=[np.full((128, 128), -3., np.float32), np.where(wet, -9, 0).astype(np.float32)],
                        data={"wet": {0: None, 1: wet}, "water_level": {0: None, 1: np.where(wet, -8., 0.)}})
    land = np.where(sheet.centres()[1] > 100, -9, 0).astype(np.float32)  # the survey has the hill under the houses that the near square has lost
    now = relief._met(w, 1, sheet, land)
    at = lambda a, b: float(sheet.sample(now, np.array([a]), np.array([b]))[0])
    assert at(64.5, 0.) < -2.8 and at(-64.5, 0.) < -2.8  # no step along the edge
    assert at(110., 0.) == 0  # and well past it the survey is as it was
    assert now[land < -5].max() <= -8.5  # under water it stays there


def test_a_street_goes_through_under_a_bridge_that_no_beam_went_through():
    """The Brooklyn-Queens Expressway over Washington Street: the ground under its deck was drawn from bank to bank, and a hill stood in the street."""
    n = 80
    _, c = np.mgrid[:n, :n]
    true = np.where(abs(c - 40) < 10, 6, 16.0).astype(np.float32)
    seen = ~((abs(c - 40) < 14) & (abs(np.mgrid[:n, :n][0] - 40) < 12))
    ground = np.where(seen, true, 12).astype(np.float32) + 2
    make = lambda roof=0.: SimpleNamespace(measured=seen, ground=ground.copy(), surface=np.full((n, n), 20.), roof=np.full((n, n), roof, np.float32))
    s = make()
    assert relief.spanned(s, true, np.ones((n, n))) > 300
    assert abs(s.ground - true - 2)[32:48, 33:47].max() < .5 and (s.ground == ground)[seen].all() and (s.surface == 20).all()
    for s, native in ((make(1.), 1.), (make(), 10.)):  # under a house neither survey has seen anything, and a coarse one says less than the sheet
        relief.spanned(s, true, np.full((n, n), native))
        assert (s.ground == ground).all()


def test_past_the_last_flight_the_ground_is_the_next_surveys():
    """The corner that no flight covered was a level field a hundred metres over the canyon's floor."""
    n = 200
    r, c = np.mgrid[:n, :n]
    true = np.where(c < 90, 0, -100.0).astype(np.float32) - .1 * r
    beyond, house = (c > 80) & (r < 120), (abs(r - 160) < 20) & (abs(c - 40) < 20)
    seen = ~beyond & ~house
    ground = np.where(beyond, -5, np.where(house, true + 1, true + 2)).astype(np.float32)  # (the scan stands two metres over the other survey)
    make = lambda: SimpleNamespace(measured=seen, ground=ground.copy(), surface=ground + 3, low=np.where(seen | house, ground, np.nan))
    s = make()
    relief.unflown(s, true, np.ones((n, n)), 1.0)
    deep = (c > 125) & (r < 80)
    assert abs(s.ground - true - 2)[deep].max() < .3 and s.surface - s.ground == pytest.approx(3, abs=1e-3)
    assert (s.ground == ground)[seen | house].all()
    s = make()
    relief.unflown(s, true, np.full((n, n), 30.0), 1.0)  # a survey from orbit knows less
    assert (s.ground == ground).all()
