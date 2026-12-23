"""A photo in a street, asked where it was taken when the answer is known: a made street of houses, no two as wide."""

import math
from types import SimpleNamespace

import cv2
import numpy as np
import pytest
import shapely

from photocopy import corners
from photocopy.camera import Camera


def town(seed):
    """Two rows of houses along a street that runs north, and a street across the end of it."""
    rng = np.random.default_rng(seed)
    feet = []
    for side in (-1, 1):
        z = 60.0
        while z > -110:
            w = rng.uniform(5, 14)
            x = sorted((side * 7.0, side * 19.0))
            feet.append((shapely.box(x[0], z - w, x[1], z), float(rng.uniform(9, 19)), True))
            z -= w
    x = -60.0
    while x < 60:
        w = rng.uniform(6, 15)
        feet.append((shapely.box(x, -140, x + w, -126), float(rng.uniform(9, 19)), True))
        x += w
    return SimpleNamespace(data=dict(footprints=feet), height=lambda x, z: np.zeros(len(np.atleast_1d(x))), footing=lambda x, z: 0.0)


def photo(w, cam, seed=0):
    """What the camera sees: plain fronts with windows and a cornice, far ones first; and how near each pixel is."""
    rng = np.random.default_rng(seed)
    H, W = int(cam.height), int(cam.width)
    im, near = np.full((H, W, 3), (232, 234, 236), np.uint8), np.zeros((H, W), np.float32)
    px, _ = cam.project(np.array([[x, 0, z] for x, z in ((-400, -400), (400, -400))], float))
    v = np.arange(H)[:, None] + 0.5 - cam.cy
    floor = np.maximum((np.cos(math.radians(cam.pitch)) * v / cam.f - math.sin(math.radians(cam.pitch))) / cam.y, 0)
    near[:] = floor
    im[(floor > 0)[:, 0]] = (118, 116, 112)
    faces = []
    for poly, h, _ in w.data["footprints"]:
        r = np.asarray(shapely.geometry.polygon.orient(poly).exterior.coords)[:-1]
        for a, b in zip(r, np.roll(r, -1, 0)):
            faces.append((np.hypot(*((a + b) / 2 - (cam.x, cam.z))), a, b, h, (rng.uniform(0.6, 1.1) * np.array([165, 120, 95])).astype(int)))

    def patch(a, b, s0, s1, y0, y1, colour):
        p = np.array([[*(a + (b - a) * s), y] for s, y in ((s0, y0), (s1, y0), (s1, y1), (s0, y1))])[:, [0, 2, 1]]
        q = (p - cam.position) @ cam.rotation()
        if (-q[:, 2] < 0.5).all():
            return
        out = []
        for i, j in zip(q, np.roll(q, -1, 0)):  # cut off at the lens
            s, t = -i[2] - 0.5, -j[2] - 0.5
            out += [i] if s > 0 else []
            out += [i + (j - i) * s / (s - t)] if s * t < 0 else []
        o = np.array(out)
        uv = np.column_stack([cam.cx + cam.f * o[:, 0] / -o[:, 2], cam.cy - cam.f * o[:, 1] / -o[:, 2]])
        uv = np.round(np.clip(uv, -30000, 30000) * 16).astype(np.int32)
        cv2.fillPoly(im, [uv], tuple(int(c) for c in colour), cv2.LINE_AA, 4)
        return uv
    for far, a, b, h, colour in sorted(faces, key=lambda f: -f[0]):
        if (a[0] - cam.x) * (b[1] - a[1]) - (a[1] - cam.z) * (b[0] - a[0]) >= 0:
            continue
        uv = patch(a, b, 0, 1, 0, h, colour)
        if uv is None:
            continue
        m = np.zeros((H, W), np.uint8)
        cv2.fillPoly(m, [uv], 1, cv2.LINE_8, 4)
        u = (np.arange(W) + 0.5 - cam.cx) / cam.f
        way = np.column_stack([np.sin(math.radians(cam.yaw) + np.arctan(u)), -np.cos(math.radians(cam.yaw) + np.arctan(u))])
        n = np.array([b[1] - a[1], a[0] - b[0]])
        d = np.dot(a - (cam.x, cam.z), n) / np.where(np.abs(way @ n) < 1e-6, 1e-6, way @ n)
        near = np.where(m > 0, 1 / np.clip(d, 1, 1e4)[None], near)
        long = float(np.hypot(*(b - a)))
        patch(a, b, 0, 1, h - 0.7, h - 0.45, colour * 0.6)
        n = max(2, round(long / 2.6))
        for y in np.arange(1.0, h - 2.6, 3.1):
            for k in range(n):
                patch(a, b, (k + 0.3) / n, (k + 0.7) / n, y, y + 1.7, (42, 46, 54))
    return np.clip(im + rng.normal(0, 3, im.shape), 0, 255).astype(np.uint8), near.astype(np.float32)


CAM = Camera(1200, 800, 1.5, 1.6, 8.0, 12.0, 6.0, 1.0, 1000.0)


@pytest.fixture(scope="module")
def shot():
    return photo(town(1), CAM)


def ask(w, shot):
    im, near = shot
    return corners.locate(w, im, [900.0, 1100.0], 600, 400, (-2.0, 13.0), 6.0, 1.6, near <= 0, near)


def test_a_street_is_known_by_its_corners(shot):
    found = ask(town(1), shot)
    c = found[0].camera
    assert math.hypot(c.x - CAM.x, c.z - CAM.z) < 2.0
    assert (c.yaw - CAM.yaw + 180) % 360 - 180 == pytest.approx(0, abs=1)
    assert c.pitch == pytest.approx(CAM.pitch, abs=0.5) and c.roll == pytest.approx(CAM.roll, abs=0.5)
    assert c.f == pytest.approx(CAM.f, rel=0.05)
    assert corners.sure(found)


def test_another_street_is_turned_down(shot):
    assert not corners.sure(ask(town(2), shot))


def test_houses_make_a_street():
    assert corners.street(town(1), (0, 0)) and not corners.street(town(1), (900, 0))


def test_a_photo_out_of_a_window_sees_past_its_own_wall():
    w = town(1)
    room = next(p for p, h, _ in w.data["footprints"] if h > 12 and p.bounds[0] == 7.0)
    x, z = 8.0, room.centroid.y
    inside = Camera(1200, 800, x, 8.0, z, 270.0, 0.0, 0.0, 1000.0)  # a metre in, looking west over the street
    assert 1.2 < corners.clear(w, inside) < 14
    assert corners.clear(w, Camera(1200, 800, 0.0, 1.6, z, 270.0, 0.0, 0.0, 1000.0)) == 0
