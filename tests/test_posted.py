"""Road signs are read off a photo: where each stands, how large it is, and its face."""

import base64
import io
import math
from types import SimpleNamespace

import cv2
import numpy as np
from PIL import Image

from photocopy import posted
from photocopy.camera import Camera

FLAT = SimpleNamespace(height=lambda x, z, what="ground": np.zeros(np.shape(np.atleast_1d(x))), data={})


def _photo(c, x: float, away: float, shape: str = "rect", post: bool = True, size: float = .7):
    """A meadow under a pale sky with a blue sign on a brown post, `x` metres to the right."""
    rng = np.random.default_rng(3)
    a = np.zeros((c.height, c.width, 3), np.float32) + (188, 205, 220)
    a[int(c.project(np.array([[0, 0, -900.]]))[0][0, 1]):] = (118, 126, 72)
    a = cv2.GaussianBlur(np.clip(a + rng.normal(0, 14, a.shape), 0, 255).astype(np.uint8), (0, 0), .8)
    at = lambda *p: c.project(np.array([p], float))[0][0]
    if post:
        cv2.fillPoly(a, [np.array([at(x - .04, 0, -away), at(x + .04, 0, -away), at(x + .04, 1.8, -away), at(x - .04, 1.8, -away)]).round().astype(np.int32)], (112, 58, 40))
    lo, hi = at(x - size / 2, 1.7, -away), at(x + size / 2, 1.7 + size, -away)
    if shape == "rect":
        cv2.rectangle(a, (round(lo[0]), round(hi[1])), (round(hi[0]), round(lo[1])), (20, 70, 180), -1)
    else:
        cv2.circle(a, tuple(int(v) for v in ((lo + hi) / 2).round()), round((hi[0] - lo[0]) / 2), (185, 20, 30), -1)
        cv2.circle(a, tuple(int(v) for v in ((lo + hi) / 2).round()), round((hi[0] - lo[0]) / 3), (240, 240, 240), -1)
    return a


def test_a_sign_stands_where_the_photo_has_it():
    c = Camera(width=1200, height=900, pitch=2, f=1000)
    for shape, out in (("rect", "rect"), ("disc", "disc")):
        (q,) = posted.find(FLAT, c, _photo(c, 1.5, 9, shape))
        assert q["out"] == out and abs(q["x"] - 1.5) < .25 and abs(q["z"] + 9) < .8
        assert abs(q["w"] - .7) < .09 and abs(q["h"] - .7) < .09 and abs(q["y"] - 2.05) < .2
        assert .04 <= q["broad"] < .13 and abs(q["yaw"] - math.atan2(c.x - q["x"], c.z - q["z"])) < .01
        r, g, b = (int(q["post"][i:i + 2], 16) for i in (1, 3, 5))
        assert r > g + 25 > b  # brown
        face = np.asarray(Image.open(io.BytesIO(base64.b64decode(q["face"].split(",")[1]))).convert("RGB"))
        edge = face[face.shape[0] // 2, 6] if shape == "disc" else face[face.shape[0] // 2, face.shape[1] // 2]
        assert (edge[2] > 120 > edge[0]) if shape == "rect" else (edge[0] > 120 > edge[2])


def test_what_has_no_post_is_no_road_sign():
    c = Camera(width=1200, height=900, pitch=2, f=1000)
    assert posted.find(FLAT, c, _photo(c, 1.5, 9, post=False)) == []
    assert posted.find(FLAT, c, _photo(c, 1.5, 9, size=3.5)) == []  # nor is a hoarding
    assert posted.find(FLAT, c, np.zeros((900, 1200), np.uint8)) == []


def test_a_photo_read_again_puts_up_its_signs_once():
    w, c = SimpleNamespace(height=FLAT.height, data={}), Camera(width=1200, height=900, pitch=2, f=1000)
    assert posted.lay(w, "a", c, _photo(c, 1.5, 9), print) and posted.lay(w, "a", c, _photo(c, 1.5, 9), print)
    assert len(w.data["posted"]["a"]) == 1
    assert posted.lay(w, "a", c, _photo(c, 1.5, 9, post=False), print) and not w.data["posted"]
    assert not posted.lay(w, "a", c, _photo(c, 1.5, 9, post=False), print)
