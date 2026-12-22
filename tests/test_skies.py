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
