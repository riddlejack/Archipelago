"""Many photos of one cliff: their cameras from each other, their place from phones and the survey, the rock from pairs."""

import cv2
import numpy as np
import pytest
from scipy.spatial.transform import Rotation

from photocopy import stereo, together
from photocopy.together import Rig, Shot


def cliff(x, z):
    """A coast: a beach at 0 m, a wall about z = 0 that wanders and leans, a top at 40 m."""
    foot = 6 * np.sin(x / 17) + 3 * np.sin(x / 7.3)
    return 40 * np.clip((foot - z) / 6, 0, 1) + .3 * np.sin(x / 5)


def shot(name, eye, to, f=1500.0, size=(1200, 800)):
    fwd = np.subtract(to, eye) / np.linalg.norm(np.subtract(to, eye))
    right = np.cross(fwd, [0, 1.0, 0])
    right /= np.linalg.norm(right)
    return Shot(name, size, np.stack([right, np.cross(fwd, right), fwd]), np.array(eye, float), f, size[0] / 2, size[1] / 2)


def rig(n=9, seed=3):
    rng = np.random.default_rng(seed)
    shots = {}
    for i in range(n):
        x = -80 + 160 * i / (n - 1)
        shots[f"p{i}"] = shot(f"p{i}", (x, cliff(x, 90 + 10 * (i % 3)) + 1.7, 90 + 10 * (i % 3)), (x * .3, 18, 0))
    x, z = rng.uniform(-70, 70, 3000), rng.uniform(-14, 14, 3000)
    P = np.stack([x, cliff(x, z), z], 1)
    seen = [np.array([i for i, s in enumerate(shots.values()) if 0 < s.see(p)[0] < 1200], int) for p in P]
    return Rig(shots, P, seen, list(shots), .5)


def lost(r, seed=1):
    """The same rig as structure from motion hands it over: any size, any way up."""
    return r.moved(.137, Rotation.random(random_state=seed).as_matrix(), np.array([3.0, -8, 2]))


def off(a, b):
    return max(np.linalg.norm(a.shots[n].eye - b.shots[n].eye) for n in a.shots)


def test_a_camera_sees_what_it_should():
    s = shot("a", (0, 2, 50), (0, 2, 0))
    u, v, z = s.see(np.array([[0, 2, 0], [5, 2, 0], [0, 7, 0]]))
    assert z == pytest.approx([50] * 3)
    assert (u - 600).tolist() == pytest.approx([0, 150, 0]) and (v - 400).tolist() == pytest.approx([0, 0, -150])


def test_known_photos_settle_a_rig():
    r = rig()
    got = together.settle(lost(r), {n: r.shots[n] for n in ("p0", "p4", "p8")})
    assert off(got, r) < 1e-6 and np.abs(got.points - r.points).max() < 1e-6


def test_phones_place_a_rig_though_two_of_them_are_wrong():
    r = rig()
    rng = np.random.default_rng(0)
    at = {n: tuple(s.eye[[0, 2]] + rng.normal(0, 3, 2)) for n, s in r.shots.items()}
    at["p2"], at["p5"] = (400.0, -90.0), (at["p5"][0] + 70, at["p5"][1] - 55)
    got, good = together.by_gps(lost(r), at, cliff)
    assert sorted(good) == ["p0", "p1", "p3", "p4", "p6", "p7", "p8"]
    assert off(got, r) < 8
    # and the survey does the rest
    x, z = np.arange(-110, 111, 1.0), np.arange(-40, 121, 1.0)
    fine, left = together.onto(got, *together.surface(cliff(*np.meshgrid(x, z)), x, z))
    assert left < .4 and off(fine, r) < 1.2 < off(got, r)


def test_too_few_phones_is_said():
    r = rig()
    with pytest.raises(ValueError):
        together.by_gps(r, {"p0": (0, 0)}, cliff)


def wall(eye, f=900.0, size=(900, 600), seed=5):
    """A picture of a rocky wall that stands at z = 0, bulging toward the viewer by up to 3 m, from a spot in front of it."""
    s = shot("w", eye, (eye[0] * .5, 10, 0), f, size)
    rng = np.random.default_rng(seed)
    tex = sum(cv2.resize(rng.random((n, 2 * n)).astype(np.float32), (4096, 2048), interpolation=cv2.INTER_CUBIC) * w for n, w in ((32, 1), (128, .8), (512, .7)))
    v, u = np.indices((size[1], size[0]), float)
    d = np.stack([(u - s.cx) / f, (v - s.cy) / f, np.ones_like(u)], -1) @ s.R
    t = -eye[2] / d[..., 2]
    for _ in range(30):
        P = s.eye + d * t[..., None]
        t = (bulge(P[..., 0], P[..., 1]) - eye[2]) / d[..., 2]
    P = s.eye + d * t[..., None]
    im = cv2.remap(tex, ((P[..., 0] + 40) / 80 * 4095).astype(np.float32), ((P[..., 1] + 10) / 40 * 2047).astype(np.float32), cv2.INTER_LINEAR)
    return s, (im / im.max()).astype(np.float32)


def bulge(x, y):
    return 3 * np.exp(-((x - 2) ** 2 + (y - 10) ** 2) / 60)


def test_two_photos_measure_a_wall():
    (a, ia), (b, ib) = wall((-5.0, 9, 60)), wall((4.0, 11, 58))
    x, y = np.meshgrid(np.linspace(-15, 15, 12), np.linspace(2, 18, 8))
    for one, two, i, j in ((a, b, ia, ib), (b, a, ib, ia)):  # in either order
        p = stereo.Pair(one, two, np.stack([x, y, bulge(x, y)], -1).reshape(-1, 3))
        got = p.dots(p.measure(*((i, j) if p.a is one else (j, i))))
        miss = got.P[:, 2] - bulge(got.P[:, 0], got.P[:, 1])
        assert len(got.P) > 60000 and abs(np.median(miss)) < .05 and np.percentile(np.abs(miss), 90) < .25


def test_pairs_are_neither_too_near_nor_too_far_apart():
    names = [set(p) for p in stereo.good_pairs(rig(), each=2)]
    assert names and all(len(p) == 2 for p in names) and {"p0", "p8"} not in names


def test_a_lens_does_not_fold_the_world_back_into_the_picture():
    import dataclasses
    s = dataclasses.replace(shot("a", (0, 0, 0), (0, 0, -10)), k1=-.25, k2=.0)
    x = np.linspace(0, 40, 400)
    u, _, z = s.see(s.eye + (np.stack([x, 0 * x, 0 * x + 5], 1)) @ s.R)
    assert (z > 0).all() and (np.diff(u) > 0).all()


def test_a_photo_the_solver_left_out_finds_its_own_spot():
    pytest.importorskip("pycolmap")
    from photocopy.cracks import Spots
    r = rig()
    rng = np.random.default_rng(0)
    sp, at = {}, {}
    for n, s in r.shots.items():
        u, v, _ = s.see(r.points)
        see = np.flatnonzero((u > 0) & (u < 1200) & (v > 0) & (v < 800))
        at[n] = see
        sp[n] = Spots(np.stack([u, v], 1)[see].astype(np.float32) + rng.normal(0, .5, (len(see), 2)).astype(np.float32), np.zeros((len(see), 1), np.float32), s.size)
    found = {}
    for b in ("p3", "p5"):  # what p4 shares with its neighbours, a tenth of it wrong
        both = np.intersect1d(at["p4"], at[b])
        m = np.stack([np.searchsorted(at["p4"], both), np.searchsorted(at[b], both)], 1)
        m[::10, 1] = rng.permutation(m[::10, 1])
        found["p4", b] = m
    names = [n for n in r.names if n != "p4"]
    seen = [np.array([names.index(r.names[i]) for i in s if r.names[i] != "p4"], int) for s in r.seen]
    less = Rig({n: r.shots[n] for n in names}, r.points, seen, names, .5)
    got = together.join(less, sp, found)
    assert len(got.shots) == 9 and len(less.shots) == 8
    assert np.linalg.norm(got.shots["p4"].eye - r.shots["p4"].eye) < .5
    assert got.shots["p4"].f == pytest.approx(1500, rel=.01)


def test_people_stand_on_the_ground():
    r = rig()
    x, z = np.arange(-110, 111, 1.0), np.arange(-40, 121, 1.0)
    skin = together.surface(cliff(*np.meshgrid(x, z)), x, z)
    start = r.moved(1.02, np.eye(3), np.array([0, 5.0, 3]))
    fine, _ = together.onto(start, *skin, feet=cliff)
    over = [s.eye[1] - cliff(s.eye[0], s.eye[2]) for s in fine.shots.values()]
    assert np.abs(np.array(over) - 1.7).max() < .8 and off(fine, r) < 1.2
