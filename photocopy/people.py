"""People in a photo: found so the solver does not mistake them for the place, and cut out so they can go on standing in it.

Everything happens on this machine. The one download is the network's weights: U^2-Net for people (Qin et al. 2020, Apache-2.0), 168 MB, once.
"""

from __future__ import annotations

import functools
import math

import cv2
import numpy as np
from PIL import Image

from . import net

WEIGHTS = "https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2net_human_seg.onnx"
SIDE = 1280


@functools.lru_cache(1)
def _network():
    net.get(WEIGHTS, timeout=300)
    return cv2.dnn.readNetFromONNX(str(net.cache_path(WEIGHTS)))


def _look(im: np.ndarray) -> np.ndarray:
    n = _network()
    a = cv2.resize(im, (320, 320), interpolation=cv2.INTER_AREA).astype(np.float32)
    a = (a / max(float(a.max()), 1) - (0.485, 0.456, 0.406)) / (0.229, 0.224, 0.225)
    n.setInput(a.transpose(2, 0, 1)[None].astype(np.float32))
    return cv2.resize(n.forward(n.getUnconnectedOutLayersNames()[0])[0, 0], (im.shape[1], im.shape[0]))


def find(image: np.ndarray) -> tuple[np.ndarray, np.ndarray | None]:
    """(what is probably not the place, the people or None), both the size of the image, 0 to 1."""
    H, W = image.shape[:2]
    k = SIDE / max(H, W)
    im = cv2.resize(image, (round(W * k), round(H * k)), interpolation=cv2.INTER_AREA)
    h, w = im.shape[:2]
    whole = _look(im)
    # a crowd is too much for one glance: look again at overlapping quarters
    m = whole.copy()
    for x in (0, w // 4, w // 2):
        for y in (h // 5, h // 2):
            s = np.s_[y:y + h // 2, x:x + w // 2]
            m[s] = np.maximum(m[s], _look(im[s]))
    back = lambda q: cv2.resize(q, (W, H), interpolation=cv2.INTER_LINEAR)
    if (whole > 0.5).mean() < 0.012:
        return back(m), None
    # keep what belongs with somebody seen at first glance, or is big enough to be somebody missed
    n, lab, stat, _ = cv2.connectedComponentsWithStats((m > 0.5).astype(np.uint8))
    sure = np.bincount(lab.ravel(), weights=(whole > 0.6).ravel(), minlength=n)
    good = [i for i in range(1, n) if sure[i] > 0.05 * stat[i, 4] and stat[i, 4] > 0.0015 * h * w or stat[i, 4] > 0.03 * h * w]
    if not good:
        return back(m), None
    p = np.where(np.isin(lab, good), m, 0).astype(np.float32)
    # small gaps inside a coat are misses; big ones are the view between an arm and a side
    n, lab, stat, _ = cv2.connectedComponentsWithStats((p <= 0.5).astype(np.uint8))
    for i in range(1, n):
        if stat[i, 4] < 0.0015 * h * w:
            p[lab == i] = 1
    return back(m), back(p)


def distance(mask: np.ndarray, f_px: float) -> float:
    """How far off they stand, from how wide they are: shoulders with a coat on are about half a metre."""
    on = (mask > 0.5).astype(np.int8)
    runs = []
    for row in on[:: max(1, on.shape[0] // 200)]:
        d = np.diff(np.concatenate([[0], row, [0]]))
        runs += list(np.nonzero(d < 0)[0] - np.nonzero(d > 0)[0])
    runs = [r for r in runs if r > 0.03 * mask.shape[1]]
    return round(float(np.clip(0.5 * f_px / np.percentile(runs, 40), 0.7, 25)), 2) if runs else 2.5


def cut(image: Image.Image, mask: np.ndarray, long_side: int = 2048) -> Image.Image:
    """The people alone. Full alpha is them; half alpha is a paper margin round them, for when one walks off the spot."""
    k = min(1, long_side / max(image.size))
    size = (round(image.width * k), round(image.height * k))
    im, m = np.asarray(image.convert("RGB").resize(size, Image.LANCZOS)), cv2.resize(mask.astype(np.float32), size, interpolation=cv2.INTER_LINEAR)
    m = np.clip((cv2.GaussianBlur(m, (0, 0), 1.0) - 0.35) / 0.4, 0, 1)
    r = max(3, round(size[0] * 0.005))
    edge = cv2.GaussianBlur(cv2.dilate(m, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))), (0, 0), r * 0.4)
    a = np.where(m > 0, 0.5 + 0.5 * m, 0.5 * np.clip(edge * 1.6 - 0.3, 0, 1))
    return Image.fromarray(np.dstack([im, np.rint(a * 255).astype(np.uint8)]))


def focal(vfov: float, height: int) -> float:
    return height / 2 / math.tan(math.radians(vfov) / 2)
