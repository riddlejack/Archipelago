"""Mending the hole that a tree or a tower leaves in the sky behind it.

A soft fill is right for a clear sky and wrong for any other: it shows as a smear where the streaks of an aurora or the
edges of clouds should run on. So the hole is woven shut out of pieces of the same sky: first a thumbnail, ring by ring
from the rim inward, each place taken from wherever its surroundings fit best; then larger pictures, each started from the
one before and settled until every piece agrees with its neighbours. What comes out is not a colour but a place to copy
from, so whatever else is known of that sky can be mended along with it.
"""

from __future__ import annotations

import cv2
import numpy as np
from scipy.spatial import cKDTree

R = 3  # a piece reaches this far from its middle
SIDES = (96, 192, 384)  # how wide the pictures are, one after another
REACH = 0.24  # how far from the sky it is mended from, as a share of the width; what lies further in is filled softly
_OFF = np.stack(np.mgrid[-R:R + 1, -R:R + 1], -1).reshape(-1, 2)


def _pieces(im: np.ndarray, y: np.ndarray, x: np.ndarray) -> np.ndarray:
    p = np.pad(im, ((R, R), (R, R), (0, 0)), mode="reflect")
    return p[(y[:, None] + _OFF[:, 0] + R), (x[:, None] + _OFF[:, 1] + R)]


def _begin(im: np.ndarray, hole: np.ndarray, sy: np.ndarray, sx: np.ndarray, close: float) -> np.ndarray:
    """The thumbnail: from the rim inward, by what is already there."""
    H, W = hole.shape
    out, open_, at = im.copy(), hole.copy(), np.stack(np.mgrid[:H, :W], -1)
    have = _pieces(im, sy, sx).reshape(len(sy), -1)
    while open_.any():
        ring = open_ & (cv2.erode(open_.astype(np.uint8), np.ones((3, 3), np.uint8), borderValue=1) == 0)
        if not ring.any():
            break
        y, x = np.nonzero(ring)
        there = _pieces((~open_).astype(np.float32)[..., None], y, x)
        w = np.repeat(there, im.shape[2], 2).reshape(len(y), -1)
        want = _pieces(out, y, x).reshape(len(y), -1)
        far = (w * want * want).sum(1)[:, None] - 2 * (w * want) @ have.T + w @ (have * have).T
        far = far / np.maximum(w.sum(1), 1)[:, None] + (close * (y[:, None] - sy[None]) / W) ** 2
        k = far.argmin(1)
        at[y, x] = np.stack([sy[k], sx[k]], 1)
        out[y, x] = im[sy[k], sx[k]]
        open_[y, x] = False
    return at


def _settle(im: np.ndarray, hole: np.ndarray, at: np.ndarray, sy: np.ndarray, sx: np.ndarray, turns: int, close: float) -> np.ndarray:
    H, W = hole.shape
    y, x = np.nonzero(hole)
    depth = cv2.distanceTransform(hole.astype(np.uint8), cv2.DIST_L2, 5)
    sure = np.pad(np.where(hole, 1.25 ** -np.minimum(depth, 40), 1).astype(np.float32), R, mode="reflect")
    have = _pieces(im, sy, sx).reshape(len(sy), -1)
    mean = have.mean(0)
    rng = np.random.default_rng(1)
    some = have[rng.choice(len(have), min(len(have), 6000), replace=False)] - mean
    _, axes = np.linalg.eigh(some.T @ some)
    axes = axes[:, -18:]
    grow = R * 2 + 1
    tree = cKDTree(np.column_stack([(have - mean) @ axes, close * grow * sy / W]))
    out = im.copy()
    out[y, x] = im[at[y, x, 0], at[y, x, 1]]
    for _ in range(turns):
        q = (_pieces(out, y, x).reshape(len(y), -1) - mean) @ axes
        _, k = tree.query(np.column_stack([q, close * grow * y / W]), workers=-1)
        # every piece has a say in each place it covers, the more the nearer the rim it lies
        votes, much = np.zeros((H + 2 * R, W + 2 * R, im.shape[2]), np.float32), np.zeros((H + 2 * R, W + 2 * R, 1), np.float32)
        said = have[k].reshape(len(y), -1, im.shape[2])
        w = sure[y + R, x + R]
        for j, (dy, dx) in enumerate(_OFF):  # no two pieces have the same middle, so nothing is added twice at once
            votes[y + dy + R, x + dx + R] += said[:, j] * w[:, None]
            much[y + dy + R, x + dx + R] += w[:, None]
        new = votes[R:-R, R:-R] / np.maximum(much[R:-R, R:-R], 1e-6)
        out[y, x] = new[y, x]
        at[y, x] = np.stack([sy[k], sx[k]], 1)
    return at


def weave(rgb: np.ndarray, sky: np.ndarray, hole: np.ndarray, close: float = 0.6) -> np.ndarray | None:
    """For every pixel of `hole`, the pixel of `sky` to take instead, as rows and columns; elsewhere each pixel itself.
    `close` is how much it matters that a piece comes from as high in the sky: much for cloud, which lies in layers, little for
    aurora, which hangs in curtains.
    None when there is no hole worth it, or too little sky to mend it from."""
    H0, W0 = sky.shape
    if not 0.001 < hole.mean() < 0.6 or sky.mean() < 0.1:
        return None
    at = None
    for side in SIDES:
        W, H = side, round(H0 * side / W0)
        share = cv2.resize(sky.astype(np.float32), (W, H), interpolation=cv2.INTER_AREA)
        im = cv2.resize(rgb.astype(np.float32) * sky[..., None], (W, H), interpolation=cv2.INTER_AREA) / np.maximum(share, 1e-3)[..., None]
        full = share > 0.6  # a wire or a speck is lost in a thumbnail; its colour is that of the sky round it
        im = im / max(np.percentile(im[full], 98), 1) if full.any() else im
        gap = (cv2.resize(hole.astype(np.float32), (W, H), interpolation=cv2.INTER_AREA) > 0) & ~full
        whole = cv2.erode(full.astype(np.uint8), np.ones((2 * R + 1, 2 * R + 1), np.uint8), borderValue=1) > 0
        whole[:R], whole[-R:], whole[:, :R], whole[:, -R:] = False, False, False, False
        sy, sx = np.nonzero(whole)
        if len(sy) < 400:  # a sky so cut up needs a larger picture before a whole piece fits anywhere
            continue
        first = at is None
        if first:
            at = _begin(im, gap, sy, sx, close)
        else:
            h, w = at.shape[:2]
            y, x = np.mgrid[:H, :W]
            u, v = np.minimum(y * h // H, h - 1), np.minimum(x * w // W, w - 1)
            go = at[u, v] - np.stack([u, v], -1)
            big = np.stack([y + go[..., 0] * H // h, x + go[..., 1] * W // w], -1)
            at = np.where(gap[..., None], np.clip(big, 0, (H - 1, W - 1)), np.stack([y, x], -1))
        at = _settle(im, gap, at, sy, sx, 6 if first else 3, close)
    if at is None:
        return None
    h, w = at.shape[:2]
    y, x = np.mgrid[:H0, :W0]
    u, v = np.minimum(y * h // H0, h - 1), np.minimum(x * w // W0, w - 1)
    go = (at[u, v] - np.stack([u, v], -1)) * (W0 / w)
    return np.stack([np.clip(y + np.where(hole, go[..., 0], 0), 0, H0 - 1), np.clip(x + np.where(hole, go[..., 1], 0), 0, W0 - 1)], -1).astype(np.float32)


def take(a: np.ndarray, at: np.ndarray, sky: np.ndarray, hole: np.ndarray, carry) -> np.ndarray:
    """a with its hole mended out of itself by a map from weave(). What still jars along the rim is spread over the patch as
    a slow change of tone, by `carry`, which takes values and weights and carries the values on to wherever there is no weight."""
    H, W = hole.shape
    a = a.astype(np.float32)
    go = at - np.stack(np.mgrid[:H, :W], -1)
    # the patch, and a little beyond its rim, where both it and the sky it must meet can be seen
    _, near = cv2.distanceTransformWithLabels((~hole).astype(np.uint8), cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
    y, x = np.nonzero(hole)
    first = np.zeros(near.max() + 1, int)
    first[near[y, x]] = np.arange(len(y))
    d = cv2.distanceTransform((~hole).astype(np.uint8), cv2.DIST_L2, 5)
    rim = (d > 0) & (d < 0.012 * W) & sky
    k = first[near[rim]]
    ry, rx = np.nonzero(rim)
    wide = at.copy()
    wide[ry, rx] = np.stack([ry, rx], 1) + go[y[k], x[k]]
    # each place is told by the four small squares nearest it, so that pieces melt into one another where they meet
    y, x = np.mgrid[:H, :W].astype(np.float32)
    gy, gx, on = (wide[..., 0] - y).astype(np.float32), (wide[..., 1] - x).astype(np.float32), (hole | rim)
    c, patch, much = W / SIDES[-1] / 2, 0.0, 0.0
    for sy, sx in ((-c, -c), (-c, c), (c, -c), (c, c)):
        look = lambda m: cv2.remap(m, x + sx, y + sy, cv2.INTER_NEAREST, borderMode=cv2.BORDER_REPLICATE)
        w = np.maximum(look(on.astype(np.float32)), 1e-3).reshape(H, W, *[1] * (a.ndim - 2))
        patch = patch + w * cv2.remap(a, x + look(gx), y + look(gy), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
        much = much + w
    patch = patch / much
    lacks = carry((a - patch).reshape(H, W, -1), rim.astype(np.float32)).reshape(a.shape)
    t = np.clip(1 - d / (0.012 * W), 0, 1) * (hole | rim)
    t *= np.clip((REACH - cv2.distanceTransform((~sky).astype(np.uint8), cv2.DIST_L2, 5) / W) / (0.5 * REACH), 0, 1)
    if a.ndim == 3:
        t = t[..., None]
    return a + (patch + lacks - a) * t
