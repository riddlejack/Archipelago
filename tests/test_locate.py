"""The search for a photo's street (locate/), without its networks: how an index is kept and how finds become spots."""

import json

import numpy as np
import pytest

from locate import index as ix


def _photos(n, seed=0):
    r = np.random.default_rng(seed)
    photos = [dict(id=f"{seed}-{i}", page="https://example.org", author="a", license="CC BY 2.0", lat=41.88 + i * 1e-3, lon=-87.63) for i in range(n)]
    d = r.normal(size=(n, 20, 128)).astype("f4")
    d /= np.linalg.norm(d, axis=2, keepdims=True)
    points = [dict(xy=r.uniform(0, 640, (20, 2)).astype("f4"), d=d[i], size=np.array([640, 480], "f4")) for i in range(n)]
    return photos, r.normal(size=(n, 64)).astype("f4"), points


def test_metres():
    assert ix.metres(np.array([41.88, -87.63]), np.array([41.881, -87.63])) == pytest.approx(111.2, abs=0.1)
    assert ix.metres(np.array([41.88, -87.63]), np.array([41.88, -87.629])) == pytest.approx(82.8, abs=0.1)


def test_kept_and_read_back(tmp_path):
    photos, prints, points = _photos(30)
    assert ix.save(tmp_path / "a", photos, prints, points, 16) == 30
    a = ix.Index(tmp_path / "a")
    p = a.points(3, 99)
    assert len(p["xy"]) == 16  # the best sixteen
    assert np.abs(p["xy"] - points[3]["xy"][:16]).max() < 1 / 32
    assert (p["d"] * points[3]["d"][:16]).sum(1).min() > 0.99
    assert a.like(prints[7]).argmax() == 7


def test_circles_and_left_out(tmp_path):
    photos, prints, points = _photos(30)
    ix.save(tmp_path / "a", photos, prints, points, 16)
    a = ix.Index(tmp_path / "a")
    s = a.like(prints[7], near=[(41.88, -87.63, 250), (41.9, -87.63, 50)])
    assert np.flatnonzero(s > -9).tolist() == [0, 1, 2, 20]
    assert a.like(prints[7], but=np.arange(30) == 7).argmax() != 7


def test_a_source_added(tmp_path):
    ix.save(tmp_path / "a", *_photos(30), 16)
    photos, prints, points = _photos(5, seed=1)
    photos[0]["id"] = "0-4"  # the same photo again, better placed
    assert ix.save(tmp_path / "a", photos, prints, points, 16, onto=tmp_path / "a") == 34
    a = ix.Index(tmp_path / "a")
    assert len(a.photos) == len(a.prints) == len(a.d) == len(a.count) == 34
    assert [p["id"] for p in json.loads((tmp_path / "a/photos.json").read_text())].count("0-4") == 1
    assert a.photos[a.like(prints[2]).argmax()]["id"] == "1-2"


def test_finds_side_by_side_are_one_spot():
    place = np.array([[41.88, -87.63], [41.8802, -87.63], [41.89, -87.63], [41.8801, -87.6301]])
    s = ix.spots(place, np.array([60, 60, 90, 5]), np.ones(4))  # one good find further off does not beat two together
    assert len(s) == 2 and sorted(s[0]["members"]) == [0, 1]
    assert ix.metres(s[0]["at"], np.array([41.8801, -87.63])) < 1
    assert ix.spots(place, np.zeros(4), np.array([0.2, 0.2, 0.3, 0.2]))  # nothing agrees: the most alike still say where


def test_cameras_outlive_a_new_source(tmp_path):
    ix.save(tmp_path / "a", *_photos(30), 16)
    np.savez(tmp_path / "a/space.npz", of=np.arange(30 * 16).reshape(30, 16).astype("i4"), at=np.zeros((30, 3), "f4"), model=np.arange(30).astype("i2"), tie=np.ones(1))
    photos, prints, points = _photos(5, seed=1)
    photos[0]["id"] = "0-4"
    ix.save(tmp_path / "b", photos, prints, points, 16, onto=tmp_path / "a")
    z = np.load(tmp_path / "b/space.npz")
    assert len(z["of"]) == len(z["at"]) == len(z["model"]) == 34
    assert z["model"].tolist() == [i for i in range(30) if i != 4] + [-1] * 5
    assert np.isnan(z["at"][-1]).all() and (z["of"][-1] == -1).all()


def _street(tmp_path, bent=0.0):
    """Two hundred points on house fronts to the north, seen by six photos from the ground."""
    r = np.random.default_rng(3)
    xyz = np.stack([r.uniform(-60, 60, 200), r.uniform(80, 140, 200), r.uniform(0, 70, 200)], 1)
    at = np.array([[x, 0, 1.6 + bent] for x in (-20, -10, 0, 10, 20, 30)], "f4")
    np.savez(tmp_path / "space.npz", xyz=xyz.astype("f4"), group=np.zeros(200, "i2"), of=np.tile(np.arange(200, dtype="i4"), (6, 1)), at=at, model=np.zeros(6, "i2"), origin=np.array([41.88, -87.63]), tie=np.array([1.0]))
    return xyz


def _seen(xyz, at, bearing, pitch, f):
    b, p = np.radians([bearing, pitch])
    look = np.array([np.sin(b) * np.cos(p), np.cos(b) * np.cos(p), np.sin(p)])
    right = np.array([np.cos(b), -np.sin(b), 0])
    q = (xyz - at) @ np.stack([right, np.cross(look, right), look]).T
    return q[:, :2] / q[:, 2:] * f + (320, 240)


@pytest.mark.parametrize("bearing,pitch,f", [(5, 12, 600), (-12, 3, 480), (0, 20, 1100)])
def test_the_camera_itself(tmp_path, bearing, pitch, f):
    pytest.importorskip("cv2"), pytest.importorskip("scipy")
    from locate.space import Space
    xyz = _street(tmp_path)
    xy = _seen(xyz, np.array([6.0, 5.0, 1.7]), bearing, pitch, f) + np.random.default_rng(0).normal(0, 0.5, (200, 2))
    xy[:40] = np.random.default_rng(1).uniform(0, 480, (40, 2))  # a fifth of the matches are wrong
    c = Space(tmp_path / "space.npz").camera(xy, (640, 480), [(0, np.stack([np.arange(200)] * 2, 1))])
    assert ix.metres(np.array([c["lat"], c["lon"]]), np.array(Space(tmp_path / "space.npz").place(6.0, 5.0))) < 2
    assert abs((c["bearing"] - bearing + 180) % 360 - 180) < 0.5 and abs(c["pitch"] - pitch) < 0.5 and abs(c["roll"]) < 0.5
    assert c["focal"] == pytest.approx(f / 640, rel=0.03)


def test_no_camera_where_nothing_holds_it(tmp_path):
    pytest.importorskip("cv2"), pytest.importorskip("scipy")
    from locate.space import Space
    xyz = _street(tmp_path)
    s, m = Space(tmp_path / "space.npz"), np.stack([np.arange(200)] * 2, 1)
    assert s.camera(np.random.default_rng(1).uniform(0, 480, (200, 2)), (640, 480), [(0, m)]) is None  # nothing agrees
    assert s.camera(_seen(xyz, np.array([0, 5.0, 1.7]), 0, 10, 600), (640, 480), [(0, m[:20])]) is None  # too few points
    assert s.camera(_seen(xyz, np.array([0, -300.0, 1.7]), 0, 5, 2000), (640, 480), [(0, m)]) is None  # nobody stood near there
    _street(tmp_path, bent=40)
    assert Space(tmp_path / "space.npz").camera(_seen(xyz, np.array([0, 5.0, 1.7]), 0, 10, 600), (640, 480), [(0, m)]) is None  # 40 m under everybody else


def test_a_group_laid_on_the_map():
    pytest.importorskip("torch"), pytest.importorskip("cv2")
    from locate.solve import lay
    r = np.random.default_rng(0)
    true = r.uniform(-300, 300, 80) + 1j * r.uniform(-300, 300, 80)
    given = true + r.normal(0, 10, 80) + 1j * r.normal(0, 10, 80)
    given[:25] = 500 + 200j  # a third gave the place of what they photographed
    f = lay(true * 0.01 * np.exp(1j) + 3, given)
    assert np.median(abs(f["s"] * (true * 0.01 * np.exp(1j) + 3) + f["b"] - true)) < 6
    assert f["told"] > 0.9 and f["turn"] < 1
    assert lay(true, r.permutation(given))["worth"] < f["worth"] / 2


def test_files_for_a_browser(tmp_path):
    pytest.importorskip("torch"), pytest.importorskip("cv2")
    from locate import browser as b
    r = np.random.default_rng(0)
    photos = [dict(page=f"p{i}", author="a", license="CC BY 2.0") for i in range(9)]
    place = np.array([[41.8825 + 1e-4 * i, -87.6275] for i in range(8)] + [[41.9, -87.6]])
    prints, looks = r.normal(size=(9, b.PRINT)), r.normal(size=(9, b.POINTS, b.LOOKS))
    prints, looks = prints / np.linalg.norm(prints, axis=1, keepdims=True), looks / np.linalg.norm(looks, axis=2, keepdims=True)
    xy = r.uniform(0, 640, (9, b.POINTS, 2))
    held = b.tiles(tmp_path, photos, place, prints, xy, looks)
    assert sorted(held.values()) == [1, 8]
    name = next(k for k, n in held.items() if n == 8)
    whose = [int(q[0][1:]) for q in json.loads((tmp_path / f"t/{name}.json").read_text())]
    t = np.frombuffer((tmp_path / f"t/{name}.bin").read_bytes(), [("print", "i1", b.PRINT), ("at", "<u2", 2)])
    key = np.array([int(v) for v in name.split("_")])
    assert np.abs((t["at"] / 65536 + key) / b.TILE - place[whose]).max() < 1e-6
    assert np.abs(t["print"] / 254 - prints[whose]).max() < 0.005
    p = np.frombuffer((tmp_path / f"p/{name}-0.bin").read_bytes(), [("xy", "<u2", (b.POINTS, 2)), ("looks", "u1", (b.POINTS, b.LOOKS // 2))])[6]  # the seventh of the tile
    assert np.abs(p["xy"] / 64 - xy[whose[6]]).max() < 0.01
    low = ((p["looks"] & 15).astype("i1") ^ 8) - 8
    assert np.abs(low / 7 / b.REACH - looks[whose[6]][:, ::2].clip(-0.4, 0.4)).max() < 0.03


def test_points_of_a_sight_get_their_place_from_the_solved_ones_beside_them():
    from locate.sights import lift, unseen
    rng = np.random.default_rng(3)
    look, right, at = np.array([0.6, 0.8, 0.0]), np.array([0.8, -0.6, 0.0]), np.array([5.0, -7.0, 1.6])
    f, w, h = 1500.0, 2000, 1500
    uv = np.concatenate([rng.uniform((0, 0), (900, h), (12000, 2)), rng.uniform((1100, 0), (w, h), (12000, 2))])  # a wall at 30 m on the left, one at 80 m on the right
    deep = np.where(uv[:, 0] < 1000, 30.0, 80.0)
    ray = lambda q: look + ((q[:, 0] - w / 2) / f)[:, None] * right + ((q[:, 1] - h / 2) / f)[:, None] * np.cross(look, right)  # noqa: E731
    photo = dict(cam=(w, h, f, w / 2, h / 2, 0.0), at=at, look=look, right=right, uv=uv.astype("f4"), xyz=at + deep[:, None] * ray(uv))
    asked = np.array([[400.0, 700], [1500, 700], [1000, 700]])
    got = lift(photo, dict(xy=asked / 2, size=np.array([w / 2, h / 2])))
    assert np.allclose(got[:2], at + np.array([[30.0], [80.0]]) * ray(asked[:2]), atol=0.02)
    assert np.isnan(got[2]).all()  # nobody knows what is between the walls
    assert 0.07 < np.mean([unseen(f"somebody {i}") for i in range(3000)]) < 0.13


def test_a_solved_sight_is_read_as_it_was_written(tmp_path):
    import struct

    from locate.sights import solved
    (tmp_path / "cameras.bin").write_bytes(struct.pack("<QIiQQ4d", 1, 7, 2, 1800, 1350, 1500, 900, 675, 0.01))
    half = 0.5**0.5  # a quarter turn about the third axis
    shot = struct.pack("<I7dI", 3, half, 0, 0, half, 1, 2, 3, 7) + b"commons/A/0/pictures/B.jpg\0" + struct.pack("<Q", 2) + struct.pack("<2dq", 10, 20, 9) + struct.pack("<2dq", 30, 40, -1)
    (tmp_path / "images.bin").write_bytes(struct.pack("<Q", 1) + shot)
    point = lambda i, *at: struct.pack("<Q3d3Bd", i, *at, 1, 2, 3, 0.5) + struct.pack("<Q2I", 1, 3, 0)  # noqa: E731
    (tmp_path / "points3D.bin").write_bytes(struct.pack("<Q", 2) + point(9, 4, 5, 6) + point(2, 7, 8, 9))
    g = solved(tmp_path)
    x = g.photos[0]
    assert x.name.endswith("B.jpg") and x.cam == (1800, 1350, 1500, 900, 675, 0.01)
    assert np.allclose(x.turn @ [1, 0, 0], [0, 1, 0]) and np.allclose(x.turn @ x.at, [-1, -2, -3])
    assert x.ids.tolist() == [9] and x.uv.tolist() == [[10, 20]]
    assert g.ids.tolist() == [2, 9] and g.points.tolist() == [[7, 8, 9], [4, 5, 6]]


def test_a_sight_moves_onto_the_house_maps_as_a_whole():
    from locate.sights import shifted
    p = dict(at=(10, 0, 2), world=np.array([[10, 5, 2.0]]), look=(0, 1, 0), right=(1, 0, 0))
    q = shifted(dict(x=100, y=1, z=-50, turn=90, scale=2), p)  # z runs south there, and a turn is clockwise
    assert np.allclose(q["at"], [100, 30, 5]) and np.allclose(q["look"], [1, 0, 0])
    assert np.allclose(q["world"][0] - q["at"], 10 * q["look"])


def test_a_photo_solved_from_the_wrong_side_is_left_out():
    from locate.sights import astray
    p = dict(at=(0, -100, 2), world=np.tile([[0.0, 0, 5]], (30, 1)))
    north = lambda m: (50 + m / 111195, 8.0)  # noqa: E731
    assert astray(p | dict(gps=north(120)), [50, 8])
    assert not astray(p | dict(gps=north(-60)), [50, 8])  # the same side
    assert not astray(p | dict(gps=north(10)), [50, 8])  # the sight itself, as many give it
    assert not astray(p | dict(gps=None), [50, 8])
