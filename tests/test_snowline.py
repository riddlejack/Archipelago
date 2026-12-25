"""The snow on a mountain, read off a photo of it."""

from types import SimpleNamespace

import numpy as np
from scipy import ndimage

from photocopy import snowline
from photocopy.build import Grid
from photocopy.camera import Camera
from photocopy.surface import ALBEDO, FOREST, ROCK, SNOW, patchy


def _range():
    """A ridge six kilometres off, white from 500 metres up by the satellite; and the photo of it, with snow from 850."""
    n, cell = 512, 32.0
    grids = [Grid(256, 64), Grid(1024, 64), Grid(n * cell / 2, n)]
    Z, X = np.mgrid[0:n, 0:n]
    X, Z = (X + .5) * cell - n * cell / 2, (Z + .5) * cell - n * cell / 2
    y = np.maximum(1200 - np.abs(Z + 6000) * .55, 0) + ndimage.gaussian_filter(np.random.default_rng(3).normal(0, 1, (n, n)), 3) * 60
    y = np.where(np.hypot(X, Z) < 2500, 0, y).astype(np.float32)
    k = np.where(y > 500, SNOW, FOREST).astype(np.uint8)
    c = np.where((k == SNOW)[..., None], .6, ALBEDO[FOREST]).astype(np.float32)
    k[(y > 420) & (y <= 500)], c[(y > 420) & (y <= 500)] = ROCK, (.13, .13, .12)
    flat = lambda g: np.zeros((g.n, g.n), np.float32)
    w = SimpleNamespace(grids=grids, ground=[flat(grids[0]), flat(grids[1]), y], data=dict(
        classes=[np.zeros((64, 64), np.uint8)] * 2 + [k], colours=[np.full((64, 64, 3), .1, np.float32)] * 2 + [c], sats=[None, None, c]))
    w.height = lambda x, z, what="top": np.where(np.hypot(x, z) > 2500, ndimage.map_coordinates(y, [(z + n * cell / 2) / cell - .5, (x + n * cell / 2) / cell - .5], order=1, mode="nearest"), 0.)
    cam = Camera(900, 600, y=20.0, pitch=4, f=900)
    R = cam.rays(np.column_stack([a.ravel() + .5 for a in np.mgrid[0:600, 0:900][::-1]]))
    # march each ray to the hill
    hit, at = np.zeros(len(R), bool), np.zeros((len(R), 2))
    for t in np.arange(2600, 7000, 40.):
        P = cam.position + R * t
        new = ~hit & (P[:, 1] < w.height(P[:, 0], P[:, 2]))
        at[new], hit[new] = P[new][:, [0, 2]], True
    high = w.height(at[:, 0], at[:, 1])
    v = np.where(~hit, 150, np.where(high > 850, 225, 60))
    return w, cam, np.repeat(v.reshape(600, 900, 1), 3, 2).astype(np.uint8), X, Z, y


def test_snow_lies_where_the_photo_has_it():
    w, cam, image, X, Z, y = _range()
    first = w.data["classes"][2].copy()
    moved, say = snowline.settle(w, "one", 0, cam.scaled(450), image)  # (solved on a smaller copy)
    assert moved and say["cells"] > 1000
    k, face = w.data["classes"][2], (y > 560) & (Z > -5900) & (np.abs(X) < 2200)
    assert (k[face & (y > 900)] == SNOW).mean() > .9 and (k[face & (y < 800)] == SNOW).mean() < .1
    assert (k[y < 200] == first[y < 200]).all()  # the woods below are left alone
    # another photo, of a day further off, changes nothing; and with the photo gone the satellite's comes back
    now = k.copy()
    assert snowline.settle(w, "two", 40, cam, image[:, ::-1]) == (False, None) and (w.data["classes"][2] == now).all()
    assert snowline.settle(w, "one", 0)[0] and (w.data["classes"][2] == first).all() and "snowed" not in w.data


def test_a_mountain_all_of_one_shade_says_nothing():
    w, cam, image, *_ = _range()
    first = w.data["classes"][2].copy()
    dull = np.where(image == 150, 150, 90 + np.random.default_rng(1).integers(0, 12, image.shape)).astype(np.uint8)
    assert snowline.settle(w, "one", 0, cam, dull) == (False, None) and (w.data["classes"][2] == first).all()


def test_a_photo_full_of_snow_says_so_and_one_of_grass_too():
    from types import SimpleNamespace

    from photocopy import parts
    h, w = 120, 160
    rng = np.random.default_rng(2)
    kinds = np.full((h, w), parts.EARTH)
    kinds[:40] = parts.SKY
    kinds[40:60, 60:100] = parts.HOUSE
    likely = np.eye(14, dtype=np.float32)[kinds]

    def photo(ground):
        im = np.empty((h, w, 3), np.float32)
        im[:] = ground
        im[80:, :50] *= (.62, .7, .86)  # in the shade, where it is blue
        im[:40], im[40:60, 60:100] = (110, 160, 225), (240, 240, 238)
        return (im + rng.normal(0, 4, im.shape)).clip(0, 255).astype(np.uint8)
    world = lambda deep, warm: SimpleNamespace(data={"weather": {"snow_depth": deep, "temperature_2m": warm}})
    snow, grass = photo((236, 238, 242)), photo((96, 110, 62))
    deep, where = snowline.told(world(.02, -3), snow, likely)
    assert deep > .05 and where[90].mean() > .9 and not where[:40].any()
    assert snowline.told(world(.3, -3), snow, likely)[0] is None  # the record has it too
    assert snowline.told(world(0, 24), snow, likely) == (None, None)  # white sand in summer
    assert snowline.told(world(.2, 1), grass, likely)[0] == 0
    assert snowline.told(world(0, 12), grass, likely) == (None, None)


def test_a_photo_without_a_date_is_of_the_winter_if_its_ground_is_white(tmp_path, monkeypatch):
    from PIL import Image

    from photocopy import __main__ as cli, parts
    rng = np.random.default_rng(4)
    im = np.full((120, 160, 3), (236, 238, 242), np.float32)
    im[:40] = (110, 160, 225)
    im = (im + rng.normal(0, 4, im.shape)).clip(0, 255).astype(np.uint8)
    Image.fromarray(im).save(tmp_path / "a.png")
    kinds = np.full((120, 160), parts.EARTH)
    kinds[:40] = parts.SKY
    monkeypatch.setattr(cli, "_likely", lambda arr, close=False: np.eye(14, dtype=np.float32)[kinds])
    assert cli._winter(tmp_path / "a.png", 43).month == 1 and cli._winter(tmp_path / "a.png", -44).month == 7
    assert cli._winter(tmp_path / "a.png", 20) is None  # a white beach


def test_a_photo_of_a_mountain_whose_snow_has_gone_says_so():
    w, cam, image, X, Z, y = _range()
    changed, say = snowline.settle(w, "august", 1.0, cam, np.where(image == 150, 150, 45 + np.random.default_rng(1).integers(0, 40, image.shape)).astype(np.uint8))
    assert changed and say["mean"] == 0 and not (w.data["classes"][2] == SNOW).any()


def test_pale_warm_rock_is_told_from_snow_by_its_hue():
    w, *_, y = _range()
    assert "warm" not in patchy(w)  # grey rock: its hue tells nothing
    w.data["colours"][2][w.data["classes"][2] == ROCK] = (.15, .13, .11)
    assert 1.3 < patchy(w)["warm"] < 1.4
