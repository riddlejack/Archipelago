"""Posts and rails in a photo become real ones."""
import cv2
import numpy as np

from photocopy import sticks


def drawn(*bars, size=(600, 900)):
    m = np.zeros(size, np.uint8)
    for a, b, r in bars:
        d = np.array(b, float) - a
        n = np.array([-d[1], d[0]]) / np.hypot(*d) * r
        cv2.fillPoly(m, [np.int32([a + n, b + n, b - n, a - n])], 1)
    return m > 0


def test_a_gate_is_taken_apart():
    bars = [((200, 500), (205, 100), 12), ((600, 520), (600, 90), 14), ((150, 140), (700, 130), 10), ((320, 510), (590, 200), 5)]
    got = sticks.find(drawn(*bars))
    assert len(got) == 4
    for a, b, r in bars:
        a, b = np.array(a), np.array(b)
        if a[1] < b[1]:
            a, b = b, a
        s = min(got, key=lambda s: np.hypot(*(s.a - a)) + np.hypot(*(s.b - b)))
        assert np.hypot(*(s.a - a)) < 15 and np.hypot(*(s.b - b)) < 15 and abs(s.r.mean() - r) < 1.5
        assert s.cut == (False, False)


def test_a_pole_that_leaves_the_picture_is_known_to():
    s, = sticks.find(drawn(((960, 420), (620, 80), 9)))
    assert s.cut == (True, False)


def test_a_bush_has_no_poles_in_it():
    rng = np.random.default_rng(4)
    m = np.zeros((600, 900), np.uint8)
    for x, y in rng.normal((450, 380), (90, 60), (400, 2)):
        cv2.circle(m, (int(x), int(y)), int(rng.integers(6, 22)), 1, -1)
    assert not sticks.find(m > 0)


def test_the_wood_keeps_its_grain_and_not_its_shading():
    s = sticks.Stick(np.array([300.0, 520.0]), np.array([300.0, 80.0]), np.full(20, 14.0, np.float32))
    x = np.linspace(-1, 1, 28)
    im = np.full((600, 900, 3), 200, np.uint8)
    streak = np.where(np.arange(600) // 6 % 2, 90, 70)
    im[:, 286:314] = np.clip(streak[:, None] * (1 - 0.5 * x), 0, 255)[..., None].astype(np.uint8)
    im[300:330, 286:314] = [60, 120, 240]  # a rail before it
    free = np.zeros((600, 900), bool)
    free[80:520, 286:314] = True
    strip, rough = sticks.wood(im, s, free)
    side = strip.mean((1, 2))
    assert side.max() < 1.25 * side.min()
    assert strip.std(1).mean() > 0.1 * strip.mean() and strip[..., 2].mean() < 1.1 * strip[..., 0].mean()


def test_thin_ones_count_only_beside_a_post():
    from photocopy import sticks
    rail = dict(a=[0, 1, 0], b=[3, 1, 0], r=[.03, .03])
    post = dict(a=[3, 0, 0], b=[3, 2, 0], r=[.09, .08])
    stalks = [dict(a=[9 + k * .1, 0, 0], b=[9, 1, .3], r=[.02, .02]) for k in range(3)]
    assert sticks._built([rail, *stalks, post]) == [True, False, False, False, True]
