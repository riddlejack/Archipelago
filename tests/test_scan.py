"""A cliff out of a laser scan that does not say where it was made."""

import numpy as np
import pytest

from photocopy import rockface, scan

pytest.importorskip("contourpy")

CELL = 2.0
X = np.arange(-300, 300, CELL)
SPOT = np.array([40.0, 0, 110.0])  # where the scanner stood
TURN = np.radians(217)


def brink(x):  # a wall that looks south, with two bays that differ
    return 25 * np.sin(x / 45) + 14 * np.sin(x / 17 + 1) + .1 * x


def land(x, z):
    return np.where(z < brink(x), 60 + .05 * x, np.clip(8 - .04 * (z - brink(x)), 0, 8) + .02 * x)


def ledges(x, y):
    return .5 * np.sin(y * .9) + .4 * np.sin(x * .7 + y * .3)


@pytest.fixture(scope="module")
def survey():
    x, z = np.meshgrid(X, X)
    return land(x, z).astype(float), X, X


@pytest.fixture(scope="module")
def shot():
    """What the scanner saw, on its own axes, and the same points where they truly lie."""
    rng = np.random.default_rng(0)
    x = rng.uniform(-170, 230, 400000)
    y = rng.uniform(9, 58, x.size)
    wall = np.stack([x, y, brink(x) + ledges(x, y)], 1)
    x, z = SPOT[0] + rng.normal(0, 60, 60000), SPOT[2] + rng.normal(0, 40, 60000)
    k = z > brink(x) + 2
    P = np.concatenate([wall, np.stack([x, land(x, z), z], 1)[k]])
    eye = SPOT + [0, float(land(SPOT[0], SPOT[2])) + 1.7, 0]
    c, s = np.cos(TURN), np.sin(TURN)
    return scan.Scan(((P - eye) @ np.array([[c, 0, -s], [0, 1, 0], [s, 0, c]])).astype(np.float32), None, False), P


def test_a_scan_finds_its_own_place(survey, shot):
    s, true = shot
    p, off = scan.place(s, *survey)
    assert off < 1.5
    assert np.median(np.linalg.norm(scan.turn(p, s.P.astype(float)) - true, axis=1)) < 2


def test_a_scan_of_somewhere_else_is_refused(shot):
    flat = np.zeros((len(X), len(X))) + np.random.default_rng(0).normal(0, .2, (len(X), len(X)))
    with pytest.raises(ValueError):
        scan.place(shot[0], flat, X, X)


def test_what_stands_before_the_rock_is_left_out(shot):
    P = shot[1]
    tree = P[(P[:, 0] > 0) & (P[:, 0] < 8) & (P[:, 1] < 25) & (P[:, 1] > 10)] + [0, 0, 6]
    x = np.arange(-60, 60, .5)
    f = rockface.hang(np.stack([x, brink(x)], 1), .5, 10, 56, seaward=(0, 300), smooth=1)
    f, _, many = scan.hang(f, np.concatenate([P, tree]))
    f, _ = scan.close(f, np.zeros((*f.shape, 3), np.float32), many)
    assert np.isfinite(f.stand).mean() > .97
    at = f.points()[np.isfinite(f.stand)]
    miss = at[:, 2] - brink(at[:, 0]) - ledges(at[:, 0], at[:, 1])
    assert np.percentile(np.abs(miss), 95) < .6


def test_the_light_of_the_hour_is_taken_away():
    x = np.arange(-40, 40, .25)
    f = rockface.hang(np.stack([x, 0 * x], 1), .25, 0, 50, seaward=(0, 300))
    rng = np.random.default_rng(1)
    bumps = sum(a * f.blur(rng.normal(size=f.shape).astype(np.float32) * s / f.cell, s)[0] for a, s in ((1.2, .8), (1.5, 2.5)))
    f.stand = bumps.astype(np.float32)
    true = .3 * np.exp(.6 * f.blur(rng.normal(size=f.shape).astype(np.float32) * 6, 1.5)[0])
    a, e = np.radians([215, 40])
    sun = np.array([np.sin(a) * np.cos(e), np.sin(e), -np.cos(a) * np.cos(e)])
    seen = (true * (scan.lit(f, sun, f.normals(.5).astype(np.float32), f.stand) + .12))[..., None] * np.float32([1, .95, .85])
    got, dark = scan.bare(f, seen.astype(np.float32), np.ones(f.shape, bool))
    _, az, el, _ = f.data["sun"]
    assert abs(az - 215) < 15 and abs(el - 40) < 15

    def like(c):
        return np.corrcoef(np.log(c.mean(-1))[8:-8, 8:-8].ravel(), np.log(true)[8:-8, 8:-8].ravel())[0, 1]
    assert like(got) > like(seen) + .2
    assert dark.max() > .3


def test_a_file_that_says_where_it_lies(tmp_path):
    laspy, pyproj = pytest.importorskip("laspy"), pytest.importorskip("pyproj")
    from photocopy import geo
    frame = geo.Frame(37.73, -119.645)
    e, n = pyproj.Transformer.from_crs(4326, 32611, always_xy=True).transform(-119.645, 37.73)
    head = laspy.LasHeader(point_format=2, version="1.4")
    head.offsets, head.scales = [e, n, 0], [.001] * 3
    head.add_crs(pyproj.CRS.from_epsg(32611))
    las = laspy.LasData(head)
    q = np.random.default_rng(0).uniform(-100, 100, (5000, 3))
    las.x, las.y, las.z = e + q[:, 0], n + q[:, 1], q[:, 2] + 500
    las.red = las.green = las.blue = np.full(len(q), 40000, np.uint16)
    las.write(tmp_path / "a.las")
    s = scan.read(tmp_path / "a.las", frame)
    assert s.placed and s.colour.max() == 155
    # the map's north leans a little from the true one, and its metres are not quite metres
    assert np.abs(np.linalg.norm(s.P[:, [0, 2]], axis=1) - np.linalg.norm(q[:, :2], axis=1)).max() < .1
    assert np.abs(s.P[:, 1] - 500 - q[:, 2]).max() < .01
