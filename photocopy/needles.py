"""Which trees of a wood are needle trees and which bear leaves, as a photo has them.

No survey tells the two apart, so the world mixes them by what grows in the region. A photo does tell: needles are dark beside leaves, in
colour or in black and white, and where a wood is all of one tone its outline tells, for firs end in spires and leaf trees in domes. Each tree the photo sees takes the kind its own spot in the picture has, and those behind go by the ones they
stand among."""

from __future__ import annotations

import numpy as np

NEEDLED = ("picea", "pinus", "abies", "pseudotsuga", "juniperus", "larix", "cedrus", "tsuga", "cupressus", "sequoia", "thuja", "calocedrus", "cryptomeria", "araucaria", "taxus")
NEAREST, FARTHEST, SPECKS = 25.0, 1800.0, 3500.0  # metres from the lens; and as far as the colour of a tree is told by the few pixels it is
APART = .45  # how much darker, as a logarithm, the dark kind has to be before there are two kinds to tell
# how much redder leaves that have turned are than needles, and how red at least (needles lie at -.2 to -.03, beeches in October at .05 to .4); redder than GREEN is no needle
GOLD, GREEN, WARM = .13, 0.0, .03
FEWEST = .06  # of the trees in sight, the least that is a kind and not a few in the shade
DOME, SPIRE, MEASURED = .12, .25, 8  # how far the outline of a crown falls away beside its top, of the tree's height, to be a dome or a spire (firs that stand close together are in between, and stay as they were); and of how many trees it has to be seen
WITH = 80.0  # metres within which a hidden tree goes by those in sight


LOW = 2.0  # metres: under that a photo tells no needles from leaves


def of(held: list) -> np.ndarray:
    """True for each species of a world's library that has needles."""
    return np.array([any(q in str(name) for q in NEEDLED) for name in held], bool)


def shed(held: list) -> np.ndarray:
    """True for each species with needles that turn and fall: a larch in October is as gold as any beech."""
    return np.array(["larix" in str(name) for name in held], bool)


def _parted(v: np.ndarray, m: np.ndarray, apart: float = APART) -> float | None:
    """Where to cut the tones `v`, each weighed `m`, into dark ones and light ones; None if they are all of a kind."""
    n, edge = np.histogram(v, 60, weights=m)
    mid = (edge[1:] + edge[:-1]) / 2
    n = n / max(n.sum(), 1e-9)
    w, s = np.cumsum(n), np.cumsum(n * mid)
    a, b = s / np.maximum(w, 1e-9), (s[-1] - s) / np.maximum(1 - w, 1e-9)
    i = int(np.argmax(np.where((w > FEWEST) & (w < 1 - FEWEST), w * (1 - w) * (b - a) ** 2, 0)))
    return float(edge[i + 1]) if FEWEST < w[i] < 1 - FEWEST and b[i] - a[i] > apart else None


def _afar(tone: np.ndarray, away: np.ndarray) -> np.ndarray:
    """Each tone against the light trees about as far off: air lifts what lies far away, and over a kilometre by more than needles are darker than leaves."""
    from scipy.ndimage import gaussian_filter1d
    o, k = np.argsort(away), max(80, len(tone) // 8)
    lit = [np.percentile(tone[o[max(0, j - k // 2):j + k // 2]], 80) for j in range(0, len(o), 4)]
    out = np.empty_like(tone)
    out[o] = tone[o] - np.interp(np.arange(len(o)), np.arange(0, len(o), 4), gaussian_filter1d(lit, k / 16))
    return out


def warmth(image: np.ndarray) -> np.ndarray:
    """How much more red than green there is, as a logarithm: over nought in October's leaves, under it in needles at any time of the year, in the sun or out of it."""
    f = image.astype(np.float32) + 4
    return np.log(f[..., 0] / f[..., 1])


def seen(u: dict, trees: np.ndarray, image: np.ndarray, v: np.ndarray | None = None, far: float = FARTHEST) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Which of `trees` (x, y, z, height, crown radius, …) the photo shows, how bright each is there (as a logarithm; or what `v` has there), and on how many pixels."""
    import cv2

    from .unfold import woods
    H, W = image.shape[:2]
    c = u["camera"].scaled(W)
    v = np.log((image if image.ndim == 2 else image.mean(-1)).astype(np.float32) + 4) if v is None else v
    px, d = c.project(trees[:, :3] + np.array([[0, 1, 0]]) * .6 * trees[:, 3:4])
    away = np.hypot(trees[:, 0] - c.x, trees[:, 2] - c.z)
    on = np.flatnonzero((d > 1) & (away > NEAREST) & (away < far) & (trees[:, 3] > 3) & (px[:, 0] >= 0) & (px[:, 0] < W) & (px[:, 1] >= 0) & (px[:, 1] < H))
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
    area = np.pi * size.prod(1)
    return n > np.maximum(np.clip(.6 * area, 2, 6), .25 * area), tone, n


def outlines(u: dict, trees: np.ndarray, there: np.ndarray, image: np.ndarray) -> np.ndarray:
    """How far the outline of each of the trees `there` falls away an eighth of its height beside its top, as a share of its height: a spire by a third
    and more, a dome by a tenth. NaN where a photo is too coarse to say, or something else stands there."""
    import cv2
    H, W = image.shape[:2]
    c, f = u["camera"].scaled(W), cv2.GaussianBlur(image.astype(np.float32), (0, 0), 1.2)
    out = np.full(len(trees), np.nan, np.float32)
    if image.ndim < 3 or np.abs(f - f.mean(-1, keepdims=True)).mean() < 4:
        return out  # (without colour a wood runs into the hill behind it)
    green = ((f[..., 1] > 1.04 * f[..., 2]) & (f[..., 1] < 150)).astype(np.uint8)
    px, d = c.project(trees[:, :3] + np.array([[0, .7, 0]]) * trees[:, 3:4])
    tall = c.f * trees[:, 3] / np.maximum(d, 1)
    for i in np.flatnonzero(there & (tall > 24)):
        h, x = tall[i], int(px[i, 0])
        s, y = int(.35 * h), int(min(px[i, 1] + .25 * h, H - 1))
        if x - s < 0 or x + s >= W or y < 0:
            continue
        up = cv2.morphologyEx(green[max(0, int(y - 1.6 * h)):y + 1, x - s:x + s + 1][::-1], cv2.MORPH_CLOSE, np.ones((int(max(2, .05 * h)), 1), np.uint8))
        run = np.where(up.all(0), len(up), np.argmin(up, 0))
        if run.max() >= len(up) or run.max() < .3 * h:
            continue
        m, a = int(run.argmax()), int(max(2, .13 * h))
        if m >= a and m + a < len(run):
            out[i] = (run[m] - .5 * (run[m - a] + run[m + a])) / h
    return out


def tell(u: dict, trees: np.ndarray, image: np.ndarray, held: list, light: bool = False) -> tuple[np.ndarray, np.ndarray]:
    """The trees over again, each of a kind that is as dark as the photo has it, and which of them were changed. With `light`, each is
    also a little lighter or darker than the others of its kind where the photo has it so."""
    from scipy.spatial import cKDTree
    none = np.zeros(len(trees), bool)
    if trees.shape[1] < 12 or not len(held) or len(trees) < 50:
        return trees, none
    known, dark, kind = trees[:, 11] >= 0, of(held), np.clip(trees[:, 11], 0, len(held) - 1).astype(int)
    has = known & dark[kind]
    if min(has.sum(), (known & ~has).sum()) < 20:  # only one of the two grows here
        return trees, none
    there, tone, n = seen(u, trees, image, far=SPECKS)
    there &= known & (trees[:, 3] > LOW)  # (scrub is dark with its own shade, whatever its leaves)
    if there.sum() < 60:
        return trees, none
    c = u["camera"]
    tone[there] = _afar(tone[there], np.hypot(trees[there, 0] - c.x, trees[there, 2] - c.z))
    cut, want = _parted(tone[there], n[there] ** .5), has.copy()
    spots = trees[there][:, [0, 2]]
    turned = None
    if image.ndim == 3 and not light:  # in October the one kind is gold and the other green, and the sun lies on both alike
        red = seen(u, trees, image, warmth(image), SPECKS)[1]
        turned = _parted(red[there], n[there] ** .5, GOLD)
        turned = None if turned is None else max(turned, GREEN)
        if turned is not None and ((gold := red[there] > turned).mean() < FEWEST or np.average(red[there], weights=gold * n[there] ** .5) < WARM):
            turned = None
    if turned is not None:
        if (gold := shed(held)).any() and (known & dark[kind] & ~gold[kind]).sum() >= 20:
            has &= ~gold[kind]  # (what the photo has green is no larch)
            want = has.copy()
        want[there] = red[there] < turned
    elif cut is not None:
        want[there] = tone[there] < cut
    else:  # all of one tone: by their outline, and those whose own can't be read by the three nearest whose can
        ends = outlines(u, trees, there, image)
        read = np.isfinite(ends)
        if read.sum() < MEASURED or DOME < np.median(ends[read]) < SPIRE:
            return trees, none
        k = cKDTree(trees[read][:, [0, 2]]).query(spots, 3)[1]
        want[there] = np.where(read[there], ends[there], np.median(ends[read][k], 1)) > SPIRE
    rng = np.random.default_rng(23)
    rest = np.flatnonzero(known & ~there & (trees[:, 3] > LOW))
    near, k = cKDTree(spots).query(trees[rest][:, [0, 2]], 5, distance_upper_bound=WITH)
    much = np.isfinite(near).sum(1)
    some = much > 2
    like = k[some, (rng.random(some.sum()) * much[some]).astype(int)]
    want[rest[some]] = want[there][like]
    out, new = trees.copy(), known & (want != has)
    for needled in (True, False):  # the twin of one of the right kind that grows near by and is about as tall
        to, of_ = np.flatnonzero(new & (want == needled)), np.flatnonzero(known & (has == needled) & (trees[:, 3] > 1.5))  # (one the photo has not is a crown on no height)
        if len(to):
            at = lambda i: np.column_stack([trees[i, 0], trees[i, 2], 25 * trees[i, 3]])
            q = min(8, len(of_))
            twin = of_[cKDTree(at(of_)).query(at(to), q)[1].reshape(len(to), -1)[np.arange(len(to)), rng.integers(0, q, len(to))]]
            out[to, 5], out[to, 11] = trees[twin, 5], trees[twin, 11]
            out[to, 4] = np.maximum(trees[to, 3] * trees[twin, 4] / trees[twin, 3], .7 * trees[to, 4])
    if light:
        by = np.zeros(there.sum())
        for needled in (True, False):
            if (m := want[there] == needled).any():
                by[m] = tone[there][m] - np.median(tone[there][m])
        by = np.exp(np.clip(1.2 * by, -.7, .6))[:, None]
        out[there, 6:9] *= by
        out[rest[some], 6:9] *= by[like]
        new[there] = new[rest[some]] = True
    return out, new


def turned(u: dict, trees: np.ndarray, image: np.ndarray, held: list, kinds: dict, ground: float) -> tuple[float, float] | None:
    """How far along autumn is in the leaf trees a photo shows, 0 green to 1 all in their colours, and how high above the sea they stand on
    average (the world's own nought lies at `ground`). Every tree is between its kind's own green and its own gold. A photo's tint is what its needle trees have too much of. None if too few can be told."""
    if image.ndim < 3 or trees.shape[1] < 12 or not len(held):
        return None
    hues = [(kinds.get(q) or {}).get("leaf") for q in held], [(kinds.get(q) or {}).get("autumn") for q in held]
    known, dark = trees[:, 11] >= 0, of(held)
    kind = np.clip(trees[:, 11], 0, len(held) - 1).astype(int)
    f = ((image.astype(np.float32) + 4) / 259) ** 2.2
    there, r, n = seen(u, trees, image, f[..., 0])
    red = r / np.maximum(seen(u, trees, image, f[..., 1])[1], 1e-4)  # (as light adds up: a shadow or a dark neighbour that covers a part of a tree hardly counts)
    there &= known & (trees[:, 3] > LOW)
    leafy = there & ~dark[kind] & np.array([bool(a) and bool(b) for a, b in zip(*hues)])[kind]
    pine = there & dark[kind] & np.array([bool(a) for a in hues[0]])[kind]
    if leafy.sum() < 40:
        return None
    tint = 1.0
    if pine.sum() > 40:  # (those that stand clear of anything gold)
        tint = float(np.clip(np.percentile(red[pine] * np.array([hues[0][k][1] / hues[0][k][0] for k in kind[pine]]), 20), .75, 1.35))
    r = red[leafy] / tint
    a, b = np.array([hues[0][k] for k in kind[leafy]]), np.array([np.mean(hues[1][k], 0) for k in kind[leafy]])
    far = np.clip((r * a[:, 1] - a[:, 0]) / np.maximum((b - a)[:, 0] - r * (b - a)[:, 1], 1e-3), 0, 1)
    return float(np.average(far, weights=n[leafy] ** .5)), float(np.average(trees[leafy, 1], weights=n[leafy] ** .5)) + ground
