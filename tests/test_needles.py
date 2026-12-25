"""Needles or leaves, told by how dark a tree is in a photo."""

import cv2
import numpy as np

from photocopy import needles
from photocopy.camera import Camera

HELD = ["picea-glauca", "populus-tremuloides"]


def _wood(rng, dark_left=True):
    """Trees on the slope before a lens: those to the left are dark in the photo, those to the right light, whatever the world made them."""
    c = Camera(width=1200, height=800, x=0, y=30, z=0, yaw=0, pitch=-8, f=1000.0)
    n = 700
    z, x = -rng.uniform(120, 420, n), rng.uniform(-1, 1, n)
    x = x * -z * .5
    T = np.zeros((n, 12), np.float32)
    T[:, 0], T[:, 2], T[:, 3], T[:, 4] = x, z, rng.uniform(8, 14, n), rng.uniform(1.6, 2.6, n)
    T[:, 11] = rng.random(n) < .5
    T[:, 5], T[:, 6:9] = T[:, 11] * 5 + 1, .08
    v = np.full((800, 1200), 120, np.uint8)
    px, d = c.project(T[:, :3] + np.array([[0, 1, 0]]) * .55 * T[:, 3:4])
    for i in np.argsort(-d):
        cv2.ellipse(v, (int(px[i, 0]), int(px[i, 1])), (max(1, int(1000 * T[i, 4] / d[i])), int(500 * T[i, 3] / d[i])), 0, 0, 360, int((40 if (x[i] < 0) == dark_left else 130) * rng.uniform(.9, 1.1)), -1)
    v = np.clip(v + rng.normal(0, 4, v.shape), 0, 255).astype(np.uint8)
    u = dict(camera=c, free=np.full((400, 600), 1e-4, np.float32), wet=None)
    return u, T, np.repeat(v[..., None], 3, 2)


def test_the_dark_ones_have_needles(monkeypatch):
    from photocopy import unfold
    monkeypatch.setattr(unfold, "woods", lambda image, size: np.ones(size, np.float32))
    u, T, image = _wood(np.random.default_rng(1))
    out, new = needles.tell(u, T, image, HELD)
    left = T[:, 0] < -15
    right = T[:, 0] > 15
    assert (out[left, 11] == 0).mean() > .9 and (out[right, 11] == 1).mean() > .9
    assert new.sum() > 200
    assert (out[:, 5] == out[:, 11] * 5 + 1).all()  # all that belongs to a kind comes with it
    assert np.allclose(out[:, :4], T[:, :4])  # where it stands and how tall is the survey's to say


def test_a_wood_all_of_a_tone_stays_as_it_was(monkeypatch):
    from photocopy import unfold
    monkeypatch.setattr(unfold, "woods", lambda image, size: np.ones(size, np.float32))
    u, T, image = _wood(np.random.default_rng(2))
    flat = np.clip(120 + np.random.default_rng(0).normal(0, 6, image.shape), 0, 255).astype(np.uint8)
    out, new = needles.tell(u, T, flat, HELD)
    assert not new.any() and (out == T).all()


def test_only_one_kind_grows_here():
    u, T, image = _wood(np.random.default_rng(3))
    T[:, 11] = 0
    out, new = needles.tell(u, T, image, HELD)
    assert not new.any()


def test_which_have_needles():
    assert needles.of(["picea-abies", "quercus-robur", "juniperus-virginiana"]).tolist() == [True, False, True]


def test_far_needles_behind_haze_are_still_needles(monkeypatch):
    from photocopy import unfold
    monkeypatch.setattr(unfold, "woods", lambda image, size: np.ones(size, np.float32))
    u, T, image = _wood(np.random.default_rng(4))
    # what is far off is drawn high in the frame: air lifts it until the farthest needles are lighter than the nearest leaves
    px, d = u["camera"].project(T[:, :3])
    lift = np.interp(np.arange(800), [px[:, 1].min(), px[:, 1].max()], [1.0, 0.0])[:, None, None]
    near = np.clip(image * (.12 + 1.4 * lift ** 2), 0, 255).astype(np.uint8)
    out, _ = needles.tell(u, T, near, HELD)
    left, right = T[:, 0] < -15, (T[:, 0] > 15) & (d < 170)
    assert (out[left, 11] == 0).mean() > .85 and (out[right, 11] == 1).mean() > .85


def _shaped(rng, spires: bool):
    """A wood of one tone before a blue hill, its crowns drawn as spires or as domes."""
    u, T, _ = _wood(rng)
    T = T[::5]
    T[:, 3], T[:, 4] = rng.uniform(16, 22, len(T)), 3
    c, im = u["camera"], np.full((800, 1200, 3), (110, 130, 170), np.uint8)
    foot, d = c.project(T[:, :3])
    for i in np.argsort(-d):
        h, (x, y) = 1000 * T[i, 3] / d[i], foot[i]
        if spires:
            cv2.fillPoly(im, [np.array([[x - .17 * h, y], [x, y - h], [x + .17 * h, y]], int)], (50, 75, 40))
        else:
            cv2.ellipse(im, (int(x), int(y - .55 * h)), (max(1, int(.38 * h)), max(1, int(.45 * h))), 0, 0, 360, (50, 75, 40), -1)
    return u, T, im


def test_a_wood_of_one_tone_goes_by_its_outline(monkeypatch):
    from photocopy import unfold
    monkeypatch.setattr(unfold, "woods", lambda image, size: np.ones(size, np.float32))
    for spires, kind in ((True, 0), (False, 1)):
        u, T, image = _shaped(np.random.default_rng(4), spires)
        there = needles.seen(u, T, image)[0]
        out, new = needles.tell(u, T, image, HELD)
        assert new.any() and (out[there, 11] == kind).mean() > .85


def test_no_tree_takes_its_breadth_from_one_that_is_gone(monkeypatch):
    from photocopy import unfold
    monkeypatch.setattr(unfold, "woods", lambda image, size: np.ones(size, np.float32))
    u, T, image = _wood(np.random.default_rng(1))
    gone = np.random.default_rng(2).random(len(T)) < .3
    T[gone, 3] = 0  # as the woods of an old photo hold those that had not come up
    out, new = needles.tell(u, T, image, HELD)
    assert new[~gone].sum() > 100
    assert (out[~gone, 4] < .5 * out[~gone, 3]).all()


def test_in_october_the_green_ones_have_needles_in_the_sun_and_out_of_it(monkeypatch):
    """Firs in the sun are as light as beeches in the shade; but the ones are green and the others gold."""
    from photocopy import unfold
    monkeypatch.setattr(unfold, "woods", lambda image, size: np.ones(size, np.float32))
    u, T, image = _wood(np.random.default_rng(4))
    c = u["camera"]
    left = np.arange(1200)[None] < c.project(np.array([[0., 30, -200]]))[0][0, 0]
    sun = np.where(np.arange(800)[:, None] // 40 % 2, 1.0, .45)  # (light and shade in bands across both)
    photo = np.where(left[..., None], np.array([70, 84, 40]), np.array([98, 84, 30])) * sun[..., None] * (image[..., :1] > 0)
    out, _ = needles.tell(u, T, np.clip(photo, 0, 255).astype(np.uint8), HELD)
    assert (out[T[:, 0] < -15, 11] == 0).mean() > .9 and (out[T[:, 0] > 15, 11] == 1).mean() > .9


def test_what_is_green_in_october_is_no_larch(monkeypatch):
    from photocopy import unfold
    monkeypatch.setattr(unfold, "woods", lambda image, size: np.ones(size, np.float32))
    u, T, image = _wood(np.random.default_rng(4))
    T[T[:, 11] == 0, 11] = np.where(np.arange((T[:, 11] == 0).sum()) % 2, 2, 0)  # half of the needle trees are larches
    c = u["camera"]
    left = np.arange(1200)[None] < c.project(np.array([[0., 30, -200]]))[0][0, 0]
    photo = np.where(left[..., None], np.array([70, 84, 40]), np.array([98, 84, 30])) * (image[..., :1] > 0)
    out, _ = needles.tell(u, T, photo.astype(np.uint8), [*HELD, "larix-decidua"])
    assert (out[T[:, 0] < -15, 11] == 0).mean() > .9 and (out[T[:, 0] > 15, 11] != 0).mean() > .9


def test_how_far_autumn_has_come(monkeypatch):
    from photocopy import unfold
    monkeypatch.setattr(unfold, "woods", lambda image, size: np.ones(size, np.float32))
    kinds = {"picea-glauca": dict(leaf=[.07, .11, .04]), "populus-tremuloides": dict(leaf=[.09, .18, .05], autumn=[[.60, .40, .04], [.50, .32, .03]])}
    u, T, _ = _wood(np.random.default_rng(5))
    c, green, gold = u["camera"], np.array([.09, .18, .05]), np.array([.55, .36, .035])
    px, d = c.project(T[:, :3] + np.array([[0, 1, 0]]) * .55 * T[:, 3:4])

    def photo(far, cast=1.0):
        v = np.zeros((800, 1200, 3), np.uint8) + np.uint8(90)
        for i in np.argsort(-d):
            hue = (np.array([.07, .11, .04]) if T[i, 11] == 0 else green + (gold - green) * far) * [cast, 1, 1]
            cv2.ellipse(v, (int(px[i, 0]), int(px[i, 1])), (max(2, int(1000 * T[i, 4] / d[i])), int(500 * T[i, 3] / d[i])), 0, 0, 360, tuple(int(q) for q in 255 * hue ** (1 / 2.2)), -1)
        return v
    some = [needles.turned(u, T, photo(q), HELD, kinds, 800.0) for q in (.1, .5, .9)]
    # (a little short of it, for no crown is free of its neighbours)
    assert np.allclose([q[0] for q in some], (.1, .45, .8), atol=.14) and all(790 < q[1] < 810 for q in some)
    assert abs(needles.turned(u, T, photo(.5, 1.15), HELD, kinds, 800.0)[0] - some[1][0]) < .06  # a picture warmed by hand says the same
    assert needles.turned(u, T[:30], photo(.5), HELD, kinds, 800.0) is None
