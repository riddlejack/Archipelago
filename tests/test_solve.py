"""The solver, asked where a picture of the valley was taken from when the answer is known."""

import math

import numpy as np
import pytest

import place
from photocopy import camera, solve

QUIET = dict(log=lambda *_: None)


def out_by(world, truth, found):
    """How far, in pixels of a 1600-pixel photo, the solved camera puts what the real one saw."""
    u, v = np.meshgrid(np.linspace(40, truth.width - 40, 40), np.linspace(40, truth.height - 40, 30))
    P, d = place.trace(world, truth, np.column_stack([u.ravel(), v.ravel()]))
    P = P[(d > 150) & np.isfinite(d)]
    s = solve.WORK / truth.width
    a, b = truth.project(P)[0] * s, found.scaled(truth.width).project(P)[0] * s
    return np.median(np.hypot(*(a - b).T))


def moved(truth, found):
    return math.hypot(truth.x - found.x, truth.z - found.z)


def test_which_way_from_the_skyline_alone():
    """A jagged horizon drawn from a formula, and no compass."""
    az = np.arange(0, 360, 0.1)
    line = lambda a: 6 + 3 * np.sin(np.radians(a * 3 + 40)) + 1.8 * np.sin(np.radians(a * 11)) + 1.1 * np.sin(np.radians(a * 29 + 10)) + 0.6 * np.sin(np.radians(a * 67))
    cam = camera.Camera(1600, 1066, 0, 0, 0, 222.0, 4.0, 1.0, 1500.0)
    u, v = np.meshgrid(np.arange(1600) + 0.5, np.arange(1066) + 0.5)
    d = cam.rays(np.column_stack([u.ravel(), v.ravel()]))
    land = np.degrees(np.arcsin(d[:, 1])) < line(np.degrees(np.arctan2(d[:, 0], -d[:, 2])) % 360)
    im = np.where(land[:, None], [70, 80, 60], [170, 195, 225]).astype(np.uint8).reshape(1066, 1600, 3)
    best = solve.bearings(solve.look(im), az, line(az), [1500.0], 800, 533)[0]
    assert (best["yaw"] - 222 + 180) % 360 - 180 == pytest.approx(0, abs=0.5)
    assert best["pitch"] == pytest.approx(4, abs=0.6)


def test_a_phone_photo_with_a_bad_compass(world, camera, picture):
    fit = solve.solve(world, picture, vfov=50.6, fov_known=True, bearing=40, accuracy=5, **QUIET)
    assert fit.confidence == "high"
    assert out_by(world, camera, fit.camera) < 3
    assert moved(camera, fit.camera) < 4


def test_a_scanned_print_that_says_nothing(world, camera, picture):
    fit = solve.solve(world, picture, vfov=60, fov_known=False, bearing=None, accuracy=5, **QUIET)
    assert out_by(world, camera, fit.camera) < 4
    assert fit.camera.vfov == pytest.approx(camera.vfov, abs=1)


def test_named_peaks_are_enough(world, camera):
    """Pins alone, on a photo with nothing else to read in it."""
    P = np.array([[p["x"], p["y"], p["z"]] for p in world.data["peaks"]])
    uv, d = camera.project(P)
    on = np.flatnonzero((d > 0) & (uv[:, 0] > 0) & (uv[:, 0] < camera.width) & (uv[:, 1] > 0) & (uv[:, 1] < camera.height))
    pins = [dict(name=str(i), world=P[i].tolist(), px=uv[i].tolist()) for i in on]
    assert len(pins) >= 4
    blank = np.full((int(camera.height), int(camera.width), 3), 128, np.uint8)
    fit = solve.solve(world, blank, vfov=58, fov_known=False, accuracy=5, pins=pins, **QUIET)
    assert fit.method == "pins" and fit.rms_px < 3
    assert (fit.camera.yaw - camera.yaw + 180) % 360 - 180 == pytest.approx(0, abs=0.3)


def test_two_pins_give_the_lens_too():
    from dataclasses import replace
    true = solve.Camera(1000, 750, 0, 1.6, 0, 255, 6, 1, 1500, 500, 375)
    X = np.array([[-900.0, 160, 60], [-1500, 330, 700]])
    pins = [dict(world=x.tolist(), px=u.tolist()) for x, u in zip(X, true.project(X)[0])]
    got = solve._from_pins(replace(true, yaw=0, pitch=0, roll=0, f=700), pins, 5, False, False)
    assert abs((got.yaw - 255 + 180) % 360 - 180) < 1 and abs(got.f / 1500 - 1) < 0.05


def test_a_photo_of_somewhere_else_is_not_locked(world):
    """Noise that belongs to no place must not come back as a sure answer."""
    rng = np.random.default_rng(3)
    import cv2
    im = cv2.GaussianBlur(rng.integers(0, 255, (800, 1200, 3), np.uint8), (0, 0), 9)
    im = cv2.normalize(im, None, 0, 255, cv2.NORM_MINMAX)
    fit = solve.solve(world, im, vfov=50, fov_known=True, bearing=90, accuracy=5, **QUIET)
    assert fit.confidence in ("low", "none")


def test_mountains_alone_do_not_settle_a_coarse_survey(world, camera):
    """Far ridges can line up to the pixel over ground known only every 30 m; that is not the last word on where the eye was."""
    from dataclasses import replace
    rough = replace(world, data={**world.data, "scans": [None, None], "native": [np.full(world.ground[0].shape, 30.0, np.float32)]})
    fit = solve.Fit(camera, "edges", median_px=0.8, horizon=0.9, margin=0.2, survey_m=solve.spacing(rough, 0, 0))
    assert fit.rough_ground and fit.confidence == "medium" and fit.dict()["survey_m"] == 30
    assert replace(fit, settled=True).confidence == "high"  # something near by was pinned
    assert replace(fit, survey_m=1.0).confidence == "high"
    assert replace(fit, horizon=0.1, margin=0.0).confidence == "low"


def test_a_straightened_photo_is_shown_as_the_lens_saw_it(camera, picture):
    """Pulled out toward one side by hand: what comes back is the lens's picture, whole at its edges, and each thing where that camera sees it."""
    from dataclasses import replace
    bent = replace(camera, kx=-.4, ky=.1)
    plain, turn = __import__("photocopy.camera", fromlist=["unstraighten"]).unstraighten(bent)
    assert plain.kx == plain.ky == 0
    corners = bent.project(plain.position + plain.rays(np.array([[0, 0], [plain.width, 0], [plain.width, plain.height], [0, plain.height]], float)))[0]
    assert (corners > -.01).all() and (corners < [plain.width + .01, plain.height + .01]).all()
    ways = plain.rays(np.random.default_rng(1).uniform(50, 1000, (40, 2)))
    assert np.allclose(bent.rays(bent.project(bent.position + ways * 80)[0]), ways)
    at = np.zeros((round(bent.height), round(bent.width)), np.float32)
    x, y = bent.project(bent.position + plain.rays([[700.5, 500.5]]) * 50)[0][0]
    yy, xx = np.mgrid[:at.shape[0], :at.shape[1]]
    at[(xx - x) ** 2 + (yy - y) ** 2 < 36] = 1
    r, c = np.nonzero(turn(at, 1) > .5)
    assert abs(r.mean() - 500) < 1.5 and abs(c.mean() - 700) < 1.5


def test_a_thing_in_a_photo_is_looked_for_only_from_where_it_is_in_sight():
    from types import SimpleNamespace

    from photocopy.raster import Grid
    n = 400
    g = Grid(400, n)
    x, z = g.centres()
    ground = np.zeros((n, n), np.float32)
    top = np.where((np.abs(x) < 4) & (np.abs(z) < 4), 20, 0) + np.where((np.abs(z - 40) < 3) & (np.abs(x) < 60), 30, 0)  # a lighthouse, and a long high house south of it
    world = SimpleNamespace(grids=[g], data={"wet": {0: x > 100}}, height=lambda a, b, kind="ground": np.atleast_1d(g.sample(top.astype(np.float32) if kind == "top" else ground, np.asarray(a, float), np.asarray(b, float))))
    spots = np.array(solve._facing(world, np.array([0, 20.0, 0]), 300, 1.6))
    assert len(spots) > 40 and spots[:, 0].max() < 102  # nobody stands in the water
    behind = (spots[:, 1] > 45) & (np.abs(spots[:, 0]) < .8 * spots[:, 1])
    assert not behind.any() and (spots[:, 1] < -100).any()


def test_a_photo_from_the_top_of_a_tower(world):
    """The spot given is the tower itself, and nobody wrote down that the photographer had climbed it."""
    from dataclasses import replace
    g = world.grids[0]
    X, Z = g.centres()
    tower = (np.abs(X + 20) < 3.5) & (np.abs(Z + 20) < 3.5)
    far = np.hypot(X + 20, Z + 20)
    town = (far > 12) & (far < 60)  # its houses hide the mountains from whoever stands in the street
    top = np.where(tower, world.ground[0] + 46, np.where(town, world.ground[0] + 20, world.top[0])).astype(np.float32)
    high = replace(world, top=[top, *world.top[1:]])
    true = place.shot(world, width=1200, height=800, x=-20, z=-24.5, yaw=14, pitch=0, eye=47.6)  # over its parapet
    fit = solve.solve(high, place.photograph(high, true), vfov=50, fov_known=True, bearing=20, accuracy=5, at=(-20, -20), **QUIET)
    assert abs(fit.camera.y - true.y) < 6 and out_by(high, true, fit.camera) < 8


def test_nobody_photographs_from_the_top_of_a_tree(world):
    """Tall things near the spot count as towers only where no wood stands: a line of cottonwoods once put Ansel Adams 14 m over a street that was never there."""
    from types import SimpleNamespace

    from shapely.geometry import box

    from photocopy import surface
    g = world.grids[0]
    cover = np.full((g.n, g.n), surface.GRASS)
    X, Z = g.centres()
    cover[(np.abs(X) < 10) & (np.abs(Z) < 10)] = surface.FOREST
    w = SimpleNamespace(grids=world.grids, data={"classes": [cover], "near": {"building": [SimpleNamespace(geom=box(4, 4, 8, 8))]}})
    assert solve._leafy(w, np.array([0., 6., 30.]), np.array([0., 6., 30.])).tolist() == [True, False, False]  # a wood, a tower in it, and the open
