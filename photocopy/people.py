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


def _lots(v: np.ndarray, least: int = 150) -> list[float]:
    """Where to cut people's distances, given as logarithms, into lots of them: where fewest lie, as long as each lot is somebody's size."""
    from . import nd as ndimage
    lo, hi = np.percentile(v, [1, 99])
    if hi - lo < .3:
        return []
    count = ndimage.gaussian_filter1d(np.histogram(v, 96, (lo, hi))[0].astype(float), 2.5)
    at, cuts = np.linspace(lo, hi, 97)[:-1] + (hi - lo) / 192, []
    for i in np.argsort(count):
        ends = sorted([lo, *cuts, at[i], hi])
        share = np.histogram(v, ends)[0]
        if len(cuts) < 3 and np.diff(ends).min() > .22 and share.min() > max(.05 * len(v), least):
            j = int(np.searchsorted(ends, at[i]))
            left, right = count[(at > ends[j - 1]) & (at < at[i])], count[(at > at[i]) & (at < ends[j + 1])]
            if len(left) and len(right) and count[i] < .55 * min(left.max(), right.max()):
                cuts.append(at[i])
    return sorted(float(c) for c in cuts)


def whole(who: np.ndarray, near: np.ndarray, likely: np.ndarray | None = None) -> np.ndarray:
    """The same people with their trousers on: what hangs together with them at their own distance is theirs too.

    `near` is the relative inverse depth that unfold.nearness reads, at any size. `likely`, how likely each pixel is a person to the network that
    names everything (parts.py), knows legs from the gravel between them."""
    h, w = near.shape
    m = cv2.resize(who.astype(np.float32), (w, h), interpolation=cv2.INTER_AREA)
    n, lab, stat, _ = cv2.connectedComponentsWithStats((m > 0.5).astype(np.uint8))
    out, deep = m.copy(), -np.log(np.maximum(near, 1e-6))
    named = None if likely is None else cv2.resize(likely.astype(np.float32), (w, h), interpolation=cv2.INTER_LINEAR) > .5
    for i in range(1, n):
        if stat[i, 4] < 0.002 * h * w:
            continue
        # one holds the camera and the friends stand behind: each lot by itself, and only what the finder is sure of may be a lot
        inside = lab == i
        cuts = _lots(deep[inside & (m > .8)], int(.002 * h * w)) if (inside & (m > .8)).any() else []
        part = np.digitize(deep, cuts)
        for k in range(len(cuts) + 1):
            own = inside & (part == k)
            area = int(own.sum())
            if area < 0.002 * h * w:
                continue
            y, y1 = np.nonzero(own.any(1))[0][[0, -1]]
            rows = own.sum(1)[own.any(1)]
            body = max(5, int(np.percentile(rows, 60) * 0.22)) | 1  # a railing they lean on is thinner than they are
            at = np.median(near[own])
            like = (np.abs(near / max(at, 1e-6) - 1) < 0.22)
            like[:y] = False
            if named is not None:
                like &= named
                body = 5  # and a railing from a leg
            like = cv2.morphologyEx((like | own).astype(np.uint8), cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (body, body)))
            like[y1 + 1:] &= np.uint8(own.any(0) | (cv2.dilate(own.any(0).astype(np.uint8)[None], np.ones((1, body), np.uint8))[0] > 0))
            _, l2 = cv2.connectedComponents(like)
            hit = np.unique(l2[own & (like > 0)])
            more = np.isin(l2, hit[hit > 0])
            if more.sum() < 2.2 * area:
                out = np.maximum(out, more.astype(np.float32))
            if k == len(cuts):
                out[own & (near < 0.62 * at)] = 0  # the view between two of them
    return cv2.resize(out, who.shape[::-1], interpolation=cv2.INTER_LINEAR)


def distance(mask: np.ndarray, f_px: float) -> float:
    """How far off they stand, from how wide they are: shoulders with a coat on are about half a metre."""
    on = (mask > 0.5).astype(np.int8)
    runs = []
    for row in on[:: max(1, on.shape[0] // 200)]:
        d = np.diff(np.concatenate([[0], row, [0]]))
        runs += list(np.nonzero(d < 0)[0] - np.nonzero(d > 0)[0])
    runs = [r for r in runs if r > 0.03 * mask.shape[1]]
    return round(float(np.clip(0.5 * f_px / np.percentile(runs, 40), 0.7, 25)), 2) if runs else 2.5


def apart(who: np.ndarray, free: np.ndarray, cam, height, usual: float) -> tuple[np.ndarray, list[float]] | None:
    """Everybody at their own distance, for a photo with somebody holding the camera and the others behind: (which of them each pixel is nearest
    to, counted from 1; how far off each lot stands, in metres), or None where all stand together.

    `free` is one over the distance the network read, whose scale is unsure this close; `cam` the photo's camera, `height(x, z)` the ground there
    and `usual` what `distance` makes of them all. Whoever shows their feet stands where those are, and settles the scale for the rest."""
    from . import nd as ndimage
    h, w = free.shape
    m = cv2.resize(who.astype(np.float32), (w, h), interpolation=cv2.INTER_AREA) > .5
    if m.sum() < 400:
        return None
    deep = -np.log(np.maximum(free, 1e-4))
    # within the outline: the network blurs its edges into what lies behind
    core = cv2.erode(m.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0
    if core.sum() < 200:
        return None
    v = deep[core]
    cuts = _lots(v)
    if not cuts:
        return None
    lot = np.where(core, np.digitize(deep, cuts) + 1, 0).astype(np.uint8)
    # a hand or a sleeve belongs to whoever it hangs on
    for k in range(1, len(cuts) + 2):
        n, lab, stat, _ = cv2.connectedComponentsWithStats((lot == k).astype(np.uint8))
        for i in range(1, n):
            if stat[i, 4] < .012 * core.sum():
                lot[lab == i] = 0
    if len(np.unique(lot[lot > 0])) < 2:
        return None
    lot = lot[tuple(ndimage.distance_transform_edt(lot == 0, return_distances=False, return_indices=True))]
    names = np.unique(lot[m])
    read, stood = [float(np.exp(np.median(deep[core & (lot == k)]))) for k in names], []
    for k in names:
        own = m & (lot == k)
        r, c = np.nonzero(own)
        low = r >= np.percentile(r, 99.5)
        row, col = int(np.median(r[low])), int(np.median(c[low]))
        under = np.s_[row + 3:row + 3 + h // 40, max(col - w // 80, 0):col + w // 80 + 1]
        # feet show if there is open ground beneath them, not the frame's edge nor somebody else
        if row > h - 1 - h // 40 or m[under].mean() > .15:
            stood.append(None)
            continue
        ray = cam.rays(np.array([[(col + .5) * cam.width / w, (row + .5) * cam.height / h]]))[0]
        t = np.arange(.5, 30, .05)
        P = np.asarray(cam.position) + ray * t[:, None]
        below = np.nonzero(P[:, 1] <= height(P[:, 0], P[:, 2]))[0]
        stood.append(float(t[below[0]] * (ray @ -cam.rotation()[:, 2])) if len(below) else None)
    scale = [s / d for s, d in zip(stood, read) if s and .4 < s / d < 2.5]
    k = float(np.median(scale)) if scale else usual / float(np.exp(np.median(v)))
    far = [round(float(np.clip(s if s and .6 < s / (d * k) < 1.6 else d * k, .45, 25)), 2) for s, d in zip(stood, read)]
    return np.searchsorted(names, lot).astype(np.uint8) + 1, far


def cut(image: Image.Image, mask: np.ndarray, long_side: int = 2048) -> Image.Image:
    """The people alone. Full alpha is them; half alpha is a paper margin round them, for when one walks off the spot."""
    k = min(1, long_side / max(image.size))
    size = (round(image.width * k), round(image.height * k))
    im, m = np.asarray(image.convert("RGB").resize(size, Image.LANCZOS)), cv2.resize(mask.astype(np.float32), size, interpolation=cv2.INTER_LINEAR)
    m = np.clip((cv2.GaussianBlur(np.clip((m - 0.4) / 0.2, 0, 1), (0, 0), 1.0) - 0.2) / 0.6, 0, 1)  # half sure is still somebody, not a ghost
    r = max(3, round(size[0] * 0.005))
    edge = cv2.GaussianBlur(cv2.dilate(m, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))), (0, 0), r * 0.4)
    a = np.where(m > 0, 0.5 + 0.5 * m, 0.5 * np.clip(edge * 1.6 - 0.3, 0, 1))
    return Image.fromarray(np.dstack([im, np.rint(a * 255).astype(np.uint8)]))


def focal(vfov: float, height: int) -> float:
    return height / 2 / math.tan(math.radians(vfov) / 2)
