"""How tall the trees of a wood are, from a photo in which they stand against the sky.

Without a laser the heights come from a satellite that sees ten metres to a dot, and along a steep shore it is easily out by half: spruces
of thirty metres came out as ten. A photo knows better. Where a wood is all there is under the sky, the line it draws there is that of its
own tops, and there is one number the trees of that wood have to grow by for the world to draw the same line.
"""

from __future__ import annotations

import math

import numpy as np

from . import nd as ndimage
from . import parts

NEAR, FAR = 50.0, 900.0  # metres from the lens: nearer than that each tree is its own, and farther off a pixel is metres of tree
LEAST, MOST = .6, 3.2  # what a wood is allowed to grow by
TALLEST = 42.0
GROWN = 4.0  # metres: under that it is scrub
WIDE = .8  # degrees of the compass that one reading is of
WITH, FADES = 150.0, 350.0  # metres from a tree that was measured, within which others are as wrong, and from which they are nobody's business
FEWEST = 8


def skyline(sky: np.ndarray, kind: np.ndarray) -> np.ndarray:
    """The row at which each column's sky ends on a wood, and NaN where it ends on something else or the column has none."""
    H, W = sky.shape
    first = np.where(sky.all(0), H, np.argmin(sky, 0)).astype(np.float32)  # (the first that is no sky, from above)
    first = ndimage.median_filter(first, max(3, W // 150) | 1)  # a twig that hangs into the picture is no wood
    deep, out = max(3, H // 40), np.full(W, np.nan, np.float32)
    for x in np.flatnonzero((first > 2) & (first < .9 * H)):
        y = int(first[x])
        if (kind[y + 1:y + 1 + deep, x] == parts.TREE).mean() > .6:
            out[x] = y
    return out


def grown(u: dict, trees: np.ndarray, kind: np.ndarray) -> np.ndarray | None:
    """What each of `trees` (x, y, z, height, …) has to be times as tall for a wood to end where the photo `u` has it end. None if it can't be told.
    `kind`: what each pixel of the photo shows (parts.kinds)."""
    import cv2
    from scipy.spatial import cKDTree
    sky = u["above"]
    H, W = sky.shape
    line = skyline(sky, cv2.resize(kind, (W, H), interpolation=cv2.INTER_NEAREST))
    c = u["camera"].scaled(W)
    X, Y, Z, tall = trees[:, :4].T
    away = np.hypot(X - c.x, Z - c.z)
    px, d = c.project(np.column_stack([X, Y + .9 * tall, Z]))
    on = np.flatnonzero((d > 1) & (away > NEAR) & (away < FAR) & (tall > GROWN) & (px[:, 0] >= 0) & (px[:, 0] < W))
    on = on[np.isfinite(line[px[on, 0].astype(int)])]
    if len(on) < FEWEST:
        return None
    x = px[on, 0].astype(int)
    y = line[x]
    free = cv2.resize(u["free"], (W, H))[np.minimum(y.astype(int) + 2, H - 1), x]
    v = c.rays(np.column_stack([px[on, 0], y]))
    want = (c.y + v[:, 1] / np.maximum(np.hypot(v[:, 0], v[:, 2]), 1e-6) * away[on] - Y[on]) / tall[on]  # as tall as that, one would touch the line
    want[free * away[on] > 2.5] = np.nan  # something much nearer stands there against the sky
    bin_ = (px[on, 0] // max(2.0, math.radians(WIDE) * c.f)).astype(int)
    at, by = [], []
    for b in np.unique(bin_):
        m = np.flatnonzero((np.abs(bin_ - b) < 2) & np.isfinite(want))  # (a crown hides the tops beside its own)
        if len(m) < 3:
            continue
        i = m[np.argsort(want[m])[1]]  # all of them grow alike until the first touches it (and one tree may be a giant)
        if .35 < want[i] < 1.5 * MOST:
            at.append(on[i])
            by.append(math.log(np.clip(want[i], LEAST, MOST)))
    if len(at) < FEWEST:
        return None
    at, by = np.array(at), np.array(by)
    tree = cKDTree(np.column_stack([X[at], Z[at]]))
    near, k = tree.query(np.column_stack([X[at], Z[at]]), min(5, len(at)))
    by = np.median(by[k], 1)
    near, k = tree.query(np.column_stack([X, Z]), min(4, len(at)), distance_upper_bound=FADES)
    has = np.isfinite(near)
    much = np.where(has, 1 / (near + 20), 0)
    much[~has] = 0
    mean = (much * np.append(by, 0)[k]).sum(1) / np.maximum(much.sum(1), 1e-9)
    fade = np.clip((FADES - near[:, 0]) / (FADES - WITH), 0, 1)
    out = np.where(has[:, 0] & (tall > GROWN), np.exp(mean * np.where(has[:, 0], fade, 0)), 1)
    return np.minimum(out, np.maximum(TALLEST / np.maximum(tall, .1), 1)).astype(np.float32)


def broad(by: np.ndarray, tall: np.ndarray, wide: np.ndarray) -> np.ndarray:
    """How much broader their crowns are for it: a wood is as full as it was, so they mostly grow up."""
    return np.where(by > 1, np.maximum(np.minimum(by ** .55, .3 * tall * by / np.maximum(wide, .1)), 1), by ** .7)


def lay(w, trees: np.ndarray) -> np.ndarray:
    """The trees as tall as the photos of a world have them. Of two that saw the same wood the one that changes it most is believed."""
    said = [m["tops"] for m in w.data.get("gone", {}).values() if m.get("tops") is not None and len(m["tops"]) <= len(trees)]
    if not said:
        return trees
    by = np.ones(len(trees), np.float32)
    for q in said:
        more = np.abs(np.log(q)) > np.abs(np.log(by[:len(q)]))
        by[:len(q)][more] = q[more]
    out = trees.copy()
    out[:, 4] *= broad(by, trees[:, 3], trees[:, 4])
    out[:, 3] *= by
    return out
