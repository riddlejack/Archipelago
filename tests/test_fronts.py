"""Fronts read off a photo: a made street, drawn through a known camera, has to come back out of its picture."""

from types import SimpleNamespace

import cv2
import numpy as np
import pytest
import shapely

from photocopy import facades as fa
from photocopy import fronts
from photocopy.camera import Camera

BRICK, CREAM, STONE = (150, 82, 62), (222, 208, 170), (120, 116, 110)


def street():
    """Three houses side by side to the north, and behind them a low block that carries a tall slab."""
    boxes = [(-15, -5, 14.0), (-5, 5, 14.0), (5, 15, 14.0)]
    feet = [(shapely.box(a, -40, b, -28), h, True) for a, b, h in boxes] + [(shapely.box(-12, -90, 12, -70), 12.0, True)]
    keys = ["left", "middle", "right", "slab"]
    facts = np.zeros((4, 38), np.float32)
    facts[:, 36] = (1, 1, 0, 1)
    tops = (14, 14, 14, 60)
    spans = [[k, 0, 0, f.bounds[0], 0, f.bounds[1], f.bounds[2], top, f.bounds[3]] for k, (f, _, _), top in zip(keys, feet, tops)]
    return SimpleNamespace(data=dict(footprints=feet, footprint_keys=keys, buildings=dict(spans=spans, facts=facts)),
                           height=lambda x, z: np.zeros(len(np.atleast_1d(x))), place=dict(cc="US", rc="US-NY"), frame=SimpleNamespace(lat=40.72, lon=-73.99), origin_elevation=10.0)


def picture(cam, right=14.0):
    """What a camera sees of it: the houses, four windows a floor, a white cornice on the middle one, no slab, and open sky."""
    im = np.full((int(cam.height), int(cam.width), 3), (238, 236, 230), np.uint8)
    sky = np.ones(im.shape[:2], bool)

    def patch(x0, x1, y0, y1, colour):
        px, _ = cam.project(np.array([[x0, y0, -28], [x1, y0, -28], [x1, y1, -28], [x0, y1, -28.0]]))
        for m, c in ((im, colour), (sky.view(np.uint8), 0)):
            cv2.fillPoly(m, [np.round(px * 16).astype(np.int32)], c, shift=4)
    patch(-200, 200, -20, 0, STONE)
    for (a, b), colour, tall in (((-15, -5), BRICK, 14), ((-5, 5), BRICK, 14), ((5, 15), CREAM, right)):
        patch(a, b, 0, tall, colour)
        for f in range(4):
            for c in range(4):
                x, y = a + 1.25 + 2.5 * c, 1.0 + 3.2 * f
                if y + 1.8 < tall - 0.8:
                    patch(x - 0.55, x + 0.55, y, y + 1.8, (34, 38, 44))
    patch(-5, 5, 13.0, 14, (240, 240, 236))
    return cv2.GaussianBlur(im, (0, 0), 0.8), sky


@pytest.fixture(scope="module")
def seen():
    cam = Camera(1200, 800, 6.0, 7.0, 4.0, 0, 4, 0, 900.0)
    w = street()
    im, sky = picture(cam)
    return w, fronts.read(w, cam, im, dict(above=sky, free=np.ones(sky.shape, np.float32), near=None, camera=cam), old=True)


def test_windows_are_counted(seen):
    for key in ("left", "middle", "right"):
        assert seen[1][key]["bay"] == pytest.approx(2.5, abs=0.15), key
        assert seen[1][key]["fh"] == pytest.approx(3.2, abs=0.25), key


def test_paint_keeps_its_hue_and_its_order(seen):
    left, right = np.array(seen[1]["left"]["wall"]), np.array(seen[1]["right"]["wall"])
    assert left[0] > 2 * left[2]
    assert right @ fronts.LUMA > 2 * (left @ fronts.LUMA)


def test_a_wall_too_far_for_its_windows_still_gives_its_colour():
    cam = Camera(1200, 800, 6.0, 7.0, 170.0, 0, 1, 0, 900.0)  # four and a half pixels a metre
    im, sky = picture(cam)
    got = fronts.read(street(), cam, im, dict(above=sky, free=np.ones(sky.shape, np.float32), near=None, camera=cam))
    left, right = np.array(got["left"]["wall"]), np.array(got["right"]["wall"])
    assert left[0] > 1.6 * left[2] and right @ fronts.LUMA > 1.6 * (left @ fronts.LUMA)
    assert not any("bay" in t for t in got.values())


def test_a_cornice_of_another_colour_is_found(seen):
    trim = np.array(seen[1]["middle"]["trim"])
    assert trim @ fronts.LUMA > 2 * np.array(seen[1]["middle"]["wall"]) @ fronts.LUMA
    assert trim.max() < 1.25 * trim.min()
    assert "trim" not in seen[1]["left"]


def test_an_old_photo_takes_away_what_stands_in_its_sky(seen):
    assert seen[1]["slab"] == dict(gone=True)
    assert not any(t.get("gone") for k, t in seen[1].items() if k != "slab")


def test_only_a_guessed_height_gives_way():
    cam = Camera(1200, 800, 6.0, 7.0, 4.0, 0, 4, 0, 900.0)
    w = street()
    im, sky = picture(cam, right=8.0)
    t = fronts.read(w, cam, im, dict(above=sky, free=np.ones(sky.shape, np.float32), near=None, camera=cam))
    assert t["right"]["height"] == pytest.approx(8, abs=0.6)
    assert "slab" not in t  # it was measured, and this is no old photo


def test_a_family_takes_what_was_measured():
    loft = fa.FAMILIES["cast iron loft"]
    f = fronts.told(dict(wall=[0.16, 0.06, 0.04], bay=2.0, ww=0.95, fh=3.2, wh=1.7), loft, "nyc", True)
    assert f.skin == fa.BRICK and f.bay == 2.0 and len(f.walls) == 1
    assert fronts.told(None, loft, "nyc", True) is loft


def test_the_photo_that_saw_more_has_the_say():
    w = SimpleNamespace(data=dict(fronts=dict(a=dict(k=dict(wall=[.1, .1, .1], area=5.0, bay=2.0)), b=dict(k=dict(wall=[.2, .2, .2], area=9.0)))))
    assert fronts.merge(w)["k"] == dict(wall=[.2, .2, .2], area=9.0, bay=2.0)


def test_a_roof_line_is_measured_on_the_photo():
    """The map says fourteen metres; the photo's middle house ends a metre and a half lower, against the sky."""
    w, cam = street(), Camera(480, 300, y=9.0, z=0.0, f=420.0)
    W = fronts.walls(w, cam)
    ids, _ = fronts.shown(W, cam, 480)
    Y, _ = np.mgrid[0:300, 0:480]
    house = (ids >= 0) & np.isin(ids, [i for i, a in enumerate(W) if a.key != "slab"])
    built = np.where(house, 1 / 28.0, 0).astype(np.float32)  # square on, so all of it is as far
    middle = house & np.isin(ids, [i for i, a in enumerate(W) if a.key == "middle"])
    sky = ~house | (middle & (Y < 150 - (12.5 - 9) * 420 / 28))
    u = dict(built=built, read=np.where(sky, 0, 1 / 28.0).astype(np.float32), walls=house & ~sky, above=sky, camera=cam)
    over = fronts.tops(w, W, cam, u)
    assert abs(over["middle"] - 1.5) < 0.15
    assert abs(over["left"]) < 0.15 and abs(over["right"]) < 0.15


def test_an_edited_photo_gives_the_same_paint():
    """Oranges pushed in the edit are on the ground too, whose colour is measured: that much comes off the walls."""
    cam = Camera(1200, 800, 6.0, 7.0, 4.0, 0, 4, 0, 900.0)
    w = street()
    im, sky = picture(cam)
    push = np.array([1.3, 1.0, 0.75])
    warm = fronts._srgb(fronts._linear(im) * push).round().astype(np.uint8)
    up = dict(above=sky, free=np.ones(sky.shape, np.float32), near=None, camera=cam)
    chart = {k: (0.0, float(np.log(push[0])), float(np.log(push[2])), 40000, a, b) for k, a, b in ((1, 1.2, -0.9), (2, 0.2, -0.4))}
    plain, pushed, mended = (np.array(fronts.read(w, cam, i, up, old=True, chart=c)["left"]["wall"]) for i, c in ((im, None), (warm, None), (warm, chart)))
    ratio = lambda v: np.log([v[0] / v[1], v[2] / v[1]])
    assert np.abs(ratio(pushed) - ratio(plain)).max() > 0.2
    assert np.abs(ratio(mended) - ratio(plain)).max() < 0.08


def test_shops_and_what_photos_say_are_kept_apart(world):
    from photocopy import build
    # who sits outside which door is one list, what photos showed of the walls another, and raising the houses twice doubles neither
    n = len(world.data.get("shopfronts", []))
    assert isinstance(world.data.get("fronts", {}), dict)
    build.restand(world)
    assert len(world.data.get("shopfronts", [])) == n and isinstance(world.data.get("fronts", {}), dict)


def test_a_tower_is_measured_against_what_is_behind_it():
    import math
    cam = Camera(1200, 800, 0.0, 2.0, 0.0, 0, 8, 0, 1400.0)  # looks along -z
    side, ang, eave, peak, z = 6.0, 0.4, 31.0, 47.0, -180.0
    read = np.full((800, 1200), 1 / 900, np.float32)
    broad = side * (abs(math.cos(-math.pi / 2 - ang)) + abs(math.sin(-math.pi / 2 - ang)))
    for y in np.arange(0, peak, .02):
        half = broad / 2 * (1 if y < eave else (peak - y) / (peak - eave))
        near = broad / 2 if y < eave else 0
        for lo, hi, d in ((-half, half, z + near), (-14, 2, z)) if y < 12 else ((-half, half, z + near),):  # beside it a nave
            p, _ = cam.project(np.array([(lo, y, d), (hi, y, d)]))
            r = int(p[0, 1])
            if 0 <= r < 800:
                read[r, int(p[0, 0]):int(p[1, 0]) + 1] = 1 / 178
    w = SimpleNamespace(data=dict(towers=dict(kirk=[(0.0, z, 5.0, ang, 40.0, 58.0)])), height=lambda x, z: np.zeros(1))
    (x, _, wide, e, p), = fronts.towers(w, dict(read=read, near=read, share=1.0, camera=cam))["kirk"]
    assert wide == pytest.approx(side, abs=0.35) and e == pytest.approx(eave, abs=1.2) and p == pytest.approx(peak, abs=0.8)
    assert not fronts.towers(w, dict(read=np.full_like(read, 1 / 178), near=read, share=1.0, camera=cam))  # nothing to tell it from


def test_a_landmark_takes_the_warmth_of_its_stone_but_no_pink():
    f = fronts.painted(dict(wall=[0.52, 0.41, 0.34]), fa.FAMILIES["cast iron loft"])
    r, g, b = fa.linear(f.walls[0])
    assert r > g > b and r / b == pytest.approx(0.52 / 0.34, rel=0.05)
    assert r * b < g * g  # neither purple nor pink


def test_a_church_in_the_blue_shade_of_sunrise_is_no_blue_church():
    f = fronts.painted(dict(wall=[0.14, 0.13, 0.42]), fa.FAMILIES["church"])
    for c in (*f.walls, *f.trim):
        v = fa.linear(c)
        assert v[2] <= v[0] * 1.02


def test_a_pale_house_in_the_alps_is_plastered():
    """The inn at Hallstatt, read off the photo from 170 m, stood there in brown boards."""
    for before in ("alpine", "alpine timber"):
        got = fronts.told(dict(wall=[0.478, 0.438, 0.38]), fa.FAMILIES[before], "alps", False)
        assert got.skin == fa.STUCCO, before
    assert fronts.told(dict(wall=[0.16, 0.11, 0.07]), fa.FAMILIES["alpine timber"], "alps", False).skin == fa.DECK


def test_floors_and_bays_are_told_from_the_top_down(seen):
    t = seen[1]["left"]
    assert t["bays"] == 4 and t["head"] == pytest.approx(12.4, abs=0.3)  # sills at 1.0, 4.2, 7.4 and 10.6
    assert t["floors"] == 3  # over the ground floor
    x0, z0, x1, z1 = t["front"]
    assert (abs(x1 - x0), z0, z1) == (10, -28, -28)


def test_a_blank_wall_has_no_windows():
    r = np.random.default_rng(1)
    for wide in (72, 96, 130, 144):
        f = np.full((210, wide, 3), (140, 95, 80), np.float32)
        for soft, much in ((1, 14), (4, 14), (12, 16), (30, 14)):  # bricks, stains, a tree's shade
            n = cv2.GaussianBlur(r.normal(size=f.shape[:2]).astype(np.float32), (0, 0), soft)
            f += (n / n.std() * much)[..., None]
        g = fronts.windows(np.clip(f, 0, 255).astype(np.uint8), np.ones(f.shape[:2], bool), 15.0)
        assert g is None or not fronts.sure_of(g)


def test_no_wall_turns_blue_by_taking_the_edit_off(monkeypatch):
    cam = Camera(1200, 800, 6.0, 7.0, 4.0, 0, 4, 0, 900.0)
    im, sky = picture(cam)
    monkeypatch.setattr(fronts.dress, "unedited", lambda chart, seen: np.array([.25, 1.0, 4.0]))
    got = fronts.read(street(), cam, im, dict(above=sky, free=np.ones(sky.shape, np.float32), near=None, camera=cam), chart={"any": 1})
    assert not [k for k, t in got.items() if "wall" in t and t["wall"][0] < .7 * t["wall"][2]]


def test_a_house_made_for_a_shop_has_one_where_the_street_is_full_of_trade():
    from photocopy.buildings import _trading
    assert _trading(.6, None) == .6 and _trading(.6, 3) == .6 * .62  # as before, where little is known or few trade
    assert _trading(.6, 14) > .93 and _trading(.92, 14) > .98
    assert _trading(.3, 14) == .3 and _trading(.6, 0) < .1  # flats with a shop here and there stay so, and a quiet lane stays quiet
