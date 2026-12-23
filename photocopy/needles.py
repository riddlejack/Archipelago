"""Which trees of a wood are needle trees and which bear leaves, as a photo has them.

No survey tells the two apart, so the world mixes them by what grows in the region. A photo does tell: needles are dark beside leaves, in
colour or in black and white. Each tree the photo sees takes the kind its own spot in the picture has, and those behind go by the ones they
stand among."""

from __future__ import annotations

import numpy as np

NEEDLED = ("picea", "pinus", "abies", "pseudotsuga", "juniperus", "larix", "cedrus", "tsuga", "cupressus", "sequoia", "thuja", "calocedrus", "cryptomeria", "araucaria", "taxus")
NEAREST, FARTHEST = 25.0, 1800.0  # metres from the lens
APART = .45  # how much darker, as a logarithm, the dark kind has to be before there are two kinds to tell
FEWEST = .06  # of the trees in sight, the least that is a kind and not a few in the shade
WITH = 80.0  # metres within which a hidden tree goes by those in sight


def of(held: list) -> np.ndarray:
    """True for each species of a world's library that has needles."""
    return np.array([any(q in str(name) for q in NEEDLED) for name in held], bool)


def _parted(v: np.ndarray, m: np.ndarray) -> float | None:
    """Where to cut the tones `v`, each weighed `m`, into dark ones and light ones; None if they are all of a kind."""
    n, edge = np.histogram(v, 60, weights=m)
    mid = (edge[1:] + edge[:-1]) / 2
    n = n / max(n.sum(), 1e-9)
    w, s = np.cumsum(n), np.cumsum(n * mid)
    a, b = s / np.maximum(w, 1e-9), (s[-1] - s) / np.maximum(1 - w, 1e-9)
    i = int(np.argmax(np.where((w > FEWEST) & (w < 1 - FEWEST), w * (1 - w) * (b - a) ** 2, 0)))
    return float(edge[i + 1]) if FEWEST < w[i] < 1 - FEWEST and b[i] - a[i] > APART else None


def _afar(tone: np.ndarray, away: np.ndarray) -> np.ndarray:
    """Each tone against the light trees about as far off: air lifts what lies far away, and over a kilometre by more than needles are darker than leaves."""
    from scipy.ndimage import gaussian_filter1d
    o, k = np.argsort(away), max(80, len(tone) // 8)
    lit = [np.percentile(tone[o[max(0, j - k // 2):j + k // 2]], 80) for j in range(0, len(o), 4)]
    out = np.empty_like(tone)
    out[o] = tone[o] - np.interp(np.arange(len(o)), np.arange(0, len(o), 4), gaussian_filter1d(lit, k / 16))
    return out


def seen(u: dict, trees: np.ndarray, image: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Which of `trees` (x, y, z, height, crown radius, …) the photo shows, how bright each is there (as a logarithm), and on how many pixels."""
    import cv2

    from .unfold import woods
    H, W = image.shape[:2]
    c = u["camera"].scaled(W)
    v = np.log((image if image.ndim == 2 else image.mean(-1)).astype(np.float32) + 4)
    px, d = c.project(trees[:, :3] + np.array([[0, 1, 0]]) * .6 * trees[:, 3:4])
    away = np.hypot(trees[:, 0] - c.x, trees[:, 2] - c.z)
    on = np.flatnonzero((d > 1) & (away > NEAREST) & (away < FARTHEST) & (trees[:, 3] > 3) & (px[:, 0] >= 0) & (px[:, 0] < W) & (px[:, 1] >= 0) & (px[:, 1] < H))
    who = np.full((H, W), -1, np.int32)
    size = c.f * np.column_stack([trees[:, 4] * .75, trees[:, 3] * .3]) / np.maximum(d, 1)[:, None]
    for i in on[np.argsort(-d[on])]:  # the nearer over the farther
        cv2.ellipse(who, (int(px[i, 0]), int(px[i, 1])), (max(1, int(size[i, 0])), max(1, int(size[i, 1]))), 0, 0, 360, int(i), -1)
    m = who >= 0
    fits = lambda a: cv2.resize(a.astype(np.float32), (W, H))
    m &= fits(woods(image, u["free"].shape)) > .5
    m[m] &= fits(u["free"])[m] * d[who[m]] < 1.6  # nothing nearer stands before it
    if u.get("wet") is not None:
        m &= fits(u["wet"]) < .3
    n = np.bincount(who[m], minlength=len(trees))
    tone = np.bincount(who[m], v[m], minlength=len(trees)) / np.maximum(n, 1)
    return n > np.maximum(6, .25 * np.pi * size.prod(1)), tone, n


def tell(u: dict, trees: np.ndarray, image: np.ndarray, held: list, light: bool = False) -> tuple[np.ndarray, np.ndarray]:
    """The trees over again, each of a kind that is as dark as the photo has it, and which of them were changed. With `light`, each is
    also a little lighter or darker than the others of its kind where the photo has it so."""
    from scipy.spatial import cKDTree
    none = np.zeros(len(trees), bool)
    if trees.shape[1] < 12 or not len(held) or len(trees) < 50:
        return trees, none
    known, dark = trees[:, 11] >= 0, of(held)
    has = known & dark[np.clip(trees[:, 11], 0, len(held) - 1).astype(int)]
    if min(has.sum(), (known & ~has).sum()) < 20:  # only one of the two grows here
        return trees, none
    there, tone, n = seen(u, trees, image)
    there &= known
    if there.sum() < 60:
        return trees, none
    c = u["camera"]
    tone[there] = _afar(tone[there], np.hypot(trees[there, 0] - c.x, trees[there, 2] - c.z))
    cut = _parted(tone[there], n[there] ** .5)
    if cut is None:
        return trees, none
    want = has.copy()
    want[there] = tone[there] < cut
    rng = np.random.default_rng(23)
    spots = trees[there][:, [0, 2]]
    rest = np.flatnonzero(known & ~there)
    near, k = cKDTree(spots).query(trees[rest][:, [0, 2]], 5, distance_upper_bound=WITH)
    much = np.isfinite(near).sum(1)
    some = much > 2
    like = k[some, (rng.random(some.sum()) * much[some]).astype(int)]
    want[rest[some]] = want[there][like]
    out, new = trees.copy(), known & (want != has)
    for needled in (True, False):  # the twin of one of the right kind that grows near by and is about as tall
        to, of_ = np.flatnonzero(new & (want == needled)), np.flatnonzero(known & (has == needled))
        if len(to):
            at = lambda i: np.column_stack([trees[i, 0], trees[i, 2], 25 * trees[i, 3]])
            q = min(8, len(of_))
            twin = of_[cKDTree(at(of_)).query(at(to), q)[1].reshape(len(to), -1)[np.arange(len(to)), rng.integers(0, q, len(to))]]
            out[to, 5], out[to, 11] = trees[twin, 5], trees[twin, 11]
            out[to, 4] = trees[to, 3] * trees[twin, 4] / np.maximum(trees[twin, 3], .5)
    if light:
        by = np.zeros(there.sum())
        for needled in (True, False):
            if (m := want[there] == needled).any():
                by[m] = tone[there][m] - np.median(tone[there][m])
        by = np.exp(np.clip(.7 * by, -.45, .4))[:, None]
        out[there, 6:9] *= by
        out[rest[some], 6:9] *= by[like]
        new[there] = new[rest[some]] = True
    return out, new
