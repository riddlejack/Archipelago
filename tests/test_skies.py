"""Clouds read out of a made-up photo of a made-up sky."""
import math

import cv2
import numpy as np
import pytest

from photocopy import skies
from photocopy.camera import Camera
from photocopy.sources import aurora

W, H = 1024, 683
CAM = Camera(W, H, yaw=250, pitch=8, f=H / 2 / math.tan(math.radians(24)))
LINE = np.full(W, 470.0)


def photo(cloud, white=0.9):
    """Blue that pales toward the skyline, cloud of a given thickness over it, dark land below."""
    y = np.arange(H)[:, None, None] / 470
    sky = np.array([.10, .24, .62]) * (1 - y) + np.array([.38, .55, .80]) * y
    im = sky * (1 - cloud[..., None]) + white * cloud[..., None]
    im[470:] = (.05, .08, .03)
    return (np.clip(im, 0, 1) ** (1 / 2.2) * 255).round().astype(np.uint8)


def puffs():
    y, x = np.mgrid[0:H, 0:W]
    return np.clip(sum(np.exp(-(((x - a) / 90) ** 2 + ((y - b) / 38) ** 2) ** 2) for a, b in ((220, 120), (700, 90), (520, 300))), 0, 1).astype(np.float32)


def test_finds_the_clouds_where_they_are():
    c = puffs()
    s = skies.read(photo(c), LINE, CAM)
    up = np.s_[5:440, 5:-5]
    assert np.corrcoef(s.cloud[up].ravel(), c[up].ravel())[0, 1] > 0.95
    assert s.kind == "heap"
    assert abs(s.cover - (c[:466] > 0.5).mean()) < 0.06
    assert s.known[100, 500] > 0.95 and s.known[-5, 500] < 0.1


def test_clear_and_closed_skies():
    assert skies.read(photo(np.zeros((H, W), np.float32)), LINE, CAM).cover < 0.02
    shut = skies.read(photo(np.ones((H, W), np.float32), 0.6), LINE, CAM)
    assert shut.kind == "sheet" and shut.cover > 0.95


def test_cloud_is_found_without_colour():
    """Black and white: open sky is smooth with brighter cloud round it, and a smooth place under dark cloud is rain."""
    c, all_ = puffs(), np.ones((H, W), bool)
    mono = lambda im: np.repeat(cv2.cvtColor(im, cv2.COLOR_RGB2GRAY)[..., None], 3, -1)
    s = skies.read(mono(photo(c)), LINE, CAM, above=all_, bare=True, record=.2)
    up = np.s_[5:440, 5:-5]
    assert np.corrcoef(s.cloud[up].ravel(), c[up].ravel())[0, 1] > 0.9 and s.paint is None
    plain = mono(photo(np.zeros((H, W), np.float32)))
    for record, cloud in ((.1, 0), (.95, 1)):  # nothing in it to tell by
        assert abs(skies.read(plain, LINE, CAM, above=all_, bare=True, record=record).cloud[up].mean() - cloud) < 0.02
    y, x = np.mgrid[0:H, 0:W]
    storm = np.where(y < 250 + 20 * np.sin(x / 60), 40 + 22 * np.sin(x / 23 + y / 31) * np.sin(y / 17), 95)
    storm[470:] = 20
    s = skies.read(np.repeat(storm[..., None].astype(np.uint8), 3, -1), LINE, CAM, above=all_, bare=True, record=.8)
    assert s.cloud[up].min() > 0.95 and s.light[60:200].mean() < s.light[300:430].mean() and 0.7 < s.cover < 0.85


def test_a_beam_across_the_sky_is_not_a_cloud():
    im = photo(np.zeros((H, W), np.float32))
    im[200:225] = (95, 62, 40)
    s = skies.read(im, LINE, CAM)
    assert s.cloud[190:235].max() < 0.2
    # and behind it the sky goes on in its own colours
    assert np.abs(s.paint[190:235].astype(int) - photo(np.zeros((H, W), np.float32))[190:235]).max() < 14


def test_what_stands_before_the_sky_can_be_marked():
    im, there = photo(np.zeros((H, W), np.float32)), np.zeros((H // 2, W // 2), bool)
    im[100:300, 400:440] = 250  # a white mast looks like cloud
    there[48:152, 198:222] = True
    whole = cv2.resize(there.astype(np.uint8), (W, H)) > 0
    assert skies.read(im, LINE, CAM).cloud[150:250, 410:430].min() > 0.8
    s = skies.read(im, LINE, CAM, hole=whole)
    assert s.cloud[150:250, 410:430].max() < 0.2 and s.paint[200, 420, 0] < 140


def test_says_nothing_of_a_sky_it_cannot_read():
    im = photo(puffs())
    assert skies.read(im, LINE, CAM, sun=-5) is None
    assert skies.read(im // 12, LINE, CAM) is None
    assert skies.read(im, np.full(W, np.nan), CAM) is None


@pytest.mark.parametrize("place, low, high", [((68.35, 18.84), 64, 68), ((51.5, -0.1), 52, 55), ((-46.4, 168.3), 48, 54)])
def test_magnetic_latitude(place, low, high):
    assert low < aurora.latitude(*place) < high


def dark(im, k):
    return (((im / 255.0) ** 2.2 * k) ** (1 / 2.2) * 255).round().astype(np.uint8)


ABOVE = np.arange(H)[:, None] * np.ones(W) < 470


def test_dusk_clouds_are_the_dark_ones():
    c = puffs()
    im = dark(photo(c, white=0.06), 0.3)
    assert skies.read(im, np.full(W, np.nan), CAM, sun=-6) is None  # by its colours alone nobody could tell
    s = skies.read(im, np.full(W, np.nan), CAM, sun=-6, above=ABOVE)
    up = np.s_[5:330, 5:-5]
    assert np.corrcoef(s.cloud[up].ravel(), c[up].ravel())[0, 1] > 0.85
    assert 0.02 < s.cover < 0.35 and s.glow is None


def test_night_and_its_aurora():
    im = dark(photo(np.zeros((H, W), np.float32)), 0.02)
    still = skies.read(im, np.full(W, np.nan), CAM, sun=-20, above=ABOVE)
    assert still.doc() == dict(kind="night", glow=0.0)
    im[50:400, 300:420] = (20, 190, 60)
    s = skies.read(im, np.full(W, np.nan), CAM, sun=-20, above=ABOVE)
    assert s.glow > 0.8 and abs(int(s.paint[200, 360, 1]) - 190) < 6


def test_far_sea_is_not_sky():
    im = photo(np.zeros((H, W), np.float32))
    y = (430 + 0.01 * np.arange(W)).astype(int)
    for x in range(W):
        im[y[x]:470, x] = (20, 60, 110)
    s = skies.read(im, np.full(W, np.nan), CAM, above=ABOVE)
    assert (s.paint[450, 100].astype(int) - im[455, 100]).min() > 40


def test_dust_on_the_glass_is_wiped_off_and_a_small_cloud_is_not():
    im = photo(np.zeros((H, W), np.float32)).astype(np.float32)
    y, x = np.mgrid[0:H, 0:W]
    at = lambda a, b, r: np.exp(-((x - a) ** 2 + (y - b) ** 2) / r ** 2)[..., None]
    im = im + 22 * at(300, 150, 6) + 20 * at(640, 220, 5) + (np.array([245, 246, 250]) - im) * at(480, 100, 10)
    im = np.clip(im, 0, 255).round().astype(np.uint8)
    s = skies.read(im, LINE, CAM)
    clean = photo(np.zeros((H, W), np.float32)).astype(int)
    assert abs(s.paint[150, 300] - clean[150, 300]).max() < 8 and abs(s.paint[220, 640] - clean[220, 640]).max() < 8
    assert s.paint[100, 480, 0] > 200


def curtains():
    """Upright streaks of green on a dark sky, over dark land."""
    y, x = np.mgrid[0:H, 0:W].astype(np.float32)
    g = np.clip(np.sin(x / 14 + 1.5 * np.sin(y / 160)), 0, 1) * np.clip(1 - np.abs(y - 260) / 220, 0, 1)
    im = np.stack([0.02 + 0.03 * g, 0.03 + 0.55 * g, 0.04 + 0.1 * g], -1)
    im[470:] = 0.01
    return (np.clip(im, 0, 1) ** (1 / 2.2) * 255).round().astype(np.uint8)


def test_a_fair_sky_is_rid_of_crumbs_and_of_the_shine_on_the_glass():
    cloud, el = np.zeros((300, 400), np.float32), np.repeat(np.linspace(40, 0, 300, dtype=np.float32)[:, None], 400, 1)
    cloud[60:110, 80:190] = 0.8  # a cloud
    cloud[40:46, 300:306] = 0.7  # a fly
    cloud[30:90, 250:290] = 0.05  # a pale patch where the light caught the pane
    cloud[280:286, 300:310] = 0.7  # far off and low, where clouds do look this small
    out = skies._tidy(cloud, el)
    assert out[85, 130] == pytest.approx(0.8, abs=0.01)
    assert out[38:48, 298:308].max() < 0.05 and out[30:90, 250:290].max() < 0.01
    assert out[283, 305] > 0.6
    seen = np.ones_like(cloud, bool)
    seen[60:160, 130:138] = False  # a post, before the cloud and before the blue under it
    cloud[110:160, 126:142] = np.where(seen[110:160, 126:142], 0, 0.5)  # and the smear that filling it left
    out = skies._tidy(cloud, el, seen)
    assert out[85, 134] > 0.7 and out[130:160, 134].max() < 0.05
    veil, seen = np.full_like(cloud, 0.25), np.ones_like(cloud, bool)
    seen[200:212, 100:130] = False  # a gap in a thin veil is no window onto the blue
    out = skies._tidy(veil, el, seen)
    assert abs(out[206, 115] - out[206, 200]) < 0.02


def test_the_sky_behind_a_tree_is_mended_with_its_own_kind():
    whole = curtains()
    im, above = whole.copy(), np.arange(H)[:, None].repeat(W, 1) < 470
    im[120:470, 440:560] = 8  # a tree
    above[120:470, 440:560] = False
    s = skies.read(im, LINE, CAM, sun=-20, above=above)
    paint = cv2.resize(s.paint, (W, H)).astype(float)
    gap, beside = paint[200:320, 450:550, 1], whole[200:320, 200:300, 1].astype(float)
    assert gap.std() > 0.7 * beside.std()  # streaks, not a smear
    assert abs(gap.mean() - beside.mean()) < 25
    assert np.abs(paint[100:440, 50:400] - whole[100:440, 50:400]).mean() < 3  # what was seen is left as it was


def test_a_lamp_against_the_dusk_is_no_part_of_the_sky():
    y, x = np.mgrid[0:H, 0:W].astype(np.float32)
    im = np.stack([0.05 + 0 * x, 0.10 + 0 * x, 0.2 + 0 * x], -1)
    glow = np.exp(-np.hypot(x - 500, y - 330) / 14)[..., None]
    im += glow * (1.2, 1.0, 0.7)
    above = y < 470
    im[340:470, 492:508] = 0.02
    above[340:470, 492:508] = False  # its mast
    im[470:] = 0.01
    s = skies.read((np.clip(im, 0, 1) ** (1 / 2.2) * 255).round().astype(np.uint8), LINE, CAM, sun=-6, above=above)
    paint = cv2.resize(s.paint, (W, H)).astype(int)
    assert np.abs(paint[290:370, 460:540] - paint[330, 200]).max() < 12


def street(sunny):
    """Stone blocks, some in shade, some dark of themselves; no sky."""
    rng = np.random.default_rng(3)
    im = np.full((H, W, 3), (.55, .50, .42), np.float32)
    for _ in range(60):
        a, b = rng.integers(0, W - 120), rng.integers(0, H - 120)
        im[b:b + 90, a:a + 70] *= (.22, .27, .38) if sunny else (.33, .27, .22)
    return (im ** (1 / 2.2) * 255).round().astype(np.uint8)


def test_sun_or_cloud_is_told_by_the_light_on_things():
    assert skies.grey(street(True)) < 0.1 and skies.grey(street(False)) > 0.9
    closed, clear = dict(cloud_cover=95), dict(cloud_cover=3)
    assert skies.guess(street(False), 40, closed).cover == 1
    assert skies.guess(street(False), 40, clear) is None  # a lane in the shade
    assert skies.guess(street(True), 40, closed).cover < 0.5  # the record missed the sun
    assert skies.guess(street(True), 40, clear) is None
    assert skies.guess(street(False), -3, closed) is None  # by night there is neither


def test_how_red_the_clouds_burned_at_dusk():
    c = puffs()
    y = np.arange(H)[:, None, None] / 470
    glow = np.array([.10, .16, .34]) * (1 - y) + np.array([.55, .32, .22]) * y  # red along the horizon either way
    def dusk(cloud):
        im = glow * (1 - c[..., None]) + np.array(cloud) * c[..., None]
        im[470:] = .01
        return (np.clip(im, 0, 1) ** (1 / 2.2) * 255).round().astype(np.uint8)
    there = np.arange(H)[:, None] * np.ones((1, W)) < 466
    burn = lambda cloud, chart=None: skies.blush(skies.read(dusk(cloud), LINE, CAM, sun=-1.5, above=there), chart)
    assert burn((.75, .30, .28)) > 0.9
    assert burn((.05, .065, .09)) < 0.1
    # what an edit made of grey is not taken for a sunset: here is ground whose colour is known, and it came out as red
    warm = {1: (0., .35, -.2, 9000, 0., 0.), 2: (0., .35, -.2, 9000, .1, -.1)}
    assert burn((.20, .13, .11), warm) < burn((.20, .13, .11)) - 0.4


def test_a_scrap_of_dusk_can_only_say_that_nothing_burned():
    im, there = np.full((H, W, 3), 20, np.uint8), np.zeros((H, W), bool)
    there[:40, 200:600] = True
    im[there] = (120, 150, 185)
    assert skies.blush(skies.scrap(im, -1.8, there)) == 0
    assert "cover" not in skies.scrap(im, -1.8, there).doc()
    im[there] = (230, 150, 120)
    assert skies.scrap(im, -1.8, there) is None and skies.scrap(im, 30, there) is None


def test_a_sky_that_pales_toward_the_land_is_open():
    im = photo(np.zeros((H, W), np.float32)).astype(np.float32)
    low = np.clip((np.arange(H) / LINE.min() - .5) * 2, 0, 1)[:, None, None] ** 2 * .3
    s = skies.read(np.where(np.arange(H)[:, None, None] < LINE.min(), im * (1 - low) + 235 * low, im).astype(np.uint8), LINE, CAM)
    assert s.kind == "heap" and s.cover < .02 and s.high < .1
